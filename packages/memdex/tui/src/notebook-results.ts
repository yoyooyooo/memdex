import type { CommandResult } from "./notebooklm";
import type { Citation } from "./state";

export function parseAskResult(result: CommandResult): {
  markdown: string;
  citations: Citation[];
  savedNoteId?: string;
} {
  if (result.exitCode !== 0) {
    throw new Error(cleanCommandError(result.stderr) || `Command failed: ${result.command.commandPreview}`);
  }
  const stdout = result.stdout.trim();
  if (!stdout) {
    throw new Error(`Empty answer from ${result.command.commandPreview}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return { markdown: stdout, citations: [] };
  }
  const direct = stringValue(raw);
  if (direct) {
    return { markdown: direct, citations: [] };
  }

  const root = objectFrom(raw);
  const answerObject = objectFrom(root.answer);
  const markdown = stringValue(root.markdown)
    ?? stringValue(root.answer)
    ?? stringValue(answerObject?.markdown)
    ?? stringValue(root.text)
    ?? stringValue(answerObject?.text)
    ?? stringValue(root.content)
    ?? stringValue(answerObject?.content)
    ?? stringValue(root.response)
    ?? stringValue(root.output)
    ?? JSON.stringify(raw, null, 2);
  const citationRows = arrayFrom(root.citations)
    ?? arrayFrom(answerObject?.citations)
    ?? arrayFrom(root.sources)
    ?? [];
  return {
    markdown,
    citations: citationRows.map(mapCitation),
    savedNoteId: stringValue(root.noteId ?? root.note_id ?? root.savedNoteId ?? root.saved_note_id),
  };
}

export function parseGenerateArtifactResult(result: CommandResult): { id: string; title: string } {
  if (result.exitCode !== 0) {
    throw new Error(cleanCommandError(result.stderr) || `Command failed: ${result.command.commandPreview}`);
  }
  const stdout = result.stdout.trim();
  if (!stdout) {
    throw new Error(`Empty artifact response from ${result.command.commandPreview}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    throw new Error(`Invalid artifact JSON from ${result.command.commandPreview}`);
  }
  const root = objectFrom(raw);
  const artifact = objectFrom(root.artifact);
  const id = stringValue(artifact.id)
    ?? stringValue(root.artifact_id)
    ?? stringValue(root.artifactId)
    ?? stringValue(root.task_id)
    ?? stringValue(root.taskId)
    ?? stringValue(root.id);
  if (!id) {
    throw new Error(`Missing artifact id from ${result.command.commandPreview}`);
  }
  const title = stringValue(artifact.title) ?? stringValue(root.title) ?? id;
  return { id, title };
}

export function cleanCommandError(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return "";
  }
  const timeout = [...lines].reverse().find((line) => /timed out|timeout/i.test(line));
  if (timeout) {
    return cleanLogPrefix(timeout);
  }
  const nonWarning = [...lines].reverse().find((line) => !line.includes(" WARNING "));
  return cleanLogPrefix(nonWarning ?? lines.at(-1) ?? "");
}

function cleanLogPrefix(line: string): string {
  return line
    .replace(/^\d{2}:\d{2}:\d{2}\s+(?:TRACE|DEBUG|INFO|WARNING|ERROR)\s+/, "")
    .replace(/^(?:\[[^\]]+\]\s*)+/, "")
    .trim();
}

function mapCitation(value: unknown, index: number): Citation {
  const raw = objectFrom(value);
  const sourceId = stringValue(raw.sourceId ?? raw.source_id ?? raw.id) ?? `source-${index + 1}`;
  return {
    label: stringValue(raw.label ?? raw.index) ?? String(index + 1),
    sourceId,
    title: stringValue(raw.title ?? raw.sourceTitle ?? raw.source_title ?? raw.name) ?? sourceId,
  };
}

function objectFrom(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function arrayFrom(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function stringValue(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}
