# RuleCheck v0.1.0 Public Launch Checklist

## Name & Registry Availability

- [x] Checked npm availability for `rulecheck`: **already taken** (`0.1.2` exists on npmjs.org).
- [x] Checked alternative npm names: `rulecheck-cli`, `@rulecheck/cli`, `rulecheck-ai`, `ai-rulecheck` are all available (HTTP 404 on npm registry).
- [x] Configured CLI package as `rulecheck-cli` with binary aliases `rulecheck` and `rulecheck-cli` (`npx rulecheck-cli audit` works without requiring an npm scope/org).
- [ ] Verify your chosen GitHub organization/username repository availability (e.g., `github.com/<your-handle>/rulecheck`) before creating the remote repository.

## Pre-Publish Verification

- [ ] Run `pnpm install --frozen-lockfile`
- [ ] Run `pnpm build`
- [ ] Run `pnpm typecheck`
- [ ] Run `pnpm lint`
- [ ] Run `pnpm format:check`
- [ ] Run `pnpm test`
- [ ] Test CLI on `examples/sample-repo`: `node packages/cli/dist/bin.js audit --cwd examples/sample-repo`

## Publishing Steps

1. Create the GitHub repository and push the `main` branch (`git push -u origin main`).
2. Confirm CI passes across Linux, macOS, and Windows on Node 20 and Node 22.
3. Log in to npm (`npm login` / `pnpm login`) and publish packages in topological order (or via `pnpm -r publish --access public`):
   - `@rulecheck/core` (create `@rulecheck` org on npmjs.com first, or rename scope to your npm username/org)
   - `@rulecheck/rules`
   - `rulecheck-cli`
4. Verify `npx rulecheck-cli --help` and `npx rulecheck-cli audit` in a clean directory.
5. Tag `v0.1.0` (`git tag v0.1.0 && git push origin v0.1.0`) and create the GitHub Release from `CHANGELOG.md`.
