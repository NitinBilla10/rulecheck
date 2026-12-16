import type { DuplicateFinding, NormalizedInstruction } from '../types/index.js';
import { extractKeywords } from '../normalizer/index.js';

function canonicalText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`'".,;:!?()[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 && setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const FILLER_NOUNS = new Set([
  'package',
  'packages',
  'dependency',
  'dependencies',
  'file',
  'files',
]);

function normalizedTokensForSimilarity(normalizedText: string): string[] {
  const rewritten = normalizedText
    .toLowerCase()
    .replace(/\b(do not|don't|never|avoid|forbid|disallow|ban|must not)\b/g, 'prohibit')
    .replace(/\b(always|must|shall)\b/g, 'require');

  return extractKeywords(rewritten).filter((t) => !FILLER_NOUNS.has(t));
}

export function detectDuplicates(instructions: NormalizedInstruction[]): DuplicateFinding[] {
  const findings: DuplicateFinding[] = [];
  const exactGroups = new Map<string, NormalizedInstruction[]>();

  for (const instruction of instructions) {
    const canon = canonicalText(instruction.normalizedText);
    if (!canon) {
      continue;
    }
    const existing = exactGroups.get(canon);
    if (existing) {
      existing.push(instruction);
    } else {
      exactGroups.set(canon, [instruction]);
    }
  }

  const exactMemberIds = new Set<string>();
  const nearCheckPool: NormalizedInstruction[] = [];

  for (const group of exactGroups.values()) {
    nearCheckPool.push(group[0]!);
    if (group.length > 1) {
      for (const item of group) {
        exactMemberIds.add(item.id);
      }
      const files = new Set(group.map((g) => g.location.file));
      findings.push({
        kind: 'exact',
        similarity: 1,
        reason:
          files.size > 1
            ? 'Identical normalized instruction text appears across multiple instruction files.'
            : 'Identical normalized instruction text is repeated in the same file.',
        instructions: group.map((g) => ({
          id: g.id,
          text: g.originalText,
          location: g.location,
        })),
      });
    }
  }

  // Conservative near-duplicate check across unique canonical representatives:
  // must share polarity, >= 3 meaningful normalized tokens (including action), and >= 0.72 similarity.
  const nearPairedIds = new Set<string>();

  for (let i = 0; i < nearCheckPool.length; i += 1) {
    const a = nearCheckPool[i]!;
    if (nearPairedIds.has(a.id)) {
      continue;
    }
    const tokensA = normalizedTokensForSimilarity(a.normalizedText);
    if (tokensA.length < 3) {
      continue;
    }

    for (let j = i + 1; j < nearCheckPool.length; j += 1) {
      const b = nearCheckPool[j]!;
      if (nearPairedIds.has(b.id)) {
        continue;
      }
      if (a.polarity !== b.polarity) {
        continue;
      }
      const tokensB = normalizedTokensForSimilarity(b.normalizedText);
      if (tokensB.length < 3) {
        continue;
      }

      const similarity = jaccardSimilarity(tokensA, tokensB);
      if (similarity >= 0.72) {
        nearPairedIds.add(a.id);
        nearPairedIds.add(b.id);
        findings.push({
          kind: 'near-duplicate',
          similarity: Number(similarity.toFixed(2)),
          reason: `Instructions share the same ${a.polarity} intent and ${Math.round(similarity * 100)}% keyword overlap.`,
          instructions: [
            { id: a.id, text: a.originalText, location: a.location },
            { id: b.id, text: b.originalText, location: b.location },
          ],
        });
        break;
      }
    }
  }

  return findings;
}
