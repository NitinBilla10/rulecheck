import type { NormalizedInstruction, VagueFinding } from '../types/index.js';

interface VagueRule {
  test: (text: string) => boolean;
  reason: string;
  suggestion: string;
  confidence: number;
}

const VAGUE_RULES: VagueRule[] = [
  {
    test: (t) =>
      /\bwrite\s+(?:clean|good|better|quality|solid|maintainable|nice|proper)\s+(?:and\s+(?:clean|maintainable|readable|scalable)\s+)?code\b/i.test(
        t,
      ),
    reason:
      'Uses subjective adjectives ("clean", "maintainable", "good") without observable rules that an agent or linter can verify.',
    suggestion:
      'Use descriptive variable names, keep functions focused on one task, and follow the existing project formatting conventions.',
    confidence: 0.93,
  },
  {
    test: (t) =>
      /\bmake\s+(?:the\s+)?(?:system|app|application|code|architecture|api|service)\s+(?:scalable|fast|performant|robust|reliable)\b/i.test(
        t,
      ),
    reason:
      'States a high-level non-functional outcome ("scalable", "fast", "robust") without actionable implementation guidance.',
    suggestion:
      'Keep request handlers stateless, avoid unbounded in-memory state, and paginate list queries.',
    confidence: 0.91,
  },
  {
    test: (t) => /\b(?:follow|use|apply)\s+(?:industry\s+)?best\s+practices\b/i.test(t),
    reason:
      '"Best practices" differs across teams and frameworks and provides no specific guidance to follow.',
    suggestion:
      'Specify the exact conventions to follow (for example: strict TypeScript types, explicit error handling, and unit tests for new modules).',
    confidence: 0.94,
  },
  {
    test: (t) => /\boptimize\s+performance\b/i.test(t),
    reason:
      'Lacks a target (startup time, bundle size, query latency, memory) or measurable constraint.',
    suggestion:
      'Avoid unnecessary synchronous I/O and redundant loops in hot paths; measure bottlenecks before optimizing.',
    confidence: 0.9,
  },
  {
    test: (t) =>
      /\buse\s+(?:appropriate|suitable|right|good|proper|best)\s+(?:libraries|packages|tools|patterns|methods|approaches)\b/i.test(
        t,
      ),
    reason:
      'Does not name which libraries or patterns are approved or which alternatives should be avoided.',
    suggestion:
      'Reuse existing project dependencies before adding new packages, and document any newly introduced dependency.',
    confidence: 0.91,
  },
  {
    test: (t) => /\bhandle\s+errors?\s+(?:properly|well|gracefully|appropriately)\b/i.test(t),
    reason: 'Does not describe how errors should be caught, logged, typed, or returned to callers.',
    suggestion:
      'Catch expected failures explicitly, preserve error context, and return structured error responses without swallowing exceptions.',
    confidence: 0.89,
  },
  {
    test: (t) => /\bwrite\s+(?:good|proper|thorough|adequate)\s+tests\b/i.test(t),
    reason:
      'Does not clarify what behavior needs testing (new modules, edge cases, API routes) or which test conventions to follow.',
    suggestion:
      'Add unit or integration tests alongside new behavior covering both normal inputs and failure cases.',
    confidence: 0.88,
  },
  {
    test: (t) => /\bkeep\s+(?:things|code|it)\s+simple\b/i.test(t),
    reason: 'Too subjective without concrete guidance on control flow or abstraction boundaries.',
    suggestion:
      'Prefer straightforward control flow, avoid premature abstractions, and keep helper functions short.',
    confidence: 0.87,
  },
];

export function detectVagueInstructions(instructions: NormalizedInstruction[]): VagueFinding[] {
  const findings: VagueFinding[] = [];

  for (const instruction of instructions) {
    let matched = false;
    for (const rule of VAGUE_RULES) {
      if (rule.test(instruction.normalizedText)) {
        findings.push({
          id: instruction.id,
          instruction: instruction.originalText,
          location: instruction.location,
          reason: rule.reason,
          suggestion: rule.suggestion,
          confidence: rule.confidence,
        });
        matched = true;
        break;
      }
    }

    if (!matched && instruction.classification === 'ambiguous') {
      findings.push({
        id: instruction.id,
        instruction: instruction.originalText,
        location: instruction.location,
        reason: instruction.classificationReason,
        suggestion:
          'Rewrite this instruction with concrete, verifiable criteria (target files, allowed/prohibited APIs, or observable behavior).',
        confidence: instruction.confidence,
      });
    }
  }

  return findings;
}
