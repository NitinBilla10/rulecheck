import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  discoverInstructionFiles,
  isInsideRepo,
  normalizeInstructions,
  parseInstructionFiles,
  runAudit,
} from '@rulecheck/core';
import { createBuiltinRules } from '@rulecheck/rules';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', 'fixtures');

describe('discovery and parsing', () => {
  it('discovers nested instruction files in monorepo-nested', async () => {
    const repo = path.join(FIXTURES_DIR, 'monorepo-nested');
    const discovery = await discoverInstructionFiles(repo, DEFAULT_CONFIG);
    const paths = discovery.files.map((f) => f.relativePath);

    expect(paths).toContain('AGENTS.md');
    expect(paths).toContain('packages/web/CLAUDE.md');
    expect(paths).toContain('packages/api/.cursor/rules/api.mdc');
  });

  it('supports configurable additional instructionPaths and respects .gitignore', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-disc-'));
    try {
      fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'ignored-rules/\n', 'utf8');
      fs.mkdirSync(path.join(tmpDir, 'docs'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'ignored-rules'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'docs', 'AI_RULES.md'),
        '- Do not use `console.log`.\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'ignored-rules', 'AGENTS.md'),
        '- Should be ignored.\n',
        'utf8',
      );

      const discovery = await discoverInstructionFiles(tmpDir, {
        ...DEFAULT_CONFIG,
        instructionPaths: ['docs/AI_RULES.md'],
      });

      const relPaths = discovery.files.map((f) => f.relativePath);
      expect(relPaths).toEqual(['docs/AI_RULES.md']);
      expect(discovery.files[0]?.format).toBe('custom');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects paths resolving outside the repository root', () => {
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-outside-'));
    const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rulecheck-repo-'));
    try {
      const outsideFile = path.join(outsideDir, 'SECRET.md');
      fs.writeFileSync(outsideFile, '# Secret', 'utf8');
      expect(isInsideRepo(fs.realpathSync(repoDir), outsideFile)).toBe(false);
    } finally {
      fs.rmSync(outsideDir, { recursive: true, force: true });
      fs.rmSync(repoDir, { recursive: true, force: true });
    }
  });

  it('handles malformed YAML frontmatter and unclosed code fences gracefully', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'malformed-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.discoveredFiles).toHaveLength(2);
    const mdcFile = report.discoveredFiles.find((f) => f.relativePath.endsWith('broken.mdc'));
    const claudeFile = report.discoveredFiles.find((f) => f.relativePath === 'CLAUDE.md');

    expect(mdcFile?.parseWarnings.length).toBeGreaterThan(0);
    expect(claudeFile?.parseWarnings.some((w) => w.includes('Unclosed fenced code block'))).toBe(
      true,
    );
    expect(report.instructions.some((i) => i.normalizedText.includes('console.log'))).toBe(true);
    expect(report.exitCode).toBe(0);
  });

  it('preserves original text, source locations, and infers categories and scopes', async () => {
    const repo = path.join(FIXTURES_DIR, 'conflict-repo');
    const discovery = await discoverInstructionFiles(repo, DEFAULT_CONFIG);
    const parsed = parseInstructionFiles(discovery.files);
    const normalized = normalizeInstructions(parsed.instructions);

    const mdcInst = normalized.find((i) => i.location.file.endsWith('frontend.mdc'));
    expect(mdcInst).toBeDefined();
    expect(mdcInst?.scope.globs).toEqual(['src/components/**/*.tsx']);
    expect(mdcInst?.scope.alwaysApply).toBe(false);
    expect(mdcInst?.location.startLine).toBeGreaterThan(6);
  });
});
