import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyInstructions,
  detectConflicts,
  detectDuplicates,
  detectVagueInstructions,
  normalizeInstructions,
  runAudit,
  type RawInstruction,
} from '@rulecheck/core';
import { createBuiltinRules } from '@rulecheck/rules';

const FIXTURES_DIR = path.resolve(import.meta.dirname, '..', 'fixtures');

function makeNormalized(texts: Array<{ file: string; line: number; text: string }>) {
  const raw: RawInstruction[] = texts.map((t) => ({
    originalText: t.text,
    location: { file: t.file, startLine: t.line, endLine: t.line },
    format: 'agents-md',
    headingContext: [],
  }));
  return classifyInstructions(normalizeInstructions(raw));
}

describe('classification and audit intelligence detectors', () => {
  it('classifies instructions transparently across all four categories', () => {
    const items = makeNormalized([
      { file: 'AGENTS.md', line: 1, text: 'Do not use `console.log`.' },
      { file: 'AGENTS.md', line: 2, text: 'Keep functions small.' },
      { file: 'AGENTS.md', line: 3, text: 'Write clean code.' },
      { file: 'AGENTS.md', line: 4, text: 'Keep production bundle size under 150KB.' },
    ]);

    expect(items[0]?.classification).toBe('enforceable');
    expect(items[1]?.classification).toBe('ai-assisted');
    expect(items[2]?.classification).toBe('ambiguous');
    expect(items[3]?.classification).toBe('unsupported');

    for (const item of items) {
      expect(item.classificationReason.length).toBeGreaterThan(15);
    }
  });

  it('detects exact and near-duplicate instructions while ignoring unrelated instructions', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'duplicate-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.duplicates.length).toBeGreaterThanOrEqual(2);
    const exactDup = report.duplicates.find((d) => d.kind === 'exact');
    expect(exactDup).toBeDefined();
    expect(exactDup?.instructions.length).toBe(3);

    const nonDupItems = makeNormalized([
      { file: 'AGENTS.md', line: 1, text: 'Use TypeScript for frontend components.' },
      { file: 'AGENTS.md', line: 2, text: 'Use Vitest for unit tests.' },
    ]);
    expect(detectDuplicates(nonDupItems)).toHaveLength(0);
  });

  it('detects confirmed and possible conflicts and respects disjoint scopes', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'conflict-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.summary.confirmedConflicts).toBeGreaterThanOrEqual(2);
    expect(report.summary.possibleConflicts).toBeGreaterThanOrEqual(1);

    // Ensure "Use TypeScript for frontend" vs "Use JavaScript for backend" is NOT flagged
    const disjointItems = makeNormalized([
      { file: 'AGENTS.md', line: 1, text: 'Use TypeScript for frontend components.' },
      { file: 'AGENTS.md', line: 2, text: 'Write backend scripts in JavaScript.' },
    ]);
    expect(detectConflicts(disjointItems)).toHaveLength(0);
  });

  it('detects vague instructions and provides intent-preserving suggestions', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'vague-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.vagueInstructions).toHaveLength(5);
    for (const finding of report.vagueInstructions) {
      expect(finding.reason.length).toBeGreaterThan(10);
      expect(finding.suggestion.length).toBeGreaterThan(15);
    }

    const specificItems = makeNormalized([
      { file: 'AGENTS.md', line: 1, text: 'Do not import lodash.' },
    ]);
    expect(detectVagueInstructions(specificItems)).toHaveLength(0);
  });

  it('classifies unsupported domain rules honestly without claiming enforceability', async () => {
    const report = await runAudit({
      cwd: path.join(FIXTURES_DIR, 'unsupported-repo'),
      rules: createBuiltinRules(),
    });

    expect(report.summary.classifications.unsupported).toBe(4);
    expect(report.summary.classifications.enforceable).toBe(0);
    expect(report.ruleResults).toHaveLength(0);
    expect(report.exitCode).toBe(0);
  });
});
