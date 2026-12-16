import path from 'node:path';
import { loadConfig } from './config/index.js';
import {
  discoverInstructionFiles,
  discoverSourceFiles,
  findRepoRoot,
  getGitChangedFiles,
} from './scanner/index.js';
import { parseInstructionFiles } from './parser/index.js';
import { normalizeInstructions } from './normalizer/index.js';
import { classifyInstructions } from './classifier/index.js';
import { detectDuplicates } from './detectors/duplicates.js';
import { detectConflicts } from './detectors/conflicts.js';
import { detectVagueInstructions } from './detectors/vague.js';
import { evaluateRules } from './evaluator/index.js';
import { buildAuditReport } from './aggregator/index.js';
import type { AuditReport, RuleDefinition } from './types/index.js';

export const CORE_VERSION = '0.1.0';

export interface RunAuditOptions {
  cwd?: string;
  configPath?: string;
  changedOnly?: boolean;
  rules?: RuleDefinition[];
}

export async function runAudit(options: RunAuditOptions = {}): Promise<AuditReport> {
  const repoRoot = options.cwd ? path.resolve(options.cwd) : findRepoRoot(process.cwd());
  const { config } = loadConfig(repoRoot, options.configPath);

  const discovery = await discoverInstructionFiles(repoRoot, config);
  const errors: string[] = [];

  const parsed = parseInstructionFiles(discovery.files);
  const normalized = normalizeInstructions(parsed.instructions);
  const classified = classifyInstructions(normalized);

  const duplicates = detectDuplicates(classified);
  const conflicts = detectConflicts(classified);
  const vagueInstructions = detectVagueInstructions(classified);

  let changedFiles: string[] | undefined;
  if (options.changedOnly) {
    changedFiles = getGitChangedFiles(repoRoot);
  }

  const sourceFiles = await discoverSourceFiles(repoRoot, config, changedFiles);

  const ruleResults = await evaluateRules(options.rules ?? [], {
    repoRoot,
    instructions: classified,
    sourceFiles,
    ...(changedFiles !== undefined ? { changedFiles } : {}),
    config,
  });

  return buildAuditReport({
    version: CORE_VERSION,
    repoRoot,
    changedOnly: Boolean(options.changedOnly),
    discoveredFiles: parsed.files,
    instructions: classified,
    duplicates,
    conflicts,
    vagueInstructions,
    ruleResults,
    warnings: discovery.warnings,
    errors,
    config,
  });
}
