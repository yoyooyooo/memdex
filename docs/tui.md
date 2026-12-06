# Memdex TUI

`memdex tui` opens a human-operated terminal surface for the NotebookLM notebook
bound to a Memdex repo.

It is a user-facing companion to `ask` and `locate`: useful for browsing sources,
reading prior chat history, asking follow-up questions, and inspecting generated
NotebookLM artifacts. It does not replace the agent-first retrieval path.

## Run

From an initialized repo:

```bash
memdex tui --repo /path/to/repo
```

`memdex tui` requires `bun` on `PATH` because OpenTUI runs through Bun.

Override the configured notebook:

```bash
memdex tui --notebook <notebook_id>
```

Preview without NotebookLM auth:

```bash
memdex tui --demo
```

Authenticated smoke:

```bash
memdex tui --repo /path/to/repo --smoke
```

## Notebook Resolution

By default, `memdex tui --repo <repo>` reads:

```text
<repo>/.memdex/config.json -> notebooklm.notebook_id
```

If the repo is not initialized, run:

```bash
memdex init --repo /path/to/repo --create-notebook
```

If the config has no notebook id, either rerun init with a notebook binding or
pass `--notebook <id>` explicitly.

## What It Shows

- left pane: NotebookLM sources for the selected notebook;
- center pane: chat history, assistant markdown, user bubbles, multiline input;
- right pane: generated NotebookLM artifacts;
- top notebook title: clickable notebook picker;
- splitters: draggable pane width controls.

Pane focus is click-driven. Hover is only used to let mouse wheel or trackpad
scroll the region under the pointer.

## Boundary

The TUI delegates real operations to the local `notebooklm` CLI. It never
collects Google credentials, cookies, OAuth tokens, or passwords.

NotebookLM output remains discovery material. Exact code claims, file paths,
line numbers, implementation status, and completion evidence must still be
verified through local files, tests, or command output.

## Development

From this repository:

```bash
bun run memdex -- tui --demo
bun test packages/memdex/tui/src
bun run check
```
