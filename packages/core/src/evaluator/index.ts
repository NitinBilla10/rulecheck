import type { RuleCheckResult, RuleContext, RuleDefinition } from '../types/index.js';

export async function evaluateRules(
  rules: RuleDefinition[],
  context: RuleContext,
): Promise<RuleCheckResult[]> {
  const results: RuleCheckResult[] = [];

  for (const rule of rules) {
    const enabledInConfig = context.config.rules[rule.id];
    if (enabledInConfig === false) {
      continue;
    }

    if (!rule.isApplicable(context.instructions)) {
      continue;
    }

    try {
      const result = await rule.evaluate(context);
      results.push(result);
    } catch (error) {
      results.push({
        ruleId: rule.id,
        ruleName: rule.name,
        status: 'unknown',
        severity: 'warning',
        message: `Rule evaluation encountered an unexpected error: ${error instanceof Error ? error.message : String(error)}`,
        triggeredBy: [],
        evidence: [],
        checkedFiles: 0,
      });
    }
  }

  return results;
}
