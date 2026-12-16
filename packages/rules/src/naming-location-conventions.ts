import path from 'node:path';
import type {
  NormalizedInstruction,
  RuleCheckResult,
  RuleContext,
  RuleDefinition,
  RuleEvidence,
} from '@rulecheck/core';
import { isTestFile, matchesInstructionScope } from './utils.js';

type NamingStyle = 'pascalcase' | 'camelcase' | 'kebab-case' | 'snake_case';

interface ParsedConvention {
  instruction: NormalizedInstruction;
  kind: 'case' | 'prefix' | 'suffix' | 'location';
  style?: NamingStyle;
  affix?: string;
  targetDir?: string;
  subjectKeyword?: string;
}

function matchesNamingStyle(stem: string, style: NamingStyle): boolean {
  switch (style) {
    case 'pascalcase':
      return /^[A-Z][a-zA-Z0-9]*$/.test(stem);
    case 'camelcase':
      return /^[a-z][a-zA-Z0-9]*$/.test(stem);
    case 'kebab-case':
      return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stem);
    case 'snake_case':
      return /^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(stem);
  }
}

function extractConventions(instructions: NormalizedInstruction[]): ParsedConvention[] {
  const conventions: ParsedConvention[] = [];

  for (const inst of instructions) {
    const t = inst.normalizedText;

    const caseMatch = /\b(pascalcase|camelcase|kebab-case|snake_case)\b/i.exec(t);
    if (caseMatch?.[1]) {
      const style = caseMatch[1].toLowerCase() as NamingStyle;
      if (/\b(files?|components?|hooks?|utils?|utilities|modules?)\b/i.test(t)) {
        conventions.push({
          instruction: inst,
          kind: 'case',
          style,
        });
        continue;
      }
    }

    const prefixMatch =
      /\b(?:files?|hooks?|components?)\b.*\bmust\s+start\s+with\s+([a-zA-Z0-9_-]+)/i.exec(t);
    if (prefixMatch?.[1]) {
      conventions.push({
        instruction: inst,
        kind: 'prefix',
        affix: prefixMatch[1],
      });
      continue;
    }

    const suffixMatch =
      /\b(?:test|spec|hook|component|route)?\s*files?\b.*\bmust\s+end\s+with\s+([a-zA-Z0-9_.-]+)/i.exec(
        t,
      );
    if (suffixMatch?.[1]) {
      conventions.push({
        instruction: inst,
        kind: 'suffix',
        affix: suffixMatch[1],
      });
      continue;
    }

    const locMatch =
      /\b(?:place|put|store)\s+(?:all\s+)?(utils?|utilities|hooks?|components?|services?)\s+(?:files?\s+)?in\s+([a-z0-9_./-]+)/i.exec(
        t,
      );
    if (locMatch?.[1] && locMatch[2]) {
      conventions.push({
        instruction: inst,
        kind: 'location',
        subjectKeyword: locMatch[1].toLowerCase(),
        targetDir: locMatch[2].replace(/\/+$/, ''),
      });
    }
  }

  return conventions;
}

function stripMultiExt(fileName: string): string {
  return fileName.replace(/(?:\.(?:test|spec|stories|module))?\.[a-z0-9]+$/i, '');
}

export const namingLocationConventionsRule: RuleDefinition = {
  id: 'naming-location-conventions',
  name: 'Naming and Location Conventions',
  description:
    'Verifies explicit file naming or directory placement conventions specified in instructions.',
  isApplicable(instructions) {
    return extractConventions(instructions).length > 0;
  },
  evaluate(context: RuleContext): Promise<RuleCheckResult> {
    const conventions = extractConventions(context.instructions);
    const triggeredBy = conventions.map((c) => c.instruction.location);

    const evidence: RuleEvidence[] = [];
    let checkedFiles = 0;

    for (const conv of conventions) {
      if (conv.kind === 'location' && conv.targetDir && conv.subjectKeyword) {
        const keywordStem = conv.subjectKeyword.replace(/ies$/, 'y').replace(/s$/, '');
        const matchingFiles = context.sourceFiles.filter((file) => {
          if (isTestFile(file)) {
            return false;
          }
          const base = path.posix.basename(file).toLowerCase();
          return base.includes(keywordStem);
        });
        checkedFiles += matchingFiles.length;
        for (const file of matchingFiles) {
          if (!file.startsWith(`${conv.targetDir}/`) && !file.includes(`/${conv.targetDir}/`)) {
            evidence.push({
              file,
              detail: `File "${file}" appears to match "${conv.subjectKeyword}" convention but is outside "${conv.targetDir}/".`,
            });
          }
        }
        continue;
      }

      const scopedFiles = context.sourceFiles.filter((file) => {
        if (!matchesInstructionScope(file, conv.instruction.scope)) {
          return false;
        }
        const base = path.posix.basename(file).toLowerCase();
        if (base === 'index.ts' || base === 'index.tsx' || base === 'index.js') {
          return false;
        }
        if (conv.kind === 'suffix' && /\btest\b/i.test(conv.instruction.normalizedText)) {
          return isTestFile(file);
        }
        return !isTestFile(file);
      });

      checkedFiles += scopedFiles.length;

      for (const file of scopedFiles) {
        const base = path.posix.basename(file);
        const stem = stripMultiExt(base);

        if (conv.kind === 'case' && conv.style) {
          if (!matchesNamingStyle(stem, conv.style)) {
            evidence.push({
              file,
              detail: `Filename "${base}" does not follow ${conv.style} convention.`,
            });
          }
        } else if (conv.kind === 'prefix' && conv.affix) {
          if (!stem.startsWith(conv.affix)) {
            evidence.push({
              file,
              detail: `Filename "${base}" does not start with required prefix "${conv.affix}".`,
            });
          }
        } else if (conv.kind === 'suffix' && conv.affix) {
          if (!base.endsWith(conv.affix)) {
            evidence.push({
              file,
              detail: `Filename "${base}" does not end with required suffix "${conv.affix}".`,
            });
          }
        }
      }
    }

    if (checkedFiles === 0) {
      return Promise.resolve({
        ruleId: this.id,
        ruleName: this.name,
        status: 'unknown',
        severity: 'warning',
        message: 'No files in scope matched the naming or location convention criteria.',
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
        message: `Found ${evidence.length} naming or location convention ${evidence.length === 1 ? 'violation' : 'violations'}.`,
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
      message: `Checked ${checkedFiles} file(s); all filenames and locations comply with specified conventions.`,
      triggeredBy,
      evidence: [],
      checkedFiles,
    });
  },
};
