import type {
  AuditReport,
  AuditSummary,
  ClassificationCounts,
  ConflictFinding,
  DuplicateFinding,
  InstructionFile,
  NormalizedInstruction,
  RuleCheckConfig,
  RuleCheckResult,
  VagueFinding,
} from '../types/index.js';

export interface AggregateInput {
  version: string;
  repoRoot: string;
  changedOnly: boolean;
  discoveredFiles: InstructionFile[];
  instructions: NormalizedInstruction[];
  duplicates: DuplicateFinding[];
  conflicts: ConflictFinding[];
  vagueInstructions: VagueFinding[];
  ruleResults: RuleCheckResult[];
  warnings?: string[];
  errors: string[];
  config: RuleCheckConfig;
}

export function buildAuditReport(input: AggregateInput): AuditReport {
  const classifications: ClassificationCounts = {
    enforceable: 0,
    'ai-assisted': 0,
    ambiguous: 0,
    unsupported: 0,
  };

  for (const inst of input.instructions) {
    classifications[inst.classification] += 1;
  }

  const confirmedConflicts = input.conflicts.filter((c) => c.status === 'confirmed').length;
  const possibleConflicts = input.conflicts.filter((c) => c.status === 'possible').length;

  const rulesPassed = input.ruleResults.filter((r) => r.status === 'pass').length;
  const rulesFailed = input.ruleResults.filter((r) => r.status === 'fail').length;
  const rulesWarning = input.ruleResults.filter((r) => r.status === 'warning').length;
  const rulesUnknown = input.ruleResults.filter((r) => r.status === 'unknown').length;

  const summary: AuditSummary = {
    filesDiscovered: input.discoveredFiles.length,
    instructionsAnalyzed: input.instructions.length,
    classifications,
    duplicates: input.duplicates.length,
    confirmedConflicts,
    possibleConflicts,
    vagueInstructions: input.vagueInstructions.length,
    rulesPassed,
    rulesFailed,
    rulesWarning,
    rulesUnknown,
    executionErrors: input.errors.length,
  };

  let exitCode: 0 | 1 | 2 = 0;

  if (input.errors.length > 0) {
    exitCode = 2;
  } else {
    const hasRuleFailure =
      (rulesFailed > 0 && input.config.severity.error === 'fail') ||
      (rulesWarning > 0 && input.config.severity.warning === 'fail');

    const hasConfiguredFindingFailure =
      (input.config.failOn.duplicates && input.duplicates.length > 0) ||
      (input.config.failOn.conflicts && input.conflicts.length > 0) ||
      (input.config.failOn.vague && input.vagueInstructions.length > 0);

    if (hasRuleFailure || hasConfiguredFindingFailure) {
      exitCode = 1;
    }
  }

  return {
    tool: 'rulecheck',
    version: input.version,
    generatedAt: new Date().toISOString(),
    repoRoot: input.repoRoot,
    changedOnly: input.changedOnly,
    discoveredFiles: input.discoveredFiles,
    instructions: input.instructions,
    duplicates: input.duplicates,
    conflicts: input.conflicts,
    vagueInstructions: input.vagueInstructions,
    ruleResults: input.ruleResults,
    warnings: input.warnings ?? [],
    errors: input.errors,
    summary,
    exitCode,
  };
}
