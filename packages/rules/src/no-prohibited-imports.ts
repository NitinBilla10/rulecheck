import ts from 'typescript';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';
import { getLocationAndSnippet, matchesInstructionScope, parseTsSourceFile } from './utils.js';

interface ProhibitedImportSpec {
  target: string;
  instruction: NormalizedInstruction;
}

const IMPORT_PATTERN =
  /\b(?:do not|don't|never|avoid|prohibit|forbid|disallow|ban|must not)\s+(?:import|require)\s+(?:from\s+)?[`'"]?([@a-z0-9._/*-]+)[`'"]?/gi;

const PROHIBITED_IMPORT_LIST_PATTERN = /\bprohibited\s+imports?\s*:\s*([^\n.]+)/gi;

function extractProhibitedImports(instructions: NormalizedInstruction[]): ProhibitedImportSpec[] {
  const specs: ProhibitedImportSpec[] = [];

  for (const inst of instructions) {
    const text = inst.originalText;
    let match: RegExpExecArray | null;

    IMPORT_PATTERN.lastIndex = 0;
    while ((match = IMPORT_PATTERN.exec(text)) !== null) {
      const target = match[1]?.replace(/[.,;:!?`'"]+$/, '');
      if (
        target &&
        !['a', 'an', 'the', 'any', 'from', 'package', 'packages', 'modules'].includes(
          target.toLowerCase(),
        )
      ) {
        specs.push({ target, instruction: inst });
      }
    }

    PROHIBITED_IMPORT_LIST_PATTERN.lastIndex = 0;
    while ((match = PROHIBITED_IMPORT_LIST_PATTERN.exec(text)) !== null) {
      const raw = match[1] ?? '';
      for (const item of raw.split(/[,]|(?:\band\b)/i)) {
        const target = item.replace(/[`'"\s]+/g, '');
        if (target) {
          specs.push({ target, instruction: inst });
        }
      }
    }
  }

  return specs;
}

function matchesImportSpecifier(specifier: string, prohibitedTarget: string): boolean {
  const s = specifier.toLowerCase();
  const t = prohibitedTarget.toLowerCase().replace(/\/\*$/, '');
  return s === t || s.startsWith(`${t}/`) || (t.startsWith('./') && s === t);
}

export const noProhibitedImportsRule: RuleDefinition = {
  id: 'no-prohibited-imports',
  name: 'No Prohibited Imports',
  description: 'Detects import/require statements prohibited by repository instructions.',
  isApplicable(instructions) {
    return extractProhibitedImports(instructions).length > 0;
  },
  evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const specs = extractProhibitedImports(context.instructions);
    const triggeredBy = specs.map((s) => s.instruction.location);

    if (context.sourceFiles.length === 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No JavaScript or TypeScript source files found in scope to check imports.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      });
    }

    const evidence: RuleEvidence[] = [];
    let checkedFiles = 0;

    for (const relPath of context.sourceFiles) {
      const activeSpecs = specs.filter((spec) =>
        matchesInstructionScope(relPath, spec.instruction.scope),
      );
      if (activeSpecs.length === 0) {
        continue;
      }

      const sourceFile = parseTsSourceFile(context.repoRoot, relPath);
      if (!sourceFile) {
        continue;
      }
      checkedFiles += 1;

      const checkSpecifier = (specifierText: string, node: ts.Node) => {
        for (const spec of activeSpecs) {
          if (matchesImportSpecifier(specifierText, spec.target)) {
            const loc = getLocationAndSnippet(sourceFile, node.getStart(sourceFile));
            evidence.push({
              file: relPath,
              line: loc.line,
              column: loc.column,
              snippet: loc.snippet,
              detail: `Prohibited import "${specifierText}" (disallowed by instruction targeting "${spec.target}").`,
            });
          }
        }
      };

      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
          checkSpecifier(node.moduleSpecifier.text, node);
        } else if (
          ts.isExportDeclaration(node) &&
          node.moduleSpecifier &&
          ts.isStringLiteral(node.moduleSpecifier)
        ) {
          checkSpecifier(node.moduleSpecifier.text, node);
        } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
          const firstArg = node.arguments[0];
          if (firstArg && ts.isStringLiteral(firstArg)) {
            const isRequire =
              ts.isIdentifier(node.expression) && node.expression.text === 'require';
            const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
            if (isRequire || isDynamicImport) {
              checkSpecifier(firstArg.text, node);
            }
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    if (checkedFiles === 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No source files matched the scope of the prohibited import instructions.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      });
    }

    if (evidence.length > 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'fail',
        severity: 'error',
        message: `Found ${evidence.length} prohibited ${evidence.length === 1 ? 'import' : 'imports'}.`,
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
      message: `Checked ${checkedFiles} file(s); no prohibited imports found.`,
      triggeredBy,
      evidence: [],
      checkedFiles,
    });
  },
};
