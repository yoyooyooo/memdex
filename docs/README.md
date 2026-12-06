# Memdex Docs

This directory contains maintenance, release, and design notes for Memdex.

## Map

- [TUI](tui.md): human NotebookLM-backed terminal surface, runtime boundary, and
  development checks.
- [Release Process](release.md): npm release flow, Trusted Publishing, dry-run
  package checks, and changelog policy.
- [Agent-First Proposal](memdex-agent-first-proposal.md): accepted design
  direction for `ask`, `locate`, freshness preflight, and maintenance command
  routing.
- [LOC Guard Exceptions](loc-guard-exceptions.md): recorded exceptions for
  historical large-file or generated-output constraints.

## Authority Rules

Root README files describe the public product contract. This directory carries
supporting maintenance detail.

NotebookLM is discovery only. Exact implementation claims must be verified
against local files, tests, command output, or project authority docs.

When adding docs:

- put user-facing command behavior in the root README and package README;
- put operational details in a focused `docs/*.md` file;
- update this index when adding a new docs file;
- keep generated artifacts out of docs unless explicitly marked as generated.

## Checks

```bash
bun run check
cd packages/memdex && npm pack --dry-run --json
```
