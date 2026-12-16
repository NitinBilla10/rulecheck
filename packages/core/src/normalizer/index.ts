import crypto from 'node:crypto';
import type {
  InstructionCategory,
  InstructionPolarity,
  InstructionScope,
  NormalizedInstruction,
  RawInstruction,
} from '../types/index.js';

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'with',
  'by',
  'from',
  'as',
  'is',
  'are',
  'be',
  'been',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'into',
  'when',
  'where',
  'which',
  'while',
  'all',
  'every',
  'any',
  'should',
  'must',
  'shall',
  'always',
  'please',
  'ensure',
  'make',
  'sure',
  'code',
]);

export function cleanNormalizedText(text: string): string {
  return text
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferCategory(text: string, headingContext: string[]): InstructionCategory {
  const combined = `${headingContext.join(' ')} ${text}`.toLowerCase();

  if (/\b(test|tests|testing|spec|vitest|jest|playwright|cypress|coverage|mock)\b/.test(combined)) {
    return 'testing';
  }
  if (
    /\b(secret|token|password|auth|sanitize|xss|csrf|sql injection|eval|vulnerability|security|permission|encrypt)\b/.test(
      combined,
    )
  ) {
    return 'security';
  }
  if (
    /\b(dependency|dependencies|package|packages|npm|pnpm|yarn|install|import|imports|lodash|moment|axios)\b/.test(
      combined,
    )
  ) {
    return 'dependencies';
  }
  if (
    /\b(error|errors|exception|exceptions|try\/catch|error handler|logging|logger|console\.log)\b/.test(
      combined,
    )
  ) {
    return 'error-handling';
  }
  if (
    /\b(api|endpoint|endpoints|route|routes|rest|graphql|controller|response|status code)\b/.test(
      combined,
    )
  ) {
    return 'api-design';
  }
  if (
    /\b(name|naming|camelcase|pascalcase|kebab-case|snake_case|prefix|suffix|convention)\b/.test(
      combined,
    )
  ) {
    return 'naming-conventions';
  }
  if (
    /\b(folder|directory|directories|file location|place .* in|put .* in|structure|organize|organization|module boundary)\b/.test(
      combined,
    )
  ) {
    return 'file-organization';
  }
  if (/\b(doc|docs|documentation|readme|jsdoc|tsdoc|comment|comments|changelog)\b/.test(combined)) {
    return 'documentation';
  }
  if (
    /\b(architecture|layer|layers|clean architecture|hexagonal|mvc|repository pattern|separation of concerns|scalable|scalability)\b/.test(
      combined,
    )
  ) {
    return 'architecture';
  }
  return 'coding-style';
}

export function inferPolarity(text: string): InstructionPolarity {
  const lower = text.toLowerCase().trim();
  if (
    /\b(do not|don't|never|must not|mustn't|cannot|can't|prohibit|prohibited|forbid|forbidden|disallow|ban|banned|avoid|no\s+(?:use|using|console|imports?|dependencies?))\b/.test(
      lower,
    )
  ) {
    return 'prohibit';
  }
  if (
    /\b(must|always|require|required|only use|shall|every|all\b.*\bmust)\b/.test(lower) ||
    /^(?:use|write|place|put|store|keep|follow|handle|ensure)\b/.test(lower)
  ) {
    return 'require';
  }
  if (/\b(prefer|should|recommend|recommended|try to|aim to)\b/.test(lower)) {
    return 'prefer';
  }
  return 'informational';
}

function parseFrontmatterGlobs(frontmatter?: Record<string, unknown>): string[] {
  if (!frontmatter) {
    return [];
  }
  const rawGlobs = frontmatter['globs'];
  if (typeof rawGlobs === 'string') {
    return rawGlobs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(rawGlobs)) {
    return rawGlobs.filter((item): item is string => typeof item === 'string').map((s) => s.trim());
  }
  return [];
}

export function inferScope(raw: RawInstruction, normalizedText: string): InstructionScope {
  const globs = parseFrontmatterGlobs(raw.frontmatter);
  const paths = new Set<string>();

  // Extract explicit directory/file paths from text and headings
  const pathRegex =
    /(?:^|\s|`|\()((?:src|app|lib|pages|routes|api|components|packages|tests?|utils|hooks|services|server|client|frontend|backend)\/[a-zA-Z0-9_.*\-/]+)/g;
  const combinedSource = `${raw.headingContext.join(' ')} ${raw.originalText}`;
  let match: RegExpExecArray | null;
  while ((match = pathRegex.exec(combinedSource)) !== null) {
    const candidate = match[1]?.replace(/[.,;:!?)'"`]+$/, '');
    if (candidate) {
      paths.add(candidate);
    }
  }

  // Also capture single-segment directory mentions like "in src/" or "in components/"
  const dirRegex = /\b(?:in|under|inside|for)\s+`?([a-zA-Z0-9_-]+\/)`?/g;
  while ((match = dirRegex.exec(combinedSource)) !== null) {
    const candidate = match[1]?.replace(/\/$/, '');
    if (candidate && candidate.length > 1) {
      paths.add(candidate);
    }
  }

  const textLower = normalizedText.toLowerCase();
  const headingLower = raw.headingContext.join(' ').toLowerCase();
  const detectArea = (s: string): string | undefined => {
    if (/\b(frontend|ui|react|vue|svelte|components?|client)\b/.test(s)) {
      return 'frontend';
    }
    if (/\b(backend|server|api|routes?|endpoints?|database|db)\b/.test(s)) {
      return 'backend';
    }
    if (/\b(tests?|testing|spec|e2e)\b/.test(s)) {
      return 'testing';
    }
    return undefined;
  };
  const isExplicitlyGlobal =
    /\b(all\s+application\s+code|all\s+code|repository[- ]wide|repo[- ]wide|everywhere)\b/.test(
      textLower,
    );
  const area = isExplicitlyGlobal ? undefined : (detectArea(textLower) ?? detectArea(headingLower));
  const lower = `${headingLower} ${textLower}`;

  const mentionsTs = /\b(typescript|\.tsx?)\b/.test(lower);
  const mentionsJs = /\b(javascript|\.jsx?)\b/.test(lower);
  let language: InstructionScope['language'];
  if (mentionsTs && mentionsJs) {
    language = 'both';
  } else if (mentionsTs) {
    language = 'typescript';
  } else if (mentionsJs) {
    language = 'javascript';
  }

  const alwaysApply =
    typeof raw.frontmatter?.['alwaysApply'] === 'boolean'
      ? raw.frontmatter['alwaysApply']
      : undefined;

  return {
    paths: [...paths],
    globs,
    ...(language ? { language } : {}),
    ...(area ? { area } : {}),
    ...(alwaysApply !== undefined ? { alwaysApply } : {}),
  };
}

export function extractKeywords(normalizedText: string): string[] {
  const tokens = normalizedText
    .toLowerCase()
    .replace(/[^a-z0-9_./-\s]/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/^[./-]+|[./-]+$/g, ''))
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
  return [...new Set(tokens)];
}

export function normalizeInstructions(rawList: RawInstruction[]): NormalizedInstruction[] {
  return rawList.map((raw) => {
    const normalizedText = cleanNormalizedText(raw.originalText);
    const category = inferCategory(normalizedText, raw.headingContext);
    const polarity = inferPolarity(normalizedText);
    const scope = inferScope(raw, normalizedText);
    const keywords = extractKeywords(normalizedText);
    const idSeed = `${raw.location.file}:${raw.location.startLine}:${raw.location.endLine}:${raw.originalText}`;
    const id = crypto.createHash('sha1').update(idSeed).digest('hex').slice(0, 12);

    return {
      id,
      originalText: raw.originalText,
      normalizedText,
      location: raw.location,
      format: raw.format,
      headingContext: raw.headingContext,
      category,
      // Classification will be refined by classifyInstruction
      classification: 'unsupported',
      classificationReason: 'Pending classification.',
      confidence: 0.5,
      scope,
      polarity,
      keywords,
    };
  });
}
