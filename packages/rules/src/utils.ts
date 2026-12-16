import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { InstructionScope, NormalizedInstruction } from '@rulecheck/core';

export function isTestFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return (
    /(?:^|\/)(?:__tests__|tests?|spec)\//.test(lower) ||
    /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(lower)
  );
}

export function scopeGlobToRegex(glob: string): RegExp {
  const cleaned = glob.replace(/\\/g, '/').replace(/^\.\//, '');
  let regexStr = '^';
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i]!;
    if (ch === '*') {
      if (cleaned[i + 1] === '*') {
        if (cleaned[i + 2] === '/') {
          regexStr += '(?:.*/)?';
          i += 3;
          continue;
        }
        regexStr += '.*';
        i += 2;
        continue;
      }
      regexStr += '[^/]*';
      i += 1;
      continue;
    }
    if (ch === '?') {
      regexStr += '[^/]';
      i += 1;
      continue;
    }
    if ('\\^$.|+()[]{}'.includes(ch)) {
      regexStr += `\\${ch}`;
    } else {
      regexStr += ch;
    }
    i += 1;
  }
  regexStr += '$';
  return new RegExp(regexStr, 'i');
}

export function matchesInstructionScope(relPath: string, scope: InstructionScope): boolean {
  const posix = relPath.replace(/\\/g, '/');

  if (scope.paths.length > 0) {
    const matchesPath = scope.paths.some((p) => {
      const normalized = p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
      return (
        posix === normalized ||
        posix.startsWith(`${normalized}/`) ||
        posix.includes(`/${normalized}/`)
      );
    });
    if (!matchesPath) {
      return false;
    }
  }

  if (scope.globs.length > 0) {
    const matchesGlob = scope.globs.some((g) => scopeGlobToRegex(g).test(posix));
    if (!matchesGlob) {
      return false;
    }
  }

  if (scope.paths.length === 0 && scope.globs.length === 0 && scope.area) {
    const lower = posix.toLowerCase();
    if (scope.area === 'frontend') {
      return /(?:^|\/)(?:frontend|client|ui|components?|pages|views)\//.test(lower);
    }
    if (scope.area === 'backend') {
      return /(?:^|\/)(?:backend|server|api|routes?|controllers?|services?)\//.test(lower);
    }
  }

  return true;
}

export function filterFilesForInstructions(
  files: string[],
  instructions: NormalizedInstruction[],
  excludeTests = false,
): string[] {
  const candidates = excludeTests ? files.filter((f) => !isTestFile(f)) : files;
  if (instructions.length === 0) {
    return candidates;
  }

  // If any triggering instruction is repository-wide, all candidate files apply
  const hasGlobal = instructions.some(
    (inst) => inst.scope.paths.length === 0 && inst.scope.globs.length === 0 && !inst.scope.area,
  );
  if (hasGlobal) {
    return candidates;
  }

  return candidates.filter((file) =>
    instructions.some((inst) => matchesInstructionScope(file, inst.scope)),
  );
}

export function parseTsSourceFile(repoRoot: string, relPath: string): ts.SourceFile | null {
  const absPath = path.resolve(repoRoot, relPath);
  try {
    const content = fs.readFileSync(absPath, 'utf8');
    const ext = path.extname(relPath).toLowerCase();
    const scriptKind =
      ext === '.tsx'
        ? ts.ScriptKind.TSX
        : ext === '.jsx'
          ? ts.ScriptKind.JSX
          : ext === '.js' || ext === '.mjs' || ext === '.cjs'
            ? ts.ScriptKind.JS
            : ts.ScriptKind.TS;

    return ts.createSourceFile(absPath, content, ts.ScriptTarget.Latest, true, scriptKind);
  } catch {
    return null;
  }
}

export function getLocationAndSnippet(
  sourceFile: ts.SourceFile,
  pos: number,
): { line: number; column: number; snippet: string } {
  const lc = sourceFile.getLineAndCharacterOfPosition(pos);
  const line = lc.line + 1;
  const column = lc.character + 1;
  const lines = sourceFile.text.split(/\r?\n/);
  const snippet = (lines[lc.line] ?? '').trim().slice(0, 140);
  return { line, column, snippet };
}
