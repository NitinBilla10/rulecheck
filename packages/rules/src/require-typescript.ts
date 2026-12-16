import path from 'node:path';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';
import { filterFilesForInstructions } from './utils.js';

function getTriggeringInstructions(instructions: NormalizedInstruction[]): NormalizedInstruction[] {
  return instructions.filter((inst) => {
    const t = inst.normalizedText;
    return (
      /\buse\s+typescript\b.*\binstead\s+of\s+javascript\b/i.test(t) ||
      /\b(do not|don't|never|no|avoid|prohibit)\b.*\b(javascript|\.jsx?)\s+files?\b/i.test(t) ||
      /\b(all|new)\b.*\b(files?|components?|modules?|code)\b.*\b(must|should)\s+(?:be|use)\s+(?:written\s+in\s+)?typescript\b/i.test(
        t,
      ) ||
      /\bonly\s+use\s+(?:\.ts|\.tsx|typescript)\b/i.test(t)
    );
  });
}

const TOOLING_CONFIG_REGEX =
  /(?:^|\/)(?:eslint|prettier|vite|vitest|jest|babel|webpack|postcss|tailwind|next|rollup|tsup)\.config\.(?:js|cjs|mjs)$/i;

export const requireTypescriptRule: RuleDefinition = {
  id: 'require-typescript',
  name: 'Require TypeScript Files',
  description:
    'Detects JavaScript (.js/.jsx/.mjs/.cjs) files in directories where repository instructions require TypeScript.',
  isApplicable(instructions) {
    return getTriggeringInstructions(instructions).length > 0;
  },
  evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const triggering = getTriggeringInstructions(context.instructions);
    const triggeredBy = triggering.map((t) => t.location);

    const targetFiles = filterFilesForInstructions(context.sourceFiles, triggering).filter(
      (file) => !TOOLING_CONFIG_REGEX.test(file),
    );

    if (targetFiles.length === 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No source files found in the TypeScript-required scope.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      });
    }

    const evidence: RuleEvidence[] = [];
    for (const relPath of targetFiles) {
      const ext = path.posix.extname(relPath).toLowerCase();
      if (ext === '.js' || ext === '.jsx' || ext === '.mjs' || ext === '.cjs') {
        evidence.push({
          file: relPath,
          detail: `Found "${ext}" file in a scope where TypeScript is required.`,
        });
      }
    }

    if (evidence.length > 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'fail',
        severity: 'error',
        message: `Found ${evidence.length} JavaScript ${evidence.length === 1 ? 'file' : 'files'} in directories requiring TypeScript.`,
        triggeredBy,
        evidence,
        checkedFiles: targetFiles.length,
      });
    }

    return Promise.resolve({
      ruleId: this.id,
      ruleName: this.name,
      status: 'pass',
      severity: 'info',
      message: `Checked ${targetFiles.length} file(s); all files in scope use TypeScript.`,
      triggeredBy,
      evidence: [],
      checkedFiles: targetFiles.length,
    });
  },
};
