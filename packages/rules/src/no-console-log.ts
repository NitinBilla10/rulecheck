import ts from 'typescript';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';
import { filterFilesForInstructions, getLocationAndSnippet, parseTsSourceFile } from './utils.js';

function getTriggeringInstructions(instructions: NormalizedInstruction[]): NormalizedInstruction[] {
  return instructions.filter(
    (inst) =>
      /\b(do not|don't|never|avoid|prohibit|forbid|disallow|no)\b.*\bconsole\.log\b/i.test(
        inst.normalizedText,
      ) || /\bno\s+console\.log\b/i.test(inst.normalizedText),
  );
}

export const noConsoleLogRule: RuleDefinition = {
  id: 'no-console-log',
  name: 'No console.log',
  description: 'Detects console.log calls when prohibited by repository instructions.',
  isApplicable(instructions) {
    return getTriggeringInstructions(instructions).length > 0;
  },
  evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const triggering = getTriggeringInstructions(context.instructions);
    const triggeredBy = triggering.map((t) => t.location);

    const excludeTests = triggering.some((t) =>
      /\b(production|src|application)\b/i.test(t.normalizedText),
    );
    const targetFiles = filterFilesForInstructions(context.sourceFiles, triggering, excludeTests);

    if (targetFiles.length === 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message:
          'No JavaScript or TypeScript source files found in scope to check console.log usage.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      });
    }

    const evidence: RuleEvidence[] = [];
    let checkedFiles = 0;

    for (const relPath of targetFiles) {
      const sourceFile = parseTsSourceFile(context.repoRoot, relPath);
      if (!sourceFile) {
        continue;
      }
      checkedFiles += 1;

      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'console' &&
          node.expression.name.text === 'log'
        ) {
          const loc = getLocationAndSnippet(sourceFile, node.getStart(sourceFile));
          evidence.push({
            file: relPath,
            line: loc.line,
            column: loc.column,
            snippet: loc.snippet,
            detail: 'Disallowed console.log() call.',
          });
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    if (evidence.length > 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'fail',
        severity: 'error',
        message: `Found ${evidence.length} console.log ${evidence.length === 1 ? 'call' : 'calls'} across ${checkedFiles} checked file(s).`,
        triggeredBy,
        evidence,
        checkedFiles,
      });
    }

    return Promise.resolve({
      ruleId: this.id,
      ruleName: this.name,
      status: 'pass',
      severity: 'info',
      message: `Checked ${checkedFiles} file(s); no console.log calls found.`,
      triggeredBy,
      evidence: [],
      checkedFiles,
    });
  },
};
