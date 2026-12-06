import { describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadNotebookInputCached,
  loadNotebookListCached,
  readCachedNotebookInput,
  readCachedNotebookList,
} from "./cached-live";
import { NotebookLmCliAdapter, type CommandResult, type NotebookLmCommand } from "./notebooklm";
import { TuiPersistence } from "./persistence";

function tempHome(): string {
  return join(tmpdir(), `memdex-tui-cache-${crypto.randomUUID()}`);
}

describe("cached live NotebookLM loading", () => {
  test("uses the selected notebook before loading detail and writes the combined notebook cache", async () => {
    const home = tempHome();
    try {
      const store = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:00Z") });
      const adapter = new FakeAdapter({
        metadata: { id: "nb-real", title: "memdex:project" },
        sources: { sources: [{ id: "src-1", title: "README.md", type: "markdown", status: "ready" }] },
        artifacts: { artifacts: [] },
        history: { qa_pairs: [{ question: "q", answer: "a" }] },
      });

      const input = await loadNotebookInputCached(adapter, "nb-real", "work", {
        persistence: store,
        repo: "/work/project",
        ttlSeconds: 120,
      });

      expect(adapter.commandPreviews[0]).toBe("notebooklm use nb-real");
      expect(input.notebook).toEqual({ id: "nb-real", title: "memdex:project", profile: "work" });
      expect(input.diagnostics).toMatchObject({ cacheStatus: "fresh", profile: "work" });
      expect(readCachedNotebookInput(store, "nb-real", "work", { repo: "/work/project" })?.data.notebook.title).toBe("memdex:project");
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("serves stale notebook cache for immediate rendering while refresh is pending", async () => {
    const home = tempHome();
    try {
      const writer = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:00Z") });
      await loadNotebookInputCached(new FakeAdapter({
        metadata: { id: "nb-stale", title: "Old title" },
        sources: { sources: [] },
        artifacts: { artifacts: [] },
      }), "nb-stale", undefined, { persistence: writer, repo: "/work/project", ttlSeconds: 30 });

      const reader = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:31Z") });
      const cached = readCachedNotebookInput(reader, "nb-stale", undefined, { repo: "/work/project" });

      expect(cached).toMatchObject({ status: "stale" });
      expect(cached?.data.notebook.title).toBe("Old title");
      expect(cached?.data.diagnostics).toMatchObject({ cacheStatus: "stale", cacheAgeSeconds: 31 });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("caches notebook picker lists by profile and repo scope", async () => {
    const home = tempHome();
    try {
      const store = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:00Z") });
      const adapter = new FakeAdapter({
        list: { notebooks: [{ id: "nb-1", title: "memdex:one", source_count: 2 }] },
      });

      const notebooks = await loadNotebookListCached(adapter, {
        persistence: store,
        profile: "work",
        repo: "/work/project",
        ttlSeconds: 120,
      });

      expect(notebooks).toEqual([{ id: "nb-1", title: "memdex:one", sourceCount: 2 }]);
      expect(readCachedNotebookList(store, "work", { repo: "/work/project" })?.data).toEqual(notebooks);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

type FakeAdapterInput = {
  list?: unknown;
  metadata?: unknown;
  sources?: unknown;
  artifacts?: unknown;
  history?: unknown;
};

class FakeAdapter extends NotebookLmCliAdapter {
  readonly commandPreviews: string[] = [];

  constructor(private readonly input: FakeAdapterInput) {
    super();
  }

  override async run(command: NotebookLmCommand): Promise<CommandResult> {
    this.commandPreviews.push(command.commandPreview);
    const key = command.argv.slice(0, 2).join(" ");
    if (key === "use nb-real" || key === "use nb-stale") {
      return result(command, {}, 0);
    }
    if (key === "list --json") {
      return result(command, this.input.list);
    }
    if (key === "metadata -n") {
      return result(command, this.input.metadata);
    }
    if (key === "source list") {
      return result(command, this.input.sources);
    }
    if (key === "artifact list") {
      return result(command, this.input.artifacts);
    }
    if (key === "history -n") {
      return result(command, this.input.history);
    }
    return result(command, {});
  }
}

function result(command: NotebookLmCommand, value: unknown, exitCode = 0, stderr = ""): CommandResult {
  return {
    command,
    exitCode,
    stdout: JSON.stringify(value ?? {}),
    stderr,
  };
}
