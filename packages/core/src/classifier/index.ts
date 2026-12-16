import type { InstructionClassification, NormalizedInstruction } from '../types/index.js';

export interface ClassificationOutcome {
  classification: InstructionClassification;
  reason: string;
  confidence: number;
}

interface PatternRule {
  test: (text: string) => boolean;
  classification: InstructionClassification;
  reason: string;
  confidence: number;
}

const ENFORCEABLE_PATTERNS: PatternRule[] = [
  {
    test: (t) =>
      /\b(do not|don't|never|avoid|prohibit|forbid|disallow|no)\b.*\bconsole\.log\b/i.test(t) ||
      /\bno\s+console\.(log|debug|info)\b/i.test(t),
    classification: 'enforceable',
    reason:
      'Prohibits console.log usage, which can be checked deterministically via TypeScript/JavaScript AST analysis.',
    confidence: 0.96,
  },
  {
    test: (t) =>
      /\b(do not|don't|never|avoid|prohibit|forbid|disallow|ban|must not)\b.*\b(import|require)\b/i.test(
        t,
      ) || /\bprohibited imports?\b/i.test(t),
    classification: 'enforceable',
    reason:
      'Prohibits specific imports, which can be checked deterministically via AST import analysis.',
    confidence: 0.92,
  },
  {
    test: (t) =>
      /\b(do not|don't|never|avoid|prohibit|forbid|disallow|ban|must not)\b.*\b(dependenc|package|install|lodash|moment|axios|underscore|request|jquery)\b/i.test(
        t,
      ) || /\bprohibited dependenc/i.test(t),
    classification: 'enforceable',
    reason:
      'Prohibits specific packages or dependencies, which can be checked deterministically against package.json and imports.',
    confidence: 0.92,
  },
  {
    test: (t) =>
      /\b(api\s+routes?|endpoints?|route\s+handlers?)\b.*\b(must|should|require|have)\b.*\btests?\b/i.test(
        t,
      ) || /\ball\s+api\s+routes?\b.*\btests?\b/i.test(t),
    classification: 'enforceable',
    reason:
      'Requires corresponding test files for API routes, which can be checked deterministically against repository files.',
    confidence: 0.9,
  },
  {
    test: (t) =>
      /\buse\s+typescript\b.*\binstead\s+of\s+javascript\b/i.test(t) ||
      /\b(do not|don't|never|no|avoid|prohibit)\b.*\b(javascript|\.jsx?)\s+files?\b/i.test(t) ||
      /\b(all|new)\b.*\b(files?|components?|modules?|code)\b.*\b(must|should)\s+(?:be|use)\s+(?:written\s+in\s+)?typescript\b/i.test(
        t,
      ) ||
      /\bonly\s+use\s+(?:\.ts|\.tsx|typescript)\b/i.test(t),
    classification: 'enforceable',
    reason:
      'Specifies TypeScript file usage requirements, which can be verified deterministically by checking file extensions in scope.',
    confidence: 0.92,
  },
  {
    test: (t) =>
      /\b(files?|components?|hooks?|tests?|specs?)\b.*\b(must|should)\b.*\b(pascalcase|kebab-case|camelCase|snake_case|start with|end with|be placed in|be located in)\b/i.test(
        t,
      ) ||
      /\b(place|put|store)\s+(?:all\s+)?(?:utils?|utilities|hooks?|components?|services?|routes?|tests?)\s+(?:files?\s+)?in\s+[a-z0-9_./-]+\b/i.test(
        t,
      ),
    classification: 'enforceable',
    reason:
      'Defines an explicit file naming or directory placement convention that can be verified deterministically.',
    confidence: 0.88,
  },
];

const VAGUE_AMBIGUOUS_PATTERNS: PatternRule[] = [
  {
    test: (t) =>
      /\bwrite\s+(?:clean|good|better|quality|solid|maintainable|nice|proper)\s+(?:and\s+(?:clean|maintainable|readable|scalable)\s+)?code\b/i.test(
        t,
      ),
    classification: 'ambiguous',
    reason:
      'Uses subjective quality adjectives ("clean", "good", "maintainable") without measurable rules or conventions.',
    confidence: 0.92,
  },
  {
    test: (t) =>
      /\buse\s+(?:appropriate|suitable|right|good|proper|best)\s+(?:libraries|packages|tools|patterns|methods|approaches)\b/i.test(
        t,
      ),
    classification: 'ambiguous',
    reason:
      'Uses open-ended terms ("appropriate", "suitable") without specifying selection criteria or approved packages.',
    confidence: 0.9,
  },
  {
    test: (t) =>
      /\bmake\s+(?:the\s+)?(?:system|app|application|code|architecture|api|service)\s+(?:scalable|fast|performant|robust|reliable|maintainable|secure|clean)\b/i.test(
        t,
      ),
    classification: 'ambiguous',
    reason:
      'States a broad non-functional goal without concrete architectural constraints or verification criteria.',
    confidence: 0.91,
  },
  {
    test: (t) =>
      /\b(?:follow|use|apply)\s+(?:industry\s+)?best\s+practices\b/i.test(t) ||
      /\boptimize\s+performance\b/i.test(t) ||
      /\bkeep\s+(?:things|code|it)\s+simple\b/i.test(t) ||
      /\bwrite\s+good\s+tests\b/i.test(t) ||
      /\bhandle\s+errors\s+(?:properly|well|gracefully|appropriately)\b/i.test(t),
    classification: 'ambiguous',
    reason:
      'Too broad and open to multiple interpretations; lacks actionable detail an AI agent or checker can verify.',
    confidence: 0.9,
  },
];

const AI_ASSISTED_PATTERNS: PatternRule[] = [
  {
    test: (t) =>
      /\bkeep\s+(?:functions?|methods?|components?|classes?|modules?)\s+(?:small|focused|short|concise|single[- ]purpose)\b/i.test(
        t,
      ),
    classification: 'ai-assisted',
    reason:
      'Expresses a clear qualitative code-structure guideline ("small/focused") that requires semantic judgment rather than a deterministic rule.',
    confidence: 0.87,
  },
  {
    test: (t) =>
      /\bfollow\s+(?:clean|hexagonal|layered|modular|domain[- ]driven)\s+architecture\b/i.test(t) ||
      /\bseparate\s+(?:business\s+logic|concerns|data\s+access)\b/i.test(t) ||
      /\bprefer\s+composition\s+over\s+inheritance\b/i.test(t),
    classification: 'ai-assisted',
    reason:
      'Describes an architectural design principle that requires semantic code understanding to evaluate.',
    confidence: 0.86,
  },
  {
    test: (t) =>
      /\bwrite\s+readable\s+code\b/i.test(t) ||
      /\buse\s+(?:descriptive|meaningful|clear)\s+(?:variable|function|symbol)?\s*names\b/i.test(
        t,
      ) ||
      /\bavoid\s+deep\s+nesting\b/i.test(t) ||
      /\bdocument\s+(?:public|exported|complex)\s+(?:functions?|apis?|methods?|interfaces?)\b/i.test(
        t,
      ) ||
      /\ball\s+api\s+routes?\s+must\s+use\s+(?:the\s+)?shared\s+error\s+handler\b/i.test(t) ||
      /\bhandle\s+api\s+errors?\s+individually\b/i.test(t),
    classification: 'ai-assisted',
    reason:
      'Represents a specific qualitative convention that can be reviewed semantically but lacks a built-in deterministic check in RuleCheck.',
    confidence: 0.83,
  },
];

export function classifyInstruction(instruction: NormalizedInstruction): ClassificationOutcome {
  const text = instruction.normalizedText;

  for (const rule of ENFORCEABLE_PATTERNS) {
    if (rule.test(text)) {
      return {
        classification: rule.classification,
        reason: rule.reason,
        confidence: rule.confidence,
      };
    }
  }

  for (const rule of VAGUE_AMBIGUOUS_PATTERNS) {
    if (rule.test(text)) {
      return {
        classification: rule.classification,
        reason: rule.reason,
        confidence: rule.confidence,
      };
    }
  }

  for (const rule of AI_ASSISTED_PATTERNS) {
    if (rule.test(text)) {
      return {
        classification: rule.classification,
        reason: rule.reason,
        confidence: rule.confidence,
      };
    }
  }

  return {
    classification: 'unsupported',
    reason:
      'RuleCheck has no built-in deterministic evaluator for this instruction and does not classify it as enforceable without reliable verification.',
    confidence: 0.75,
  };
}

export function classifyInstructions(
  instructions: NormalizedInstruction[],
): NormalizedInstruction[] {
  return instructions.map((instruction) => {
    const outcome = classifyInstruction(instruction);
    return {
      ...instruction,
      classification: outcome.classification,
      classificationReason: outcome.reason,
      confidence: outcome.confidence,
    };
  });
}
