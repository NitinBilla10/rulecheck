import { Command } from 'commander';
import { executeAuditCommand, type CliIo } from './commands/audit.js';
import { executeInitCommand } from './commands/init.js';

export const CLI_VERSION = '0.1.0';

export function createProgram(io?: CliIo, onExitCode?: (code: 0 | 1 | 2) => void): Command {
  const program = new Command();

  program
    .name('rulecheck')
    .description('RuleCheck — Make your AI coding instructions reliable.')
    .version(CLI_VERSION, '-v, --version', 'Display the current RuleCheck version');

  program
    .command('audit')
    .description('Scan and audit repository AI coding instructions and run supported checks')
    .option('-f, --format <format>', 'Output format: terminal, json, or markdown', 'terminal')
    .option('-o, --output <file>', 'Write the audit report to a file (e.g. report.md)')
    .option(
      '--changed',
      'Limit deterministic code checks to Git-changed files while auditing all instructions',
      false,
    )
    .option('-c, --config <path>', 'Path to rulecheck.config.json')
    .option('--cwd <dir>', 'Repository directory to audit (defaults to current directory)')
    .option('--no-color', 'Disable ANSI color output')
    .action(
      async (opts: {
        format?: string;
        output?: string;
        changed?: boolean;
        config?: string;
        cwd?: string;
        color?: boolean;
      }) => {
        const code = await executeAuditCommand(opts, io);
        if (onExitCode) {
          onExitCode(code);
        } else {
          process.exitCode = code;
        }
      },
    );

  program
    .command('init')
    .description('Create a starter rulecheck.config.json file in the repository root')
    .option('--cwd <dir>', 'Repository directory (defaults to current directory)')
    .option('--force', 'Overwrite an existing rulecheck.config.json file', false)
    .option('-y, --yes', 'Accept defaults without interactive prompts', false)
    .action(async (opts: { cwd?: string; force?: boolean; yes?: boolean }) => {
      const code = await executeInitCommand(opts, io);
      if (onExitCode) {
        onExitCode(code);
      } else {
        process.exitCode = code;
      }
    });

  return program;
}

export async function runCli(argv: string[], io?: CliIo): Promise<0 | 1 | 2> {
  let capturedCode: 0 | 1 | 2 = 0;
  const program = createProgram(io, (code) => {
    capturedCode = code;
  });

  if (io) {
    program.configureOutput({
      writeOut: (str) => io.stdout(str.replace(/\n$/, '')),
      writeErr: (str) => io.stderr(str.replace(/\n$/, '')),
    });
    program.exitOverride();
  }

  try {
    await program.parseAsync(argv);
    return capturedCode;
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'exitCode' in error &&
      typeof error.exitCode === 'number'
    ) {
      if (error.exitCode === 0) {
        return 0;
      }
      return 2;
    }
    return 2;
  }
}

export { executeAuditCommand, executeInitCommand };
export type { AuditCommandOptions, CliIo } from './commands/audit.js';
export type { InitCommandOptions } from './commands/init.js';
