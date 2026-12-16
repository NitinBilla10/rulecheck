import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import fg from 'fast-glob';
import type { InstructionFile, InstructionFormat, RuleCheckConfig } from '../types/index.js';

const BUILTIN_INSTRUCTION_PATTERNS = [
  'AGENTS.md',
  '**/AGENTS.md',
  'CLAUDE.md',
  '**/CLAUDE.md',
  '.cursor/rules/**/*.mdc',
  '**/.cursor/rules/**/*.mdc',
  '.github/copilot-instructions.md',
  '**/.github/copilot-instructions.md',
];

const ALWAYS_IGNORED_DIRS = [
  '**/node_modules/**',
  '**/.git/**',
  '**/dist/**',
  '**/build/**',
  '**/out/**',
  '**/coverage/**',
  '**/.next/**',
  '**/.turbo/**',
];

export function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

export function findRepoRoot(startDir: string): string {
  const resolved = path.resolve(startDir);
  let current = resolved;

  while (true) {
    if (fs.existsSync(path.join(current, '.git'))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return resolved;
    }
    current = parent;
  }
}

interface GitignoreRule {
  negated: boolean;
  dirOnly: boolean;
  regex: RegExp;
}

function globToRegex(pattern: string, anchored: boolean): RegExp {
  let regexStr = anchored ? '^' : '(?:^|/)';
  let i = 0;

  while (i < pattern.length) {
    const ch = pattern[i]!;
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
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

  regexStr += '(?:/.*)?$';
  return new RegExp(regexStr);
}

export function createGitignoreMatcher(repoRoot: string): (relativePosixPath: string) => boolean {
  const gitignorePath = path.join(repoRoot, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    return () => false;
  }

  let content = '';
  try {
    content = fs.readFileSync(gitignorePath, 'utf8');
  } catch {
    return () => false;
  }

  const rules: GitignoreRule[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    let pattern = trimmed;
    let negated = false;
    if (pattern.startsWith('!')) {
      negated = true;
      pattern = pattern.slice(1);
    }

    const dirOnly = pattern.endsWith('/');
    if (dirOnly) {
      pattern = pattern.slice(0, -1);
    }

    const anchored = pattern.startsWith('/');
    if (anchored) {
      pattern = pattern.slice(1);
    }

    if (!pattern) {
      continue;
    }

    // Never allow .gitignore to hide core instruction files inside .cursor or .github unless explicitly matched
    rules.push({
      negated,
      dirOnly,
      regex: globToRegex(pattern, anchored || pattern.includes('/')),
    });
  }

  return (relativePosixPath: string): boolean => {
    let ignored = false;
    for (const rule of rules) {
      if (rule.regex.test(relativePosixPath)) {
        ignored = !rule.negated;
      }
    }
    return ignored;
  };
}

export function isInsideRepo(repoRootReal: string, candidatePath: string): boolean {
  try {
    const candidateReal = fs.realpathSync(candidatePath);
    const rel = path.relative(repoRootReal, candidateReal);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch {
    return false;
  }
}

export function detectInstructionFormat(relativePath: string): InstructionFormat {
  const normalized = relativePath.toLowerCase();
  const base = path.posix.basename(normalized);
  if (base === 'agents.md') {
    return 'agents-md';
  }
  if (base === 'claude.md') {
    return 'claude-md';
  }
  if (normalized.endsWith('.mdc') && normalized.includes('.cursor/rules/')) {
    return 'cursor-mdc';
  }
  if (normalized.endsWith('.github/copilot-instructions.md')) {
    return 'copilot-md';
  }
  return 'custom';
}

export interface DiscoveryResult {
  files: InstructionFile[];
  warnings: string[];
}

export async function discoverInstructionFiles(
  repoRoot: string,
  config: RuleCheckConfig,
): Promise<DiscoveryResult> {
  const repoRootReal = fs.realpathSync(repoRoot);
  const isGitIgnored = createGitignoreMatcher(repoRoot);
  const warnings: string[] = [];

  const patterns = [...BUILTIN_INSTRUCTION_PATTERNS, ...config.instructionPaths];
  const ignore = [...ALWAYS_IGNORED_DIRS];

  const entries = await fg(patterns, {
    cwd: repoRoot,
    dot: true,
    onlyFiles: true,
    followSymbolicLinks: false,
    unique: true,
    ignore,
  });

  const discovered: InstructionFile[] = [];
  const seenRelative = new Set<string>();

  for (const entry of entries.sort()) {
    const relPosix = toPosixPath(entry);
    if (seenRelative.has(relPosix)) {
      continue;
    }

    // Respect .gitignore for non-dot instruction files; .cursor/rules and .github are still allowed if explicitly discovered unless ignored directly
    const isBuiltInDotDir =
      relPosix.includes('.cursor/rules/') || relPosix.endsWith('.github/copilot-instructions.md');
    if (!isBuiltInDotDir && isGitIgnored(relPosix)) {
      continue;
    }

    const absPath = path.resolve(repoRoot, entry);
    try {
      const stat = fs.lstatSync(absPath);
      if (stat.isSymbolicLink() && !isInsideRepo(repoRootReal, absPath)) {
        warnings.push(`Skipped symlink pointing outside repository: ${relPosix}`);
        continue;
      }
      if (!isInsideRepo(repoRootReal, absPath)) {
        warnings.push(`Skipped file outside repository boundary: ${relPosix}`);
        continue;
      }
      const content = fs.readFileSync(absPath, 'utf8');
      const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;

      seenRelative.add(relPosix);
      discovered.push({
        path: absPath,
        relativePath: relPosix,
        format: detectInstructionFormat(relPosix),
        parseWarnings: [],
        lineCount,
      });
    } catch (error) {
      warnings.push(
        `Could not read instruction file ${relPosix}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return { files: discovered, warnings };
}

export function getGitChangedFiles(repoRoot: string): string[] | undefined {
  try {
    // Collect both staged/unstaged working tree changes and changes vs HEAD~1 if available
    const output = execFileSync('git', ['status', '--porcelain', '-uall'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });

    const changed = new Set<string>();
    for (const line of output.split(/\r?\n/)) {
      if (line.length < 4) {
        continue;
      }
      const rawPath = line.slice(3).trim();
      const arrowIdx = rawPath.indexOf(' -> ');
      const target = arrowIdx >= 0 ? rawPath.slice(arrowIdx + 4) : rawPath;
      const cleaned = target.replace(/^"|"$/g, '');
      if (cleaned) {
        changed.add(toPosixPath(cleaned));
      }
    }

    // If working tree is clean, check diff against HEAD~1 (useful in CI / post-commit checks)
    if (changed.size === 0) {
      try {
        const diffOutput = execFileSync('git', ['diff', '--name-only', 'HEAD~1', 'HEAD'], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        for (const line of diffOutput.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) {
            changed.add(toPosixPath(trimmed));
          }
        }
      } catch {
        // Repo might only have a single commit; leave changed empty
      }
    }

    return [...changed].sort();
  } catch {
    return undefined;
  }
}

export async function discoverSourceFiles(
  repoRoot: string,
  config: RuleCheckConfig,
  changedFiles?: string[],
): Promise<string[]> {
  const repoRootReal = fs.realpathSync(repoRoot);
  const isGitIgnored = createGitignoreMatcher(repoRoot);

  const entries = await fg(config.include, {
    cwd: repoRoot,
    dot: false,
    onlyFiles: true,
    followSymbolicLinks: false,
    unique: true,
    ignore: [...ALWAYS_IGNORED_DIRS, ...config.exclude],
  });

  const changedSet = changedFiles ? new Set(changedFiles.map(toPosixPath)) : null;
  const result: string[] = [];

  for (const entry of entries.sort()) {
    const relPosix = toPosixPath(entry);
    if (isGitIgnored(relPosix)) {
      continue;
    }
    if (changedSet && !changedSet.has(relPosix)) {
      continue;
    }
    const absPath = path.resolve(repoRoot, entry);
    if (!isInsideRepo(repoRootReal, absPath)) {
      continue;
    }
    result.push(relPosix);
  }

  return result;
}
