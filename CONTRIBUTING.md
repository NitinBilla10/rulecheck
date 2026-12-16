# Contributing to RuleCheck

Thank you for your interest in contributing to **RuleCheck**!

## Local Development Setup

### Prerequisites

- Node.js `>= 20.0.0` (LTS 20 or 22 recommended)
- `pnpm` `>= 10`
- Git

### Setup

```bash
git clone <repository-url>
cd rulecheck
pnpm install
pnpm build
```

## Running Checks & Tests

```bash
pnpm build        # Build all workspace packages and bundle the GitHub Action
pnpm typecheck    # Run strict TypeScript type-checking across all packages
pnpm lint         # Run ESLint across packages and tests
pnpm format:check # Verify Prettier formatting
pnpm test         # Run the Vitest unit and integration test suite
```

## Architecture Overview

- `packages/core` (`@rulecheck/core`): Discovery, Markdown/MDC/YAML parsing, normalization, classification, duplicate/conflict/vague detectors, evaluator, aggregator, and reporters. Must stay independent of CLI and GitHub Action.
- `packages/rules` (`@rulecheck/rules`): Built-in deterministic TypeScript/JavaScript checks using the TypeScript Compiler API.
- `packages/cli` (`rulecheck-cli`): Commander.js + `@clack/prompts` CLI binary (`rulecheck`).
- `packages/github-action` (`@rulecheck/github-action`): Bundled Node 20 GitHub Action generating job summaries and exit codes.

## How to Add a New Deterministic Rule

1. Create a new rule module under `packages/rules/src/<rule-id>.ts` implementing `RuleDefinition` from `@rulecheck/core`.
2. Implement `isApplicable(instructions)` conservatively so the rule only runs when repository instructions explicitly provide enough criteria.
3. Implement `evaluate(context)` returning `pass`, `fail`, `warning`, or `unknown` with exact `evidence` entries (`file`, `line`, `snippet`, `detail`). Never return `fail` when context is missing — return `unknown`.
4. Never execute arbitrary repository scripts or modify repository files.
5. Register the rule in `packages/rules/src/index.ts` and add its default flag to `DEFAULT_CONFIG.rules` in `packages/core/src/config/index.ts`.
6. Update `packages/core/src/classifier/index.ts` if new instruction patterns should classify as `enforceable`.
7. Add fixture files and integration tests in `tests/`.

## Code Style

- Strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`).
- Format with Prettier (`pnpm format`) and verify ESLint (`pnpm lint`) before opening a PR.
- Keep functions small, focused, and free of duplicated logic.

## Pull Request Guidelines

- Keep PRs focused on a single bug fix or feature.
- Include tests for any behavioral change.
- Update documentation (`README.md`, `CHANGELOG.md`) when adding commands, options, or rules.
- Never claim compatibility with formats or tools that have not been tested.
