# Changelog

All notable changes to RuleCheck are documented in this file.

## [0.1.0] - 2026-12-15

### Added

- **Instruction file discovery**: Recursive discovery for `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/**/*.mdc`, `.github/copilot-instructions.md`, and custom `instructionPaths` with `.gitignore` support and symlink-escape protection.
- **Parsing & normalization**: Markdown parsing (`unified` + `remark-parse`), `.mdc` YAML frontmatter extraction (`yaml`), line-accurate source locations, scope extraction, and category inference across 10 instruction categories.
- **Transparent classification**: Deterministic classification into `enforceable`, `ai-assisted`, `ambiguous`, and `unsupported` with explicit explanations.
- **Audit intelligence**: Exact and near-duplicate detection, scope-aware conflict detection (`confirmed` vs `possible`), and vague instruction detection with intent-preserving suggestions.
- **Extensible deterministic rule engine (`@rulecheck/rules`)**:
  - `no-prohibited-dependencies`
  - `no-prohibited-imports`
  - `no-console-log`
  - `require-api-tests`
  - `require-typescript`
  - `naming-location-conventions`
- **CLI (`rulecheck-cli`)**: `rulecheck audit` (`--format terminal|json|markdown`, `--output`, `--changed`, `--config`, `--cwd`, `--no-color`) and `rulecheck init`, with exit codes `0`, `1`, `2`.
- **GitHub Action (`@rulecheck/github-action`)**: Bundled Node 20 action with GitHub Actions job summary generation, configurable `fail-on` thresholds, and read-only workflow template.
