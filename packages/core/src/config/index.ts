import fs from 'node:fs';
import path from 'node:path';
import type { RuleCheckConfig } from '../types/index.js';

export const DEFAULT_CONFIG: RuleCheckConfig = {
  include: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'],
  exclude: [
    'node_modules/**',
    'dist/**',
    'build/**',
    'out/**',
    'coverage/**',
    '.git/**',
    '.next/**',
    '.turbo/**',
  ],
  instructionPaths: [],
  rules: {
    'no-prohibited-dependencies': true,
    'no-prohibited-imports': true,
    'no-console-log': true,
    'require-api-tests': true,
    'require-typescript': true,
    'naming-location-conventions': true,
  },
  severity: {
    error: 'fail',
    warning: 'warn',
  },
  failOn: {
    duplicates: false,
    conflicts: false,
    vague: false,
  },
};

export class ConfigValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigValidationError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new ConfigValidationError(
      `Invalid configuration for "${field}": expected an array of non-empty strings.`,
    );
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new ConfigValidationError(
        `Invalid configuration for "${field}": expected an array of non-empty strings.`,
      );
    }
    result.push(item);
  }
  return result;
}

export function validateConfig(raw: unknown): RuleCheckConfig {
  if (!isPlainObject(raw)) {
    throw new ConfigValidationError(
      'Invalid configuration: root value in rulecheck.config.json must be a JSON object.',
    );
  }

  const allowedTopKeys = new Set([
    'include',
    'exclude',
    'instructionPaths',
    'rules',
    'severity',
    'failOn',
    '$schema',
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowedTopKeys.has(key)) {
      throw new ConfigValidationError(
        `Unknown configuration option "${key}". Allowed keys: include, exclude, instructionPaths, rules, severity, failOn.`,
      );
    }
  }

  const include =
    raw['include'] !== undefined
      ? assertStringArray(raw['include'], 'include')
      : [...DEFAULT_CONFIG.include];

  const exclude =
    raw['exclude'] !== undefined
      ? assertStringArray(raw['exclude'], 'exclude')
      : [...DEFAULT_CONFIG.exclude];

  const instructionPaths =
    raw['instructionPaths'] !== undefined
      ? assertStringArray(raw['instructionPaths'], 'instructionPaths')
      : [...DEFAULT_CONFIG.instructionPaths];

  const rules: Record<string, boolean> = { ...DEFAULT_CONFIG.rules };
  if (raw['rules'] !== undefined) {
    if (!isPlainObject(raw['rules'])) {
      throw new ConfigValidationError(
        'Invalid configuration for "rules": expected an object mapping rule IDs to booleans.',
      );
    }
    for (const [ruleId, enabled] of Object.entries(raw['rules'])) {
      if (typeof enabled !== 'boolean') {
        throw new ConfigValidationError(
          `Invalid configuration for "rules.${ruleId}": expected a boolean (true or false).`,
        );
      }
      rules[ruleId] = enabled;
    }
  }

  const severity = { ...DEFAULT_CONFIG.severity };
  if (raw['severity'] !== undefined) {
    if (!isPlainObject(raw['severity'])) {
      throw new ConfigValidationError('Invalid configuration for "severity": expected an object.');
    }
    if (raw['severity']['error'] !== undefined) {
      const errVal = raw['severity']['error'];
      if (errVal !== 'fail' && errVal !== 'warn') {
        throw new ConfigValidationError(
          'Invalid configuration for "severity.error": expected "fail" or "warn".',
        );
      }
      severity.error = errVal;
    }
    if (raw['severity']['warning'] !== undefined) {
      const warnVal = raw['severity']['warning'];
      if (warnVal !== 'warn' && warnVal !== 'fail' && warnVal !== 'ignore') {
        throw new ConfigValidationError(
          'Invalid configuration for "severity.warning": expected "warn", "fail", or "ignore".',
        );
      }
      severity.warning = warnVal;
    }
  }

  const failOn = { ...DEFAULT_CONFIG.failOn };
  if (raw['failOn'] !== undefined) {
    if (!isPlainObject(raw['failOn'])) {
      throw new ConfigValidationError('Invalid configuration for "failOn": expected an object.');
    }
    for (const key of ['duplicates', 'conflicts', 'vague'] as const) {
      if (raw['failOn'][key] !== undefined) {
        if (typeof raw['failOn'][key] !== 'boolean') {
          throw new ConfigValidationError(
            `Invalid configuration for "failOn.${key}": expected a boolean.`,
          );
        }
        failOn[key] = raw['failOn'][key];
      }
    }
  }

  return {
    include,
    exclude,
    instructionPaths,
    rules,
    severity,
    failOn,
  };
}

export function loadConfig(
  repoRoot: string,
  configPath?: string,
): {
  config: RuleCheckConfig;
  configFilePath: string | null;
} {
  const targetPath = configPath
    ? path.resolve(repoRoot, configPath)
    : path.join(repoRoot, 'rulecheck.config.json');

  if (!fs.existsSync(targetPath)) {
    if (configPath) {
      throw new ConfigValidationError(`Configuration file not found: ${targetPath}`);
    }
    return {
      config: structuredClone(DEFAULT_CONFIG),
      configFilePath: null,
    };
  }

  let content: string;
  try {
    content = fs.readFileSync(targetPath, 'utf8');
  } catch (error) {
    throw new ConfigValidationError(
      `Failed to read configuration file "${targetPath}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch (error) {
    throw new ConfigValidationError(
      `Invalid JSON in configuration file "${targetPath}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  return {
    config: validateConfig(parsed),
    configFilePath: targetPath,
  };
}
