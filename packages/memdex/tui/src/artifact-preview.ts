import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ArtifactKind, NotebookLmCliAdapter } from "./notebooklm";
import type { Artifact } from "./state";

export function isTextPreviewArtifact(kind: ArtifactKind): boolean {
  return kind === "report"
    || kind === "mind-map"
    || kind === "data-table"
    || kind === "quiz"
    || kind === "flashcards";
}

export async function downloadArtifactPreview(
  adapter: NotebookLmCliAdapter,
  notebookId: string,
  artifact: Artifact,
): Promise<string> {
  if (!isTextPreviewArtifact(artifact.kind)) {
    throw new Error(`${artifact.kind} does not support inline text preview`);
  }
  const directory = mkdtempSync(join(tmpdir(), "memdex-artifact-"));
  const path = join(directory, `artifact.${previewExtension(artifact.kind)}`);
  try {
    const result = await adapter.run(adapter.downloadArtifact({
      notebookId,
      artifactId: artifact.id,
      kind: artifact.kind,
      path,
    }));
    if (result.exitCode !== 0) {
      throw new Error(result.stderr || `Command failed: ${result.command.commandPreview}`);
    }
    return readFileSync(path, "utf8");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function previewExtension(kind: ArtifactKind): string {
  if (kind === "mind-map") return "json";
  if (kind === "data-table") return "csv";
  return "md";
}
