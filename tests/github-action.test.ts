import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveEffectiveExitCode, runGitHubAction } from '../packages/github-action/src/index.js';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', 'fixtures');

describe('GitHub Action runner and workflow security', () => {
  it('runs audit and writes markdown output file with configurable threshold', async () => {
    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-action-'));
    try {
      const outFile = path.join(tmpOut, 'summary.md');
      const result = await runGitHubAction({
        workingDirectory: path.join(FIXTURES_DIR, 'vague-repo'),
        changedOnly: false,
        failOn: 'error',
        reportFormat: 'markdown',
        outputFile: outFile,
      });

      expect(result.exitCode).toBe(0);
      expect(fs.existsSync(outFile)).toBe(true);
      expect(result.markdown).toContain('# RuleCheck Audit Report');

      // With failOn = 'warning', vague instructions trigger exitCode 1
      expect(resolveEffectiveExitCode(result.report, 'warning')).toBe(1);
      expect(resolveEffectiveExitCode(result.report, 'none')).toBe(0);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });

  it('uses read-only permissions and SHA-pinned actions in example workflow', () => {
    const workflowPath = path.resolve(
      import.meta.dirname,
      '..',
      '.github',
      'workflows',
      'rulecheck.yml',
    );
    const content = fs.readFileSync(workflowPath, 'utf8');
    expect(content).toContain('contents: read');
    expect(content).not.toContain('pull_request_target');
    expect(content).toMatch(/actions\/checkout@[0-9a-f]{40}/);
    expect(content).toMatch(/actions\/setup-node@[0-9a-f]{40}/);
    expect(content).toMatch(/pnpm\/action-setup@[0-9a-f]{40}/);
  });
});
