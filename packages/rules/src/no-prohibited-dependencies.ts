import fs from 'node:fs';
import path from 'node:path';
import fg from 'fast-glob';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';

interface ProhibitedDepSpec {
  packageName: string;
  instruction: NormalizedInstruction;
}

const DEP_PATTERN =
  /\b(?:do not|don't|never|avoid|prohibit|forbid|disallow|ban|must not)\s+(?:install|use|add|depend on|include)\s+(?:the\s+)?(?:package|dependency|library|module)?\s*`?([@a-z0-9][@a-z0-9._/-]*)`?/gi;

const PROHIBITED_LIST_PATTERN = /\bprohibited\s+(?:dependencies|packages)\s*:\s*([^\n.]+)/gi;

const NON_PACKAGE_WORDS = new Set([
  'a',
  'an',
  'the',
  'any',
  'console.log',
  'javascript',
  'typescript',
  'default',
  'named',
  'global',
  'shared',
  'package',
  'packages',
  'dependency',
  'dependencies',
  'external',
  'unapproved',
  'new',
  'this',
  'that',
  'it',
]);

function extractProhibitedDependencies(instructions: NormalizedInstruction[]): ProhibitedDepSpec[] {
  const specs: ProhibitedDepSpec[] = [];

  for (const inst of instructions) {
    const text = inst.originalText;
    const isDependencyInstruction =
      inst.category === 'dependencies' ||
      /\b(install|dependency|dependencies|package|packages|npm|pnpm|yarn)\b/i.test(text);

    if (!isDependencyInstruction) {
      continue;
    }

    let match: RegExpExecArray | null;
    DEP_PATTERN.lastIndex = 0;
    while ((match = DEP_PATTERN.exec(text)) !== null) {
      const pkg = match[1]?.replace(/[.,;:!?`'"]+$/, '').toLowerCase();
      if (pkg && !NON_PACKAGE_WORDS.has(pkg) && !pkg.includes(' ')) {
        specs.push({ packageName: pkg, instruction: inst });
      }
    }

    PROHIBITED_LIST_PATTERN.lastIndex = 0;
    while ((match = PROHIBITED_LIST_PATTERN.exec(text)) !== null) {
      const listRaw = match[1] ?? '';
      for (const item of listRaw.split(/[,/]|(?:\band\b)/i)) {
        const pkg = item.replace(/[`'"\s]+/g, '').toLowerCase();
        if (pkg && !NON_PACKAGE_WORDS.has(pkg)) {
          specs.push({ packageName: pkg, instruction: inst });
        }
      }
    }
  }

  return specs;
}

function findJsonKeyLine(rawJson: string, key: string): number | undefined {
  const lines = rawJson.split(/\r?\n/);
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`"${escaped}"\\s*:`);
  for (let i = 0; i < lines.length; i += 1) {
    if (regex.test(lines[i]!)) {
      return i + 1;
    }
  }
  return undefined;
}

export const noProhibitedDependenciesRule: RuleDefinition = {
  id: 'no-prohibited-dependencies',
  name: 'No Prohibited Dependencies',
  description:
    'Detects dependencies in package.json that are explicitly prohibited by instructions.',
  isApplicable(instructions) {
    return extractProhibitedDependencies(instructions).length > 0;
  },
  async evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const specs = extractProhibitedDependencies(context.instructions);
    const triggeredBy = specs.map((s) => s.instruction.location);

    const packageJsonFiles = await fg(['package.json', '**/package.json'], {
      cwd: context.repoRoot,
      onlyFiles: true,
      ignore: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/.git/**'],
    });

    if (packageJsonFiles.length === 0) {
      return {
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No package.json files found to verify prohibited dependencies.',
        triggeredBy,
        evidence: [],
        checkedFiles: 0,
      };
    }

    const evidence: RuleEvidence[] = [];
    const targetNames = new Set(specs.map((s) => s.packageName));

    for (const relPkg of packageJsonFiles.sort()) {
      const absPkg = path.resolve(context.repoRoot, relPkg);
      let raw: string;
      let parsed: Record<string, unknown>;
      try {
        raw = fs.readFileSync(absPkg, 'utf8');
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        continue;
      }

      const sections = [
        'dependencies',
        'devDependencies',
        'peerDependencies',
        'optionalDependencies',
      ] as const;

      for (const section of sections) {
        const deps = parsed[section];
        if (!deps || typeof deps !== 'object' || Array.isArray(deps)) {
          continue;
        }
        for (const [depName, depVersion] of Object.entries(deps as Record<string, unknown>)) {
          if (targetNames.has(depName.toLowerCase())) {
            const line = findJsonKeyLine(raw, depName);
            evidence.push({
              file: relPkg.replace(/\\/g, '/'),
              ...(line !== undefined ? { line } : {}),
              snippet: `"${depName}": "${String(depVersion)}"`,
              detail: `Prohibited dependency "${depName}" found in ${section}.`,
            });
          }
        }
      }
    }

    if (evidence.length > 0) {
      return {
        ruleId: this.id,
        ruleName: this.name,
        status: 'fail',
        severity: 'error',
        message: `Found ${evidence.length} prohibited ${evidence.length === 1 ? 'dependency' : 'dependencies'} in package.json.`,
        triggeredBy,
        evidence,
        checkedFiles: packageJsonFiles.length,
      };
    }

    return {
      ruleId: this.id,
      ruleName: this.name,
      status: 'pass',
      severity: 'info',
      message: `Checked ${packageJsonFiles.length} package.json file(s); no prohibited dependencies (${[...targetNames].join(', ')}) found.`,
      triggeredBy,
      evidence: [],
      checkedFiles: packageJsonFiles.length,
    };
  },
};
