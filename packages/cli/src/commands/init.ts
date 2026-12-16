import fs from 'node:fs';
import path from 'node:path';
import { confirm, isCancel } from '@clack/prompts';
import { DEFAULT_CONFIG, findRepoRoot } from '@rulecheck/core';
import type { CliIo } from './audit.js';

export interface InitCommandOptions {
  cwd?: string;
  force?: boolean;
  yes?: boolean;
}

const DEFAULT_IO: CliIo = {
  stdout: (text) => process.stdout.write(`${text}\n`),
  stderr: (text) => process.stderr.write(`${text}\n`),
};

export async function executeInitCommand(
  options: InitCommandOptions,
  io: CliIo = DEFAULT_IO,
): Promise<0 | 1 | 2> {
  try {
    const repoRoot = options.cwd ? path.resolve(options.cwd) : findRepoRoot(process.cwd());
    const configPath = path.join(repoRoot, 'rulecheck.config.json');

    if (fs.existsSync(configPath) && !options.force) {
      if (process.stdin.isTTY && !options.yes) {
        const overwrite = await confirm({
          message: 'rulecheck.config.json already exists. Overwrite it?',
          initialValue: false,
        });
        if (isCancel(overwrite) || !overwrite) {
          io.stdout('Aborted. Existing rulecheck.config.json was left unchanged.');
          return 0;
        }
      } else {
        io.stdout(`Configuration file already exists at ${configPath}. Use --force to overwrite.`);
        return 0;
      }
    }

    const starterConfig = {
      include: DEFAULT_CONFIG.include,
      exclude: DEFAULT_CONFIG.exclude,
      instructionPaths: DEFAULT_CONFIG.instructionPaths,
      rules: DEFAULT_CONFIG.rules,
      severity: DEFAULT_CONFIG.severity,
    };

    fs.writeFileSync(configPath, `${JSON.stringify(starterConfig, null, 2)}\n`, 'utf8');
    io.stdout(`Created starter configuration at ${configPath}`);
    return 0;
  } catch (error) {
    io.stderr(
      `Failed to initialize configuration: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 2;
  }
}
