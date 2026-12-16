import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCli, type CliIo } from 'rulecheck-cli';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', 'fixtures');

function createTestIo(): { io: CliIo; stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    io: {
      stdout: (text) => stdout.push(text),
      stderr: (text) => stderr.push(text),
    },
    stdout,
    stderr,
  };
}

describe('CLI commands, outputs, config, and exit codes', () => {
  it('prints help output cleanly', async () => {
    const { io, stdout } = createTestIo();
    const code = await runCli(['node', 'rulecheck', '--help'], io);
    expect(code).toBe(0);
    expect(stdout.join('\n')).toContain('audit');
    expect(stdout.join('\n')).toContain('init');
  });

  it('runs audit in terminal, JSON, and Markdown file output modes', async () => {
    const tmpOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-out-'));
    try {
      const reportPath = path.join(tmpOutDir, 'report.md');
      const { io: termIo, stdout: termOut } = createTestIo();
      const code = await runCli(
        [
          'node',
          'rulecheck',
          'audit',
          '--cwd',
          path.join(FIXTURES_DIR, 'clean-repo'),
          '--no-color',
          '--output',
          reportPath,
        ],
        termIo,
      );

      expect(code).toBe(0);
      expect(termOut.join('\n')).toContain('RuleCheck — AI Instruction Audit');
      expect(fs.existsSync(reportPath)).toBe(true);
      const md = fs.readFileSync(reportPath, 'utf8');
      expect(md).toContain('# RuleCheck Audit Report');

      const { io: jsonIo, stdout: jsonOut } = createTestIo();
      const jsonCode = await runCli(
        [
          'node',
          'rulecheck',
          'audit',
          '--cwd',
          path.join(FIXTURES_DIR, 'prohibited-imports-deps'),
          '--format',
          'json',
        ],
        jsonIo,
      );
      expect(jsonCode).toBe(1);
      const parsed = JSON.parse(jsonOut.join('\n')) as {
        summary: { rulesFailed: number };
        exitCode: number;
      };
      expect(parsed.exitCode).toBe(1);
      expect(parsed.summary.rulesFailed).toBe(2);
    } finally {
      fs.rmSync(tmpOutDir, { recursive: true, force: true });
    }
  });

  it('creates starter configuration via rulecheck init and validates invalid config with exit code 2', async () => {
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-init-'));
    try {
      const { io, stdout } = createTestIo();
      const initCode = await runCli(['node', 'rulecheck', 'init', '--cwd', tmpRepo, '--yes'], io);
      expect(initCode).toBe(0);
      expect(stdout.join('\n')).toContain('Created starter configuration');
      const cfgPath = path.join(tmpRepo, 'rulecheck.config.json');
      expect(fs.existsSync(cfgPath)).toBe(true);

      // Write invalid config and confirm exit code 2
      fs.writeFileSync(cfgPath, JSON.stringify({ unknownOption: true }), 'utf8');
      const { io: errIo, stderr } = createTestIo();
      const badCode = await runCli(['node', 'rulecheck', 'audit', '--cwd', tmpRepo], errIo);
      expect(badCode).toBe(2);
      expect(stderr.join('\n')).toContain('Configuration error');
    } finally {
      fs.rmSync(tmpRepo, { recursive: true, force: true });
    }
  });

  it('limits code checks to changed files with --changed while still auditing all instructions', async () => {
    const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-git-'));
    try {
      execFileSync('git', ['init'], { cwd: tmpRepo, stdio: 'ignore' });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], {
        cwd: tmpRepo,
        stdio: 'ignore',
      });
      execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: tmpRepo, stdio: 'ignore' });

      fs.writeFileSync(
        path.join(tmpRepo, 'AGENTS.md'),
        '- Do not use `console.log`.\n- Write clean code.\n',
        'utf8',
      );
      fs.mkdirSync(path.join(tmpRepo, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpRepo, 'src', 'legacy.ts'),
        'export function legacy() { console.log("old"); }\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpRepo, 'src', 'feature.ts'),
        'export function feature() { return 42; }\n',
        'utf8',
      );
      execFileSync('git', ['add', '.'], { cwd: tmpRepo, stdio: 'ignore' });
      execFileSync('git', ['commit', '-m', 'initial'], { cwd: tmpRepo, stdio: 'ignore' });

      // Modify only src/feature.ts cleanly
      fs.writeFileSync(
        path.join(tmpRepo, 'src', 'feature.ts'),
        'export function feature() { return 43; }\n',
        'utf8',
      );

      const { io, stdout } = createTestIo();
      const code = await runCli(
        ['node', 'rulecheck', 'audit', '--cwd', tmpRepo, '--changed', '--format', 'json'],
        io,
      );
      const parsed = JSON.parse(stdout.join('\n')) as {
        changedOnly: boolean;
        vagueInstructions: unknown[];
        ruleResults: Array<{ ruleId: string; status: string; checkedFiles: number }>;
      };

      expect(code).toBe(0);
      expect(parsed.changedOnly).toBe(true);
      expect(parsed.vagueInstructions).toHaveLength(1);
      const consoleRule = parsed.ruleResults.find((r) => r.ruleId === 'no-console-log');
      expect(consoleRule?.checkedFiles).toBe(1);
      expect(consoleRule?.status).toBe('pass');
    } finally {
      fs.rmSync(tmpRepo, { recursive: true, force: true });
    }
  });
});
