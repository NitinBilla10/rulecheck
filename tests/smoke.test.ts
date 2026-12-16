import { describe, expect, it } from 'vitest';
import { CORE_VERSION } from '@rulecheck/core';
import { RULES_VERSION } from '@rulecheck/rules';
import { CLI_VERSION } from 'rulecheck-cli';

describe('workspace smoke test', () => {
  it('resolves workspace packages', () => {
    expect(CORE_VERSION).toBe('0.1.0');
    expect(RULES_VERSION).toBe('0.1.0');
    expect(CLI_VERSION).toBe('0.1.0');
  });
});
