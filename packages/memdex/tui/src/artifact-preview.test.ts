import { describe, expect, test } from "bun:test";
import { downloadArtifactPreview, isTextPreviewArtifact } from "./artifact-preview";
import { NotebookLmCliAdapter, type CommandResult, type NotebookLmCommand } from "./notebooklm";

class PreviewAdapter extends NotebookLmCliAdapter {
  lastCommand: NotebookLmCommand | undefined;

  override async run(command: NotebookLmCommand): Promise<CommandResult> {
    this.lastCommand = command;
    const path = command.argv[2];
    Bun.write(path, "# Report\n\nGenerated content");
    return { command, exitCode: 0, stdout: "", stderr: "" };
  }
}

describe("artifact preview", () => {
  test("downloads previewable artifacts into a temporary text file", async () => {
    const adapter = new PreviewAdapter();

    const preview = await downloadArtifactPreview(adapter, "nb-1", {
      id: "art-1",
      kind: "report",
      title: "Report",
      status: "ready",
    });

    expect(preview).toBe("# Report\n\nGenerated content");
    expect(adapter.lastCommand?.argv).toContain("report");
    expect(adapter.lastCommand?.argv).toContain("-a");
    expect(adapter.lastCommand?.argv).toContain("art-1");
  });

  test("only text-like artifact kinds are previewable inline", () => {
    expect(isTextPreviewArtifact("report")).toBe(true);
    expect(isTextPreviewArtifact("mind-map")).toBe(true);
    expect(isTextPreviewArtifact("data-table")).toBe(true);
    expect(isTextPreviewArtifact("audio")).toBe(false);
    expect(isTextPreviewArtifact("video")).toBe(false);
    expect(isTextPreviewArtifact("slide-deck")).toBe(false);
  });
});
