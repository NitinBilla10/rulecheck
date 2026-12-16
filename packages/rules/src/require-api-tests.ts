import path from 'node:path';
import fg from 'fast-glob';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';
import { isTestFile } from './utils.js';

function getTriggeringInstructions(instructions: NormalizedInstruction[]): NormalizedInstruction[] {
  return instructions.filter(
    (inst) =>
      /\b(api\s+routes?|endpoints?|route\s+handlers?)\b.*\b(must|should|require|have)\b.*\btests?\b/i.test(
        inst.normalizedText,
      ) || /\ball\s+api\s+routes?\b.*\btests?\b/i.test(inst.normalizedText),
  );
}

function isApiRouteFile(relPath: string): boolean {
  if (isTestFile(relPath)) {
    return false;
  }
  const posix = relPath.replace(/\\/g, '/').toLowerCase();
  if (posix.endsWith('.d.ts')) {
    return false;
  }
  const base = path.posix.basename(posix);
  if (base === 'index.ts' || base === 'index.js' || base === 'types.ts') {
    return false;
  }

  return (
    /(?:^|\/)(?:routes|api)\//.test(posix) ||
    /(?:^|\/)app\/api\/.*\/route\.(?:ts|tsx|js|jsx)$/.test(posix) ||
    /(?:^|\/)pages\/api\//.test(posix) ||
    /\.routes?\.(?:ts|tsx|js|jsx)$/.test(posix)
  );
}

function deriveRouteStem(relPath: string): string {
  const posix = relPath.replace(/\\/g, '/');
  const parsed = path.posix.parse(posix);
  // Handle Next.js app/api/users/route.ts -> users
  if (parsed.name === 'route') {
    return path.posix.basename(parsed.dir).toLowerCase();
  }
  return parsed.name.replace(/\.routes?$/i, '').toLowerCase();
}

export const requireApiTestsRule: RuleDefinition = {
  id: 'require-api-tests',
  name: 'Require API Route Tests',
  description:
    'Checks that API route files have corresponding test files when required by repository instructions.',
  isApplicable(instructions) {
    return getTriggeringInstructions(instructions).length > 0;
  },
  async evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const triggering = getTriggeringInstructions(context.instructions);
    const triggeredBy = triggering.map((t) => t.location);

    const candidateRouteFiles = context.sourceFiles.filter(isApiRouteFile);

    // Discover all test files in the repo (even when --changed filters sourceFiles!)
    const allTestFiles = (
      await fg(['**/*.{test,spec}.{ts,tsx,js,jsx,mjs,cjs}', '**/__tests__/**/*.{ts,tsx,js,jsx}'], {
        cwd: context.repoRoot,
        onlyFiles: true,
        ignore: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/.git/**'],
      })
    ).map((f) => f.replace(/\\/g, '/').toLowerCase());

    if (allTestFiles.length === 0 && candidateRouteFiles.length === 0) {
      return {
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No identifiable API route files or test conventions found in scope.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      };
    }

    if (candidateRouteFiles.length === 0) {
      return {
        ruleId: this.id,
        ruleName: this.name,
        status: context.changedFiles !== undefined ? 'pass' : 'unknown',
        severity: context.changedFiles !== undefined ? 'info' : 'warning',
        message:
          context.changedFiles !== undefined
            ? 'No API route files in the changed file set.'
            : 'No identifiable API route files found in the repository.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      };
    }

    const evidence: RuleEvidence[] = [];

    for (const routeFile of candidateRouteFiles) {
      const stem = deriveRouteStem(routeFile);
      const dir = path.posix.dirname(routeFile).toLowerCase();
      const hasMatchingTest = allTestFiles.some((testFile) => {
        const testBase = path.posix.basename(testFile);
        return (
          testBase.startsWith(`${stem}.`) ||
          testBase.startsWith(`${stem}-`) ||
          testBase.startsWith(`${stem}_`) ||
          (testFile.includes(`/${stem}.`) && testFile.includes('test')) ||
          (testFile.startsWith(`${dir}/`) && testBase.includes(stem))
        );
      });

      if (!hasMatchingTest) {
        evidence.push({
          file: routeFile,
          detail: `No corresponding test file found for API route "${routeFile}" (expected e.g. ${stem}.test.ts or ${stem}.spec.ts).`,
        });
      }
    }

    if (evidence.length > 0) {
      return {
        ruleId: this.id,
        ruleName: this.name,
        status: 'fail',
        severity: 'error',
        message: `${evidence.length} API route ${evidence.length === 1 ? 'file is' : 'files are'} missing a corresponding test file.`,
        triggeredBy,
        evidence,
        checkedFiles: candidateRouteFiles.length,
      };
    }

    return {
      ruleId: this.id,
      ruleName: this.name,
      status: 'pass',
      severity: 'info',
      message: `All ${candidateRouteFiles.length} API route file(s) have matching test files.`,
      triggeredBy,
      evidence: [],
      checkedFiles: candidateRouteFiles.length,
    };
  },
};
