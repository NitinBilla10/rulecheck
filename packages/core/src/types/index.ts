export type InstructionFormat = 'agents-md' | 'claude-md' | 'cursor-mdc' | 'copilot-md' | 'custom';

export type InstructionCategory =
  | 'coding-style'
  | 'architecture'
  | 'dependencies'
  | 'testing'
  | 'security'
  | 'naming-conventions'
  | 'file-organization'
  | 'api-design'
  | 'error-handling'
  | 'documentation';

export type InstructionClassification = 'enforceable' | 'ai-assisted' | 'ambiguous' | 'unsupported';

export type InstructionPolarity = 'prohibit' | 'require' | 'prefer' | 'informational';

export interface SourceLocation {
  /** POSIX-style path relative to the repository root */
  file: string;
  startLine: number;
  endLine: number;
}

export interface InstructionScope {
  paths: string[];
  globs: string[];
  language?: 'typescript' | 'javascript' | 'both';
  area?: string;
  alwaysApply?: boolean;
}

export interface InstructionFile {
  /** Absolute path on disk */
  path: string;
  /** POSIX-style path relative to repository root */
  relativePath: string;
  format: InstructionFormat;
  frontmatter?: Record<string, unknown>;
  parseWarnings: string[];
  lineCount: number;
}

export interface RawInstruction {
  originalText: string;
  location: SourceLocation;
  format: InstructionFormat;
  headingContext: string[];
  frontmatter?: Record<string, unknown>;
}

export interface NormalizedInstruction {
  id: string;
  originalText: string;
  normalizedText: string;
  location: SourceLocation;
  format: InstructionFormat;
  headingContext: string[];
  category: InstructionCategory;
  classification: InstructionClassification;
  classificationReason: string;
  confidence: number;
  scope: InstructionScope;
  polarity: InstructionPolarity;
  keywords: string[];
}

export interface DuplicateFinding {
  kind: 'exact' | 'near-duplicate';
  similarity: number;
  reason: string;
  instructions: Array<{
    id: string;
    text: string;
    location: SourceLocation;
  }>;
}

export interface ConflictFinding {
  status: 'confirmed' | 'possible';
  confidence: number;
  topic: string;
  reason: string;
  instructionA: {
    id: string;
    text: string;
    location: SourceLocation;
    scope: InstructionScope;
  };
  instructionB: {
    id: string;
    text: string;
    location: SourceLocation;
    scope: InstructionScope;
  };
}

export interface VagueFinding {
  id: string;
  instruction: string;
  location: SourceLocation;
  reason: string;
  suggestion: string;
  confidence: number;
}

export type RuleStatus = 'pass' | 'fail' | 'warning' | 'unknown';

export interface RuleEvidence {
  file: string;
  line?: number;
  column?: number;
  snippet?: string;
  detail: string;
}

export interface RuleCheckResult {
  ruleId: string;
  ruleName: string;
  status: RuleStatus;
  severity: 'error' | 'warning' | 'info';
  message: string;
  triggeredBy: SourceLocation[];
  evidence: RuleEvidence[];
  checkedFiles: number;
}

export interface RuleCheckConfig {
  include: string[];
  exclude: string[];
  instructionPaths: string[];
  rules: Record<string, boolean>;
  severity: {
    error: 'fail' | 'warn';
    warning: 'warn' | 'fail' | 'ignore';
  };
  failOn: {
    duplicates: boolean;
    conflicts: boolean;
    vague: boolean;
  };
}

export interface RuleContext {
  repoRoot: string;
  instructions: NormalizedInstruction[];
  sourceFiles: string[];
  changedFiles?: string[];
  config: RuleCheckConfig;
}

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  isApplicable(instructions: NormalizedInstruction[]): boolean;
  evaluate(context: RuleContext): Promise<RuleCheckResult>;
}

export interface ClassificationCounts {
  enforceable: number;
  'ai-assisted': number;
  ambiguous: number;
  unsupported: number;
}

export interface AuditSummary {
  filesDiscovered: number;
  instructionsAnalyzed: number;
  classifications: ClassificationCounts;
  duplicates: number;
  confirmedConflicts: number;
  possibleConflicts: number;
  vagueInstructions: number;
  rulesPassed: number;
  rulesFailed: number;
  rulesWarning: number;
  rulesUnknown: number;
  executionErrors: number;
}

export interface AuditReport {
  tool: 'rulecheck';
  version: string;
  generatedAt: string;
  repoRoot: string;
  changedOnly: boolean;
  discoveredFiles: InstructionFile[];
  instructions: NormalizedInstruction[];
  duplicates: DuplicateFinding[];
  conflicts: ConflictFinding[];
  vagueInstructions: VagueFinding[];
  ruleResults: RuleCheckResult[];
  warnings: string[];
  errors: string[];
  summary: AuditSummary;
  exitCode: 0 | 1 | 2;
}
