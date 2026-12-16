import type { RuleDefinition } from '@rulecheck/core';
import { noConsoleLogRule } from './no-console-log.js';
import { noProhibitedDependenciesRule } from './no-prohibited-dependencies.js';
import { noProhibitedImportsRule } from './no-prohibited-imports.js';
import { requireApiTestsRule } from './require-api-tests.js';
import { requireTypescriptRule } from './require-typescript.js';
import { namingLocationConventionsRule } from './naming-location-conventions.js';

export const RULES_VERSION = '0.1.0';

export function createBuiltinRules(): RuleDefinition[] {
  return [
    noProhibitedDependenciesRule,
    noProhibitedImportsRule,
    noConsoleLogRule,
    requireApiTestsRule,
    requireTypescriptRule,
    namingLocationConventionsRule,
  ];
}

export {
  noProhibitedDependenciesRule,
  noProhibitedImportsRule,
  noConsoleLogRule,
  requireApiTestsRule,
  requireTypescriptRule,
  namingLocationConventionsRule,
};
