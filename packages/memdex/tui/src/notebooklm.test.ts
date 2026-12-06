import { describe, expect, test } from "bun:test";
import {
  ARTIFACT_KINDS,
  NotebookLmCliAdapter,
  type NotebookLmCommand,
} from "./notebooklm";

const NOTEBOOK_ID = "nb-123";
const notebookArgs = () => ["-n", NOTEBOOK_ID];

describe("NotebookLmCliAdapter", () => {
  test("keeps notebooklm bin unshadowed and forwards profile before command", () => {
    const adapter = new NotebookLmCliAdapter({ profile: "work" });

    expect(adapter.listNotebooks()).toMatchObject({
      bin: "notebooklm",
      argv: ["-p", "work", "list", "--json"],
    });
    expect(adapter.listSources(NOTEBOOK_ID).commandPreview).toBe(
      "notebooklm -p work source list -n nb-123 --json",
    );
  });

  test("builds notebook and source commands with explicit notebook scope", () => {
    const adapter = new NotebookLmCliAdapter();
    const commands = [
      adapter.metadata(NOTEBOOK_ID),
      adapter.listSources(NOTEBOOK_ID),
      adapter.addSource({ notebookId: NOTEBOOK_ID, kind: "file", content: "./paper.pdf" }),
      adapter.addSource({ notebookId: NOTEBOOK_ID, kind: "url", content: "https://example.test" }),
      adapter.addSource({ notebookId: NOTEBOOK_ID, kind: "youtube", content: "https://youtu.be/demo" }),
      adapter.addSource({ notebookId: NOTEBOOK_ID, kind: "text", content: "copied text" }),
      adapter.addDriveSource({ notebookId: NOTEBOOK_ID, url: "https://drive.google.com/file/demo" }),
      adapter.addResearchSource({
        notebookId: NOTEBOOK_ID,
        query: "terminal UX",
        origin: "web",
        mode: "deep",
        importMode: "import-all",
        wait: false,
      }),
      adapter.waitSource(NOTEBOOK_ID, "src-1"),
      adapter.sourceGuide(NOTEBOOK_ID, "src-1"),
      adapter.sourceFulltext(NOTEBOOK_ID, "src-1"),
      adapter.deleteSource(NOTEBOOK_ID, "src-1"),
    ];

    expectEveryNotebookCommandHasScope(commands);
    expect(commands[2].argv).toEqual([
      "source",
      "add",
      "./paper.pdf",
      "--type",
      "file",
      "-n",
      NOTEBOOK_ID,
      "--json",
    ]);
    expect(commands[7].argv).toContain("--no-wait");
    expect(commands[7].argv).toContain("--import-all");
    expect(adapter.useNotebook(NOTEBOOK_ID).argv).toEqual(["use", NOTEBOOK_ID]);
    expect(adapter.useNotebook(NOTEBOOK_ID).expectsJson).toBe(false);
  });

  test("builds chat, config, history, and note commands", () => {
    const adapter = new NotebookLmCliAdapter();
    const ask = adapter.ask({
      notebookId: NOTEBOOK_ID,
      question: "Explain claim limit",
      sourceIds: ["src-1", "src-2"],
      saveAsNote: true,
      noteTitle: "Claim limit",
      timeoutSeconds: 120,
    });
    const commands = [
      ask,
      adapter.configureChat({
        notebookId: NOTEBOOK_ID,
        mode: "custom",
        responseLength: "longer",
        persona: "strict reviewer",
      }),
      adapter.history(NOTEBOOK_ID),
      adapter.clearHistory(NOTEBOOK_ID),
      adapter.listNotes(NOTEBOOK_ID),
      adapter.getNote(NOTEBOOK_ID, "note-1"),
      adapter.createNote({ notebookId: NOTEBOOK_ID, title: "New", content: "Body" }),
      adapter.saveNote(NOTEBOOK_ID, "note-1", "Updated"),
      adapter.renameNote(NOTEBOOK_ID, "note-1", "Renamed"),
      adapter.deleteNote(NOTEBOOK_ID, "note-1"),
    ];

    expectEveryNotebookCommandHasScope(commands);
    expect(ask.argv).toEqual([
      "ask",
      "Explain claim limit",
      "-n",
      NOTEBOOK_ID,
      "-s",
      "src-1",
      "-s",
      "src-2",
      "--save-as-note",
      "--note-title",
      "Claim limit",
      "--timeout",
      "120",
      "--json",
    ]);
    expect(commands[1].argv).toContain("--persona");
    expect(commands[3].argv).toContain("--confirm");
    expect(commands[9].argv).toContain("--confirm");
  });

  test("returns aborted command result without spawning when signal is already aborted", async () => {
    const adapter = new NotebookLmCliAdapter();
    const controller = new AbortController();
    controller.abort();
    const command: NotebookLmCommand = {
      bin: "bun",
      argv: ["--version"],
      commandPreview: "bun --version",
      expectsJson: false,
    };

    await expect(adapter.run(command, { signal: controller.signal })).resolves.toMatchObject({
      exitCode: 130,
      stdout: "",
      stderr: "Command aborted",
    });
  });

  test("builds Studio artifact trigger, status, wait, download, and export commands", () => {
    const adapter = new NotebookLmCliAdapter();
    const generated = ARTIFACT_KINDS.map((kind) =>
      adapter.generateArtifact({
        notebookId: NOTEBOOK_ID,
        kind,
        prompt: kind === "mind-map" ? undefined : `Generate ${kind}`,
        sourceIds: ["src-1"],
        sourceScope: "selected",
        language: "en",
      })
    );
    const commands = [
      adapter.listArtifacts(NOTEBOOK_ID),
      adapter.artifactStatus(NOTEBOOK_ID, "art-1"),
      ...generated,
      adapter.generateArtifact({
        notebookId: NOTEBOOK_ID,
        kind: "report",
        prompt: "All sources report",
        sourceScope: "all",
      }),
      adapter.waitArtifact({ notebookId: NOTEBOOK_ID, artifactId: "art-1", kind: "report" }),
      adapter.downloadArtifact({
        notebookId: NOTEBOOK_ID,
        artifactId: "art-1",
        kind: "report",
        path: "out/report.md",
      }),
      adapter.exportArtifact({
        notebookId: NOTEBOOK_ID,
        artifactId: "art-1",
        kind: "data-table",
        path: "out/table.json",
        format: "json",
      }),
    ];

    expectEveryNotebookCommandHasScope(commands);
    for (const kind of ARTIFACT_KINDS) {
      expect(generated.some((command) => command.argv.includes(kind))).toBe(true);
    }
    expect(generated[0].argv).not.toContain("--scope");
    expect(generated[0].argv).toContain("-s");
    expect(commands.at(-3)?.argv).not.toContain("-s");
    expect(commands.at(-2)?.expectsJson).toBe(false);
    expect(commands.at(-1)?.argv).toContain("--format");
  });

  test("builds Studio artifact preset variants exposed by the web UI", () => {
    const adapter = new NotebookLmCliAdapter();

    expect(adapter.generateArtifact({
      notebookId: NOTEBOOK_ID,
      kind: "report",
      format: "study-guide",
      append: "Focus on beginner exercises",
    }).argv).toEqual(["generate", "report", ...notebookArgs(), "--format", "study-guide", "--append", "Focus on beginner exercises", "--json"]);

    expect(adapter.generateArtifact({
      notebookId: NOTEBOOK_ID,
      kind: "slide-deck",
      prompt: "bold and visual",
      format: "presenter",
      length: "short",
      language: "zh-CN",
    }).argv).toContain("--length");

    expect(adapter.generateArtifact({
      notebookId: NOTEBOOK_ID,
      kind: "quiz",
      quantity: "more",
      difficulty: "hard",
    }).argv).toEqual(["generate", "quiz", ...notebookArgs(), "--quantity", "more", "--difficulty", "hard", "--json"]);

    expect(adapter.generateArtifact({
      notebookId: NOTEBOOK_ID,
      kind: "infographic",
      orientation: "portrait",
      detail: "detailed",
      style: "professional",
    }).argv).toEqual(["generate", "infographic", ...notebookArgs(), "--orientation", "portrait", "--detail", "detailed", "--style", "professional", "--json"]);

    expect(adapter.generateArtifact({
      notebookId: NOTEBOOK_ID,
      kind: "mind-map",
      prompt: "cluster by theme",
    }).argv).toEqual(["generate", "mind-map", ...notebookArgs(), "--instructions", "cluster by theme", "--json"]);
  });

  test("builds research, auth, share, and diagnostics commands without credential args", () => {
    const adapter = new NotebookLmCliAdapter({ profile: "research" });
    const commands = [
      adapter.researchStatus(NOTEBOOK_ID, "research-1"),
      adapter.importResearch(NOTEBOOK_ID, "research-1", "cited-only"),
      adapter.authCheck(),
      adapter.shareStatus(NOTEBOOK_ID),
      adapter.setShare({ notebookId: NOTEBOOK_ID, visibility: "public", viewLevel: "chat-only" }),
      adapter.addShareUser({ notebookId: NOTEBOOK_ID, email: "reader@example.test", role: "viewer" }),
      adapter.updateShareUser({ notebookId: NOTEBOOK_ID, email: "reader@example.test", role: "editor" }),
      adapter.removeShareUser(NOTEBOOK_ID, "reader@example.test"),
    ];

    expectEveryNotebookCommandHasScope(commands.filter((command) => command.argv.includes("-n")));
    expect(commands[2].argv).toEqual(["-p", "research", "auth", "check", "--test"]);
    expect(commands.join(" ")).not.toContain("token");
    expect(commands.join(" ")).not.toContain("cookie");
    expect(commands.join(" ")).not.toContain("password");
    expect(commands.at(-1)?.argv).toContain("--confirm");
  });
});

function expectEveryNotebookCommandHasScope(commands: NotebookLmCommand[]): void {
  for (const command of commands) {
    const notebookFlagIndex = command.argv.indexOf("-n");
    expect(notebookFlagIndex, command.commandPreview).toBeGreaterThan(-1);
    expect(command.argv[notebookFlagIndex + 1], command.commandPreview).toBe(NOTEBOOK_ID);
  }
}
