import fs from 'node:fs';
import path from 'node:path';
import { spinner } from '@clack/prompts';
import {
  ConfigValidationError,
  formatJsonReport,
  formatMarkdownReport,
  formatTerminalReport,
  runAudit,
  shouldUseColor,
} from '@rulecheck/core';
import { createBuiltinRules } from '@rulecheck/rules';

export type OutputFormat = 'terminal' | 'json' | 'markdown';

export interface AuditCommandOptions {
  format?: string;
  output?: string;
  changed?: boolean;
  config?: string;
  cwd?: string;
  color?: boolean;
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const DEFAULT_IO: CliIo = {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
};

function isValidFormat(format: string): format is OutputFormat {
  return format === 'terminal' || format === 'json' || format === 'markdown';
}

export async function executeAuditCommand(
  options: AuditCommandOptions,
  io: CliIo = DEFAULT_IO,
): Promise<0 | 1 | 2> {
  const format = options.format ?? 'terminal';
  if (!isValidFormat(format)) {
    io.stderr(`Invalid --format "${format}". Expected one of: terminal, json, markdown.`);
    return 2;
  }

  const useSpinner = format === 'terminal' && Boolean(process.stdout.isTTY) && !options.output;
  const activeSpinner = useSpinner ? spinner() : null;
  if (activeSpinner) {
    activeSpinner.start('Scanning repository instructions...');
  }

  try {
    const report = await runAudit({
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      ...(options.config !== undefined ? { configPath: options.config } : {}),
      changedOnly: Boolean(options.changed),
      rules: createBuiltinRules(),
    });

    if (activeSpinner) {
      activeSpinner.stop('Audit complete.');
    }

    const useColor = options.color === false ? false : shouldUseColor();
    const formattedStdout =
      format === 'json'
        ? formatJsonReport(report)
        : format === 'markdown'
          ? formatMarkdownReport(report)
          : formatTerminalReport(report, { color: useColor });

    io.stdout(formattedStdout);

    if (options.output) {
      const targetDir = options.cwd ? path.resolve(options.cwd) : process.cwd();
      const outputPath = path.resolve(targetDir, options.output);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });

      const ext = path.extname(outputPath).toLowerCase();
      const fileContent =
        format === 'json' || (format === 'terminal' && ext === '.json')
          ? formatJsonReport(report)
          : format === 'markdown' || (format === 'terminal' && ext === '.md')
            ? formatMarkdownReport(report)
            : formatTerminalReport(report, { color: false });

      fs.writeFileSync(outputPath, `${fileContent}\n`, 'utf8');
      if (format === 'terminal') {
        io.stdout(`Report written to ${outputPath}`);
      }
    }

    return report.exitCode;
  } catch (error) {
    if (activeSpinner) {
      activeSpinner.stop('Audit failed.');
    }

    if (error instanceof ConfigValidationError) {
      io.stderr(`Configuration error: ${error.message}`);
      return 2;
    }

    io.stderr(`Execution error: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
