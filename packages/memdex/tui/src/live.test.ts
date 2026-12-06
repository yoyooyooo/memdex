import { describe, expect, test } from "bun:test";
import { loadNotebookInput, loadNotebookList, switchNotebookInput } from "./live";
import {
  NotebookLmCliAdapter,
  type CommandResult,
  type NotebookLmCommand,
} from "./notebooklm";

describe("loadNotebookInput", () => {
  test("loads notebook title, sources, and artifacts from notebooklm JSON", async () => {
    const adapter = new FakeAdapter({
      metadata: {
        id: "nb-real",
        title: "memdex:fermi",
      },
      sources: {
        notebook_id: "nb-real",
        notebook_title: "memdex:fermi",
        sources: [
          {
            id: "src-1",
            title: "A.md",
            type: "markdown",
            status: "ready",
          },
          {
            id: "src-2",
            title: "Research",
            type: "research",
            status: "indexing",
          },
        ],
      },
      artifacts: {
        artifacts: [
          {
            id: "art-1",
            title: "Report",
            type: "report",
            status: "ready",
            download_path: "out/report.md",
          },
        ],
      },
      history: {
        qa_pairs: [
          {
            turn: 1,
            question: "介绍本项目",
            answer: "## 项目介绍\n\nFermi 是一个协作平台。",
            citations: [{ label: "1", source_id: "src-1", title: "A.md" }],
          },
        ],
      },
    });

    const input = await loadNotebookInput(adapter, "nb-real", "work");

    expect(input.notebook).toEqual({
      id: "nb-real",
      title: "memdex:fermi",
      profile: "work",
    });
    expect(input.sources).toEqual([
      {
        id: "src-1",
        title: "A.md",
        kind: "file",
        status: "ready",
        selected: true,
      },
      {
        id: "src-2",
        title: "Research",
        kind: "research",
        status: "indexing",
        selected: false,
      },
    ]);
    expect(input.artifacts).toEqual([
      {
        id: "art-1",
        kind: "report",
        title: "Report",
        status: "ready",
        downloadPath: "out/report.md",
      },
    ]);
    expect(input.chat?.history).toEqual([
      {
        id: "answer-001-1",
        question: "介绍本项目",
        markdown: "## 项目介绍\n\nFermi 是一个协作平台。",
        sourceIds: [],
        citations: [{ label: "1", sourceId: "src-1", title: "A.md" }],
        savedNoteId: undefined,
      },
    ]);
    expect(input.diagnostics).toMatchObject({
      authStatus: "ok",
      profile: "work",
    });
  });

  test("falls back to metadata sources when source list fails", async () => {
    const adapter = new FakeAdapter({
      metadata: {
        id: "nb-real",
        title: "Notebook",
        sources: [{ title: "metadata-source.md", type: "markdown" }],
      },
      sourcesExitCode: 1,
      sourcesStderr: "source list failed",
      artifacts: { artifacts: [] },
    });

    const input = await loadNotebookInput(adapter, "nb-real");

    expect(input.sources).toEqual([
      {
        id: "source-1",
        title: "metadata-source.md",
        kind: "file",
        status: "ready",
        selected: true,
      },
    ]);
    expect(input.artifacts).toEqual([]);
    expect(input.diagnostics?.lastError).toContain("source list failed");
  });

  test("fails early when metadata cannot load", async () => {
    const adapter = new FakeAdapter({
      metadataExitCode: 1,
      metadataStderr: "auth expired",
    });

    await expect(loadNotebookInput(adapter, "nb-real")).rejects.toThrow("metadata failed: auth expired");
  });
});

describe("notebook list and switch", () => {
  test("loads notebook cards from notebooklm list JSON", async () => {
    const adapter = new FakeAdapter({
      list: {
        notebooks: [
          {
            id: "nb-1",
            title: "memdex:faro",
            created_at: "2026-06-03T01:33:24",
            source_count: 4,
            is_owner: true,
          },
        ],
      },
    });

    await expect(loadNotebookList(adapter)).resolves.toEqual([
      {
        id: "nb-1",
        title: "memdex:faro",
        createdAt: "2026-06-03T01:33:24",
        updatedAt: undefined,
        lastUploadedAt: undefined,
        sourceCount: 4,
        isOwner: true,
      },
    ]);
  });

  test("uses notebook before loading refreshed notebook detail", async () => {
    const adapter = new FakeAdapter({
      metadata: { id: "nb-2", title: "Next notebook" },
      sources: { sources: [] },
      artifacts: { artifacts: [] },
    });

    const input = await switchNotebookInput(adapter, "nb-2", "work");

    expect(adapter.commandPreviews[0]).toBe("notebooklm use nb-2");
    expect(input.notebook).toEqual({ id: "nb-2", title: "Next notebook", profile: "work" });
  });
});

type FakeAdapterInput = {
  list?: unknown;
  metadata?: unknown;
  sources?: unknown;
  artifacts?: unknown;
  history?: unknown;
  metadataExitCode?: number;
  sourcesExitCode?: number;
  artifactsExitCode?: number;
  historyExitCode?: number;
  metadataStderr?: string;
  sourcesStderr?: string;
  artifactsStderr?: string;
  historyStderr?: string;
};

class FakeAdapter extends NotebookLmCliAdapter {
  readonly commandPreviews: string[] = [];

  constructor(private readonly input: FakeAdapterInput) {
    super();
  }

  override async run(command: NotebookLmCommand): Promise<CommandResult> {
    this.commandPreviews.push(command.commandPreview);
    const key = command.argv.slice(0, 2).join(" ");
    if (key === "list --json") {
      return result(command, this.input.list);
    }
    if (key === "use nb-2") {
      return result(command, {}, 0);
    }
    if (key === "metadata -n") {
      return result(command, this.input.metadata, this.input.metadataExitCode, this.input.metadataStderr);
    }
    if (key === "source list") {
      return result(command, this.input.sources, this.input.sourcesExitCode, this.input.sourcesStderr);
    }
    if (key === "artifact list") {
      return result(command, this.input.artifacts, this.input.artifactsExitCode, this.input.artifactsStderr);
    }
    if (key === "history -n") {
      return result(command, this.input.history, this.input.historyExitCode, this.input.historyStderr);
    }
    return result(command, {});
  }
}

function result(
  command: NotebookLmCommand,
  value: unknown,
  exitCode = 0,
  stderr = "",
): CommandResult {
  return {
    command,
    exitCode,
    stdout: JSON.stringify(value ?? {}),
    stderr,
  };
}
