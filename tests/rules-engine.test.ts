import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runAudit } from '@rulecheck/core';
import { createBuiltinRules } from '@rulecheck/rules';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', 'fixtures');

describe('deterministic rule engine', () => {
  it('passes all applicable checks on clean-repo', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'clean-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.exitCode).toBe(0);
    expect(report.summary.rulesFailed).toBe(0);
    expect(report.summary.rulesPassed).toBeGreaterThanOrEqual(3);
  });

  it('detects console.log violations in js-project and ignores comments', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'js-project'),
      rules: createBuiltinRules(),
    });

    expect(report.exitCode).toBe(1);
    const consoleRule = report.ruleResults.find((r) => r.ruleId === 'no-console-log');
    expect(consoleRule?.status).toBe('fail');
    expect(consoleRule?.evidence).toHaveLength(1);
    expect(consoleRule?.evidence[0]?.file).toBe('src/index.js');
    expect(consoleRule?.evidence[0]?.line).toBe(2);

    // Verify comments mentioning console.log are not flagged
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-comment-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'AGENTS.md'), '- Do not use `console.log`.\n', 'utf8');
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'src', 'clean.ts'),
        '// Do not call console.log("debug") here\nexport const ok = true;\n',
        'utf8',
      );
      const cleanReport = await runAudit({ cwd: tmpDir, rules: createBuiltinRules() });
      const rule = cleanReport.ruleResults.find((r) => r.ruleId === 'no-console-log');
      expect(rule?.status).toBe('pass');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('detects TypeScript enforcement, missing API tests, and naming violations in ts-project', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'ts-project'),
      rules: createBuiltinRules(),
    });

    expect(report.exitCode).toBe(1);
    const tsRule = report.ruleResults.find((r) => r.ruleId === 'require-typescript');
    expect(tsRule?.status).toBe('fail');
    expect(tsRule?.evidence[0]?.file).toBe('src/legacy.js');

    const apiRule = report.ruleResults.find((r) => r.ruleId === 'require-api-tests');
    expect(apiRule?.status).toBe('fail');
    expect(apiRule?.evidence[0]?.file).toBe('src/routes/users.ts');

    const namingRule = report.ruleResults.find((r) => r.ruleId === 'naming-location-conventions');
    expect(namingRule?.status).toBe('fail');
    expect(namingRule?.evidence[0]?.file).toBe('src/components/bad_button.tsx');
  });

  it('detects prohibited dependencies and prohibited imports', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'prohibited-imports-deps'),
      rules: createBuiltinRules(),
    });

    expect(report.exitCode).toBe(1);
    const depRule = report.ruleResults.find((r) => r.ruleId === 'no-prohibited-dependencies');
    expect(depRule?.status).toBe('fail');
    expect(depRule?.evidence[0]?.snippet).toContain('lodash');

    const impRule = report.ruleResults.find((r) => r.ruleId === 'no-prohibited-imports');
    expect(impRule?.status).toBe('fail');
    expect(impRule?.evidence.length).toBe(2);
  });

  it('returns unknown status without failing CI when scope has no verifiable files', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-unknown-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'AGENTS.md'), '- Do not use `console.log`.\n', 'utf8');
      const report = await runAudit({ cwd: tmpDir, rules: createBuiltinRules() });
      const rule = report.ruleResults.find((r) => r.ruleId === 'no-console-log');
      expect(rule?.status).toBe('unknown');
      expect(report.exitCode).toBe(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
