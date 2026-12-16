# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in RuleCheck, please report it responsibly rather than opening a public issue:

- Contact the maintainers privately via GitHub Security Advisories ("Report a vulnerability" in the repository's **Security** tab).
- Include steps to reproduce, affected versions, and potential impact.
- We will acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Security Principles

RuleCheck is designed for safe execution on untrusted or third-party repositories (including pull requests in CI):

1. **No arbitrary code execution**: RuleCheck never executes scripts, `package.json` lifecycle hooks, or code from the repository being audited. Source code is parsed statically using the TypeScript Compiler API.
2. **Local-first & zero external transmission**: RuleCheck never sends repository source code, instruction files, or metadata to external AI services, analytics endpoints, or remote servers.
3. **Read-only by default**: RuleCheck does not modify repository files during `audit` (only `init` or explicit `--output` writes the requested file).
4. **Symlink boundary protection**: File discovery uses `followSymbolicLinks: false` and verifies resolved real paths remain inside the repository root.
5. **Least-privilege GitHub Action**: The example workflow uses `permissions: contents: read`, avoids `pull_request_target`, pins third-party actions to immutable commit SHAs, and never logs tokens or secrets.

## Data Handling

All parsing, classification, and rule checks run locally in-memory on Node.js. No user accounts, API keys, databases, or telemetry are used.
