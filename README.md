# RuleCheck

**Make your AI coding instructions reliable.**

RuleCheck is an open-source, local-first CLI and GitHub Action that scans repository-level AI coding instructions (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*.mdc`, `.github/copilot-instructions.md`), audits their quality, detects conflicts, duplicates, and vague guidelines, and runs deterministic checks for requirements that can be reliably verified.

> **Honest positioning:** RuleCheck does **not** claim to guarantee that an AI coding agent follows every instruction. It audits the clarity and consistency of your instruction files and checks only the subset of requirements that can be verified deterministically.

---

## Table of Contents

1. [Problem and Solution](#problem-and-solution)
2. [Features](#features)
3. [Supported Instruction Files](#supported-instruction-files)
4. [Installation](#installation)
5. [Quick Start](#quick-start)
6. [Example Terminal Output](#example-terminal-output)
7. [CLI Commands](#cli-commands)
8. [Configuration](#configuration)
9. [GitHub Actions Integration](#github-actions-integration)
10. [Supported Languages and Limitations](#supported-languages-and-limitations)
11. [How the Classification System Works](#how-the-classification-system-works)
12. [Security and Privacy](#security-and-privacy)
13. [Roadmap](#roadmap)
14. [Contributing](#contributing)
15. [License](#license)

---

## Problem and Solution

### The Problem

Modern repositories often accumulate AI instruction files across tools—`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*.mdc`, and `.github/copilot-instructions.md`. Over time, these instructions frequently suffer from:

- **Contradictions** between files or sections (e.g., JavaScript vs TypeScript for frontend components)
- **Duplicate or repeated rules** copied across multiple tools
- **Vague statements** ("Write clean code", "Optimize performance") that neither agents nor linters can verify consistently
- **Untestable claims** mixed together with concrete enforceable rules

### The Solution

RuleCheck parses and normalizes your instruction files locally, classifies every instruction transparently, surfaces quality findings with exact file and line locations, and runs an extensible deterministic rule engine against your JavaScript/TypeScript codebase—without requiring API keys, accounts, databases, or external AI calls.

---

## Features

- **Automatic discovery**: Recursively finds AI instruction files across standard paths and monorepo packages while respecting `.gitignore`, ignoring `node_modules`/build folders, and blocking symlinks that point outside the repository.
- **Structured parsing & normalization**: Uses `unified` + `remark-parse` and `yaml` to extract instructions with exact line numbers, heading context, inferred categories, scopes, and polarity.
- **Transparent classification**: Labels every instruction as `enforceable`, `ai-assisted`, `ambiguous`, or `unsupported` with a clear explanation.
- **Audit intelligence**:
  - Exact and conservative near-duplicate detection
  - Scope-aware conflict detection (`confirmed` vs `possible`)
  - Vague instruction detection with intent-preserving rewrite suggestions
- **Deterministic JS/TS rule engine**:
  - `no-prohibited-dependencies` — checks `package.json` files
  - `no-prohibited-imports` — checks ES imports, `export ... from`, `require()`, and dynamic `import()` via the TypeScript Compiler API
  - `no-console-log` — checks AST call expressions (ignoring comments and strings)
  - `require-api-tests` — checks API route files for matching `.test.*` / `.spec.*` files
  - `require-typescript` — detects `.js`/`.jsx`/`.mjs`/`.cjs` files in TypeScript-required scopes
  - `naming-location-conventions` — checks explicit casing (`PascalCase`, `camelCase`, `kebab-case`, `snake_case`), prefix/suffix, and directory placement conventions
- **Multiple output formats**: Readable terminal output (with `--no-color` and `NO_COLOR` support), JSON (`--format json`), and Markdown (`--format markdown` or `--output report.md`).
- **GitHub Actions ready**: Bundled Node 20 action with GitHub job summaries and configurable severity thresholds.

---

## Supported Instruction Files

| Tool / Format   | Paths Discovered                                                           |
| --------------- | -------------------------------------------------------------------------- |
| Agents standard | `AGENTS.md`, `**/AGENTS.md`                                                |
| Claude Code     | `CLAUDE.md`, `**/CLAUDE.md`                                                |
| Cursor rules    | `.cursor/rules/**/*.mdc`, `**/.cursor/rules/**/*.mdc`                      |
| GitHub Copilot  | `.github/copilot-instructions.md`, `**/.github/copilot-instructions.md`    |
| Custom paths    | Any paths/globs configured in `rulecheck.config.json` (`instructionPaths`) |

---

## Installation

RuleCheck requires **Node.js `>= 20.0.0`** (tested on Node 20 and Node 22 LTS).

> **Note on npm package name:** The unscoped name `rulecheck` is already registered on npm, so the CLI is packaged as `rulecheck-cli` (providing the `rulecheck` binary).

Run directly with `npx`:

```bash
npx rulecheck-cli audit
```

Or install globally / as a dev dependency:

```bash
pnpm add -D rulecheck-cli
# or
npm install --save-dev rulecheck-cli
```

From source in this repository:

```bash
pnpm install
pnpm build
node packages/cli/dist/bin.js audit
```

---

## Quick Start

1. Inspect the sample repository included in this repo, or run in your own project:

```bash
npx rulecheck-cli audit
```

2. Optionally generate a starter `rulecheck.config.json`:

```bash
npx rulecheck-cli init
```

3. Generate a Markdown or JSON report in CI:

```bash
npx rulecheck-cli audit --changed --output report.md
npx rulecheck-cli audit --format json
```

---

## Example Terminal Output

Running RuleCheck on [`examples/sample-repo`](./examples/sample-repo):

```text
RuleCheck — AI Instruction Audit

✓ Found 3 instruction files
  - .cursor/rules/frontend.mdc (cursor-mdc)
  - AGENTS.md (agents-md)
  - CLAUDE.md (claude-md)
✓ Parsed 9 instructions
✓ Completed instruction classification

Audit summary

Instructions analyzed: 9

Enforceable: 5
AI-assisted: 1
Ambiguous: 1
Unsupported: 2

Findings:

[CONFLICT] (confidence: 92%)

.cursor/rules/frontend.mdc:9
"All frontend components must use TypeScript."

CLAUDE.md:3
"Use JavaScript for frontend components."
Reason: Requires TypeScript vs Requires/prefers JavaScript. Both instructions target "frontend".

[WARNING] Vague instruction

AGENTS.md:5
"Write clean and maintainable code."
Why: Uses subjective adjectives ("clean", "maintainable", "good") without observable rules that an agent or linter can verify.

Suggested improvement:
"Use descriptive variable names, keep functions focused on one task, and follow the existing project formatting conventions."

[WARNING] Near-duplicate instruction

AGENTS.md:3 — "Do not use `console.log` in `src/` files."
AGENTS.md:7 — "Do not use `console.log`."
Reason: Instructions share the same prohibit intent and 75% keyword overlap.

Rule checks:

[PASS] No Prohibited Imports (no-prohibited-imports)
  Checked 1 file(s); no prohibited imports found.
  Triggered by: CLAUDE.md:4

[FAIL] No console.log (no-console-log)
  Found 1 console.log call across 1 checked file(s).
  Triggered by: AGENTS.md:3, AGENTS.md:7
  - src/routes/orders.ts:2: Disallowed console.log() call.
    console.log('Listing orders');

[FAIL] Require API Route Tests (require-api-tests)
  1 API route file is missing a corresponding test file.
  Triggered by: AGENTS.md:4
  - src/routes/orders.ts: No corresponding test file found for API route "src/routes/orders.ts" (expected e.g. orders.test.ts or orders.spec.ts).

[UNKNOWN] Require TypeScript Files (require-typescript)
  No source files found in the TypeScript-required scope.
  Triggered by: .cursor/rules/frontend.mdc:9

Summary:
1 potential conflict (1 confirmed)
1 vague instruction
1 duplicate
1 rule check passed, 2 failed, 0 warning, 1 unknown
0 execution errors

Run with --format json for machine-readable output.
```

---

## CLI Commands

### `rulecheck audit`

Scans instruction files, runs detectors and applicable deterministic checks, and prints a report.

| Option                  | Description                                                                               | Default                   |
| ----------------------- | ----------------------------------------------------------------------------------------- | ------------------------- |
| `-f, --format <format>` | Output format: `terminal`, `json`, or `markdown`                                          | `terminal`                |
| `-o, --output <file>`   | Write the report to a file (`.md`, `.json`, or text)                                      | —                         |
| `--changed`             | Limit deterministic code checks to Git-changed files (all instructions are still audited) | `false`                   |
| `-c, --config <path>`   | Path to `rulecheck.config.json`                                                           | `./rulecheck.config.json` |
| `--cwd <dir>`           | Repository directory to audit                                                             | Current directory         |
| `--no-color`            | Disable ANSI colors in terminal output                                                    | `false`                   |

### `rulecheck init`

Creates a starter `rulecheck.config.json` in the repository root.

| Option        | Description                                   | Default           |
| ------------- | --------------------------------------------- | ----------------- |
| `--cwd <dir>` | Target repository directory                   | Current directory |
| `--force`     | Overwrite an existing `rulecheck.config.json` | `false`           |
| `-y, --yes`   | Skip interactive confirmation prompts         | `false`           |

### Exit Codes

| Code | Meaning                                                                            |
| ---- | ---------------------------------------------------------------------------------- |
| `0`  | No actionable failures (`warning` and `unknown` results do not fail CI by default) |
| `1`  | Actionable rule failures found (or configured `failOn` threshold triggered)        |
| `2`  | Invalid configuration or execution error                                           |

---

## Configuration

`rulecheck.config.json` is optional. When omitted, RuleCheck uses sensible defaults.

```json
{
  "include": ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
  "exclude": [
    "node_modules/**",
    "dist/**",
    "build/**",
    "out/**",
    "coverage/**",
    ".git/**",
    ".next/**",
    ".turbo/**"
  ],
  "instructionPaths": [],
  "rules": {
    "no-prohibited-dependencies": true,
    "no-prohibited-imports": true,
    "no-console-log": true,
    "require-api-tests": true,
    "require-typescript": true,
    "naming-location-conventions": true
  },
  "severity": {
    "error": "fail",
    "warning": "warn"
  },
  "failOn": {
    "duplicates": false,
    "conflicts": false,
    "vague": false
  }
}
```

Invalid configuration keys or types produce explicit validation errors and exit with code `2`.

---

## GitHub Actions Integration

RuleCheck includes a bundled GitHub Action (`packages/github-action`) that reuses `@rulecheck/core` and `@rulecheck/rules` to write GitHub Actions job summaries and enforce configurable thresholds.

See [`.github/workflows/rulecheck.yml`](./.github/workflows/rulecheck.yml) for a complete, security-hardened workflow using:

- `permissions: contents: read` (read-only)
- `pull_request` and `workflow_dispatch` events (never `pull_request_target`)
- Third-party actions pinned to immutable commit SHAs
- Configurable `fail-on` (`error`, `warning`, or `none`) and `changed-only` inputs

---

## Supported Languages and Limitations

- **Supported code analysis languages**: JavaScript and TypeScript (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`) parsed statically via the TypeScript Compiler API.
- **Rule triggering**: Rules only run when repository instructions provide explicit enough requirements. RuleCheck never invents project policies.
- **No false failures on missing context**: When no files match a rule's scope (e.g., no `package.json` or no source files in a scoped directory), the rule reports `unknown`, which does not fail CI.
- **Limitations**:
  - Natural-language heuristics cannot catch every nuanced phrasing of contradictions or custom conventions.
  - Non-JS/TS languages (Python, Go, Rust, etc.) are not statically checked in v0.1.0; instructions targeting them are audited for clarity/conflicts/duplicates and classified transparently.

