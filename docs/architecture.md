# RuleCheck Architecture

RuleCheck is structured as a strict, acyclic TypeScript monorepo managed with `pnpm`.

## Package Dependency Graph

```text
@rulecheck/core  (zero dependency on rules, CLI, or GitHub Action)
       ▲
       │
@rulecheck/rules (implements RuleDefinition from @rulecheck/core)
       ▲
       ├────────────────────────┐
       │                        │
rulecheck-cli         @rulecheck/github-action
```

## Core Audit Pipeline (`@rulecheck/core`)

1. **Config Loader (`config/`)**: Loads and validates optional `rulecheck.config.json` against strict schema rules.
2. **Scanner (`scanner/`)**: Finds repo root, discovers `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/**/*.mdc`, `.github/copilot-instructions.md`, and custom paths while enforcing `.gitignore` and symlink boundaries.
3. **Parser (`parser/`)**: Extracts `.mdc` YAML frontmatter via `yaml` and Markdown AST nodes via `unified` + `remark-parse`, preserving exact source lines and heading hierarchy.
4. **Normalizer (`normalizer/`)**: Strips formatting noise into `normalizedText`, infers `category`, `polarity`, `scope`, and domain `keywords` while keeping `originalText` intact.
5. **Classifier (`classifier/`)**: Deterministically assigns `enforceable`, `ai-assisted`, `ambiguous`, or `unsupported` along with `classificationReason`.
6. **Detectors (`detectors/`)**:
   - `detectDuplicates`: Exact canonical matches and conservative keyword-overlap near-duplicates.
   - `detectConflicts`: Scope-aware contradiction detection distinguishing `confirmed` vs `possible` conflicts and ignoring disjoint scopes.
   - `detectVagueInstructions`: Flags underspecified rules and generates intent-preserving rewrite suggestions.
7. **Evaluator (`evaluator/`)**: Executes applicable `RuleDefinition` instances safely and captures `unknown` on unexpected errors.
8. **Aggregator & Reporters (`aggregator/`, `reporter/`)**: Computes `AuditSummary`, deterministic exit codes (`0`, `1`, `2`), and terminal / JSON / Markdown outputs.
