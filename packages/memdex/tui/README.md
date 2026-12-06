# memdex tui

OpenTUI NotebookLM operation surface embedded in the `memdex` package.

## Run

```bash
memdex tui --repo /path/to/repo
memdex tui --notebook <notebook_id>
memdex tui --demo
```

From the monorepo:

```bash
bun run memdex -- tui --repo /path/to/repo
bun run memdex -- tui --demo
```

The TUI never registers a `notebooklm` bin. The original NotebookLM CLI remains
the request and auth boundary.

## Auth Boundary

`notebooklm-tui` does not collect Google credentials, cookies, OAuth tokens, or passwords. Real NotebookLM requests are delegated to the local `notebooklm` CLI. Use:

```bash
notebooklm auth check --test
```

Authenticated smoke is conditional:

```bash
notebooklm auth check --test && memdex tui --notebook <id> --smoke
```

## Evidence Surface

- Adapter argv tests cover notebook/source/chat/config/history/note/share/artifact/generate/download/research commands.
- State tests cover pane focus, source selection, modal state, job lifecycle, chat history, notes, artifact state, errors, and diagnostics.
- Demo uses an embedded fixture; it never calls the real NotebookLM service.

Not claimed: full NotebookLM web parity, Google auth handling inside TUI, artifact player/viewer parity, or authenticated service success without a separate smoke record.