---

## How the Classification System Works

Every extracted instruction is classified deterministically into one of four categories:

| Classification  | Meaning                                                               | Example                                                |
| --------------- | --------------------------------------------------------------------- | ------------------------------------------------------ |
| **Enforceable** | Can be checked deterministically by RuleCheck's JS/TS rules           | `Do not use console.log.` / `Do not import lodash.`    |
| **AI-assisted** | Clear qualitative engineering guidance requiring semantic judgment    | `Keep functions small.` / `Follow clean architecture.` |
| **Ambiguous**   | Vague or open to multiple interpretations without measurable criteria | `Write clean code.` / `Use appropriate libraries.`     |
| **Unsupported** | Specific technical requirement with no built-in evaluator yet         | `Keep production bundle size under 150KB gzipped.`     |

Every classified instruction includes a `classificationReason` explaining why it received that label.

---

## Security and Privacy

- **100% local execution**: No external API calls, no LLM keys, no telemetry, and no network transmission of source code or instruction files.
- **No arbitrary script execution**: RuleCheck never runs npm scripts or code from the audited repository.
- **Read-only auditing**: `rulecheck audit` never edits repository files.
- **Symlink safety**: Discovery ignores symlinks resolving outside the repository root.

See [`SECURITY.md`](./SECURITY.md) for details and vulnerability reporting.

---

## Roadmap

- Optional opt-in semantic evaluator plugin interface for `ai-assisted` rules
- Additional deterministic checks (e.g., banned global APIs, circular import boundaries, tsconfig strictness checks)
- SARIF output format for GitHub Code Scanning
- Richer monorepo package-level instruction scoping

---

## Contributing

Contributions are welcome! Please read [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) before submitting a pull request.

---

## License

MIT License — see [`LICENSE`](./LICENSE).
