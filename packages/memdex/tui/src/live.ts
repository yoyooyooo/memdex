import {
  ARTIFACT_KINDS,
  NotebookLmCliAdapter,
  type ArtifactKind,
  type CommandResult,
} from "./notebooklm";
import type { NotebookListItem } from "./notebook-picker";
import type {
  Artifact,
  ArtifactStatus,
  ChatAnswer,
  Citation,
  NotebookTuiInput,
  Source,
  SourceKind,
  SourceStatus,
} from "./state";

type RawNotebookMetadata = {
  id?: unknown;
  title?: unknown;
  notebook_id?: unknown;
  notebook_title?: unknown;
  sources?: unknown;
};

type RawNotebookList = {
  notebooks?: unknown;
};

type RawNotebookListItem = {
  id?: unknown;
  notebook_id?: unknown;
  title?: unknown;
  name?: unknown;
  created_at?: unknown;
  createdAt?: unknown;
  updated_at?: unknown;
  updatedAt?: unknown;
  last_uploaded_at?: unknown;
  lastUploadedAt?: unknown;
  source_count?: unknown;
  sourceCount?: unknown;
  sources_count?: unknown;
  is_owner?: unknown;
  isOwner?: unknown;
};

type RawSourceList = {
  notebook_id?: unknown;
  notebook_title?: unknown;
  sources?: unknown;
};

type RawSource = {
  id?: unknown;
  index?: unknown;
  title?: unknown;
  type?: unknown;
  kind?: unknown;
  status?: unknown;
  url?: unknown;
};

type RawArtifactList = {
  artifacts?: unknown;
};

type RawHistory = {
  qa_pairs?: unknown;
  history?: unknown;
  messages?: unknown;
  count?: unknown;
};

type RawArtifact = {
  id?: unknown;
  artifact_id?: unknown;
  title?: unknown;
  name?: unknown;
  kind?: unknown;
  type?: unknown;
  artifact_type?: unknown;
  status?: unknown;
  download_path?: unknown;
  path?: unknown;
};

type RawHistoryItem = {
  id?: unknown;
  turn?: unknown;
  question?: unknown;
  query?: unknown;
  prompt?: unknown;
  answer?: unknown;
  markdown?: unknown;
  response?: unknown;
  citations?: unknown;
  sources?: unknown;
  source_ids?: unknown;
  sourceIds?: unknown;
  saved_note_id?: unknown;
  savedNoteId?: unknown;
};

export async function useNotebookInput(
  adapter: NotebookLmCliAdapter,
  notebookId: string,
  profile?: string,
): Promise<NotebookTuiInput> {
  await useNotebook(adapter, notebookId);
  return loadNotebookInput(adapter, notebookId, profile);
}

export async function loadNotebookInput(
  adapter: NotebookLmCliAdapter,
  notebookId: string,
  profile?: string,
): Promise<NotebookTuiInput> {
  const [metadataResult, sourcesResult, artifactsResult, historyResult] = await Promise.all([
    adapter.run(adapter.metadata(notebookId)),
    adapter.run(adapter.listSources(notebookId)),
    adapter.run(adapter.listArtifacts(notebookId)),
    adapter.run(adapter.history(notebookId)),
  ]);
  const metadata = parseRequiredJson<RawNotebookMetadata>(metadataResult, "metadata");
  const sourceList = parseOptionalJson<RawSourceList>(sourcesResult);
  const artifactList = parseOptionalJson<RawArtifactList>(artifactsResult);
  const history = parseOptionalJson<RawHistory>(historyResult);
  const sourceRows = arrayFrom(sourceList.value?.sources) || arrayFrom(metadata.sources) || [];
  const artifactRows = arrayFrom(artifactList.value?.artifacts) || [];
  const historyRows = arrayFrom(history.value?.qa_pairs)
    || arrayFrom(history.value?.history)
    || arrayFrom(history.value?.messages)
    || [];
  const errors = [sourceList.error, artifactList.error, history.error].filter(Boolean);

  return {
    notebook: {
      id: stringValue(metadata.id ?? metadata.notebook_id) ?? notebookId,
      title: stringValue(metadata.title ?? metadata.notebook_title ?? sourceList.value?.notebook_title)
        ?? notebookId,
      profile,
    },
    sources: sourceRows.map(mapSource),
    chat: {
      history: historyRows.map(mapHistoryItem),
    },
    artifacts: artifactRows.map(mapArtifact),
    diagnostics: {
      authStatus: "ok",
      profile,
      repairCommand: "notebooklm auth check --test",
      lastError: errors.length ? errors.join(" | ") : undefined,
    },
  };
}

export async function loadNotebookList(adapter: NotebookLmCliAdapter): Promise<NotebookListItem[]> {
  const result = await adapter.run(adapter.listNotebooks());
  const raw = parseRequiredJson<RawNotebookList>(result, "notebook list");
  return (arrayFrom(raw.notebooks) ?? []).map(mapNotebookListItem);
}

export async function switchNotebookInput(
  adapter: NotebookLmCliAdapter,
  notebookId: string,
  profile?: string,
): Promise<NotebookTuiInput> {
  return useNotebookInput(adapter, notebookId, profile);
}

async function useNotebook(adapter: NotebookLmCliAdapter, notebookId: string): Promise<void> {
  const useResult = await adapter.run(adapter.useNotebook(notebookId));
  if (useResult.exitCode !== 0) {
    throw new Error(useResult.stderr || `Command failed: ${useResult.command.commandPreview}`);
  }
}

function parseRequiredJson<T>(result: CommandResult, label: string): T {
  if (result.exitCode !== 0) {
    throw new Error(`${label} failed: ${result.stderr || result.command.commandPreview}`);
  }
  try {
    return JSON.parse(result.stdout) as T;
  } catch (error) {
    throw new Error(`${label} JSON parse failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function parseOptionalJson<T>(result: CommandResult): { value?: T; error?: string } {
  if (result.exitCode !== 0) {
    return {
      error: result.stderr || `${result.command.commandPreview} failed`,
    };
  }
  try {
    return { value: JSON.parse(result.stdout) as T };
  } catch (error) {
    return {
      error: `JSON parse failed for ${result.command.commandPreview}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
}

function mapSource(value: unknown, index: number): Source {
  const raw = objectFrom(value) as RawSource;
  const id = stringValue(raw.id) ?? `source-${index + 1}`;
  const title = stringValue(raw.title) ?? id;
  const kind = sourceKind(raw.kind ?? raw.type);
  const status = sourceStatus(raw.status);

  return {
    id,
    title,
    kind,
    status,
    selected: status === "ready",
    detail: stringValue(raw.url) ?? undefined,
  };
}

function mapNotebookListItem(value: unknown): NotebookListItem {
  const raw = objectFrom(value) as RawNotebookListItem;
  const id = stringValue(raw.id ?? raw.notebook_id) ?? "unknown-notebook";
  return {
    id,
    title: stringValue(raw.title ?? raw.name) ?? id,
    createdAt: stringValue(raw.created_at ?? raw.createdAt),
    updatedAt: stringValue(raw.updated_at ?? raw.updatedAt),
    lastUploadedAt: stringValue(raw.last_uploaded_at ?? raw.lastUploadedAt),
    sourceCount: numberValue(raw.source_count ?? raw.sourceCount ?? raw.sources_count),
    isOwner: booleanValue(raw.is_owner ?? raw.isOwner),
  };
}

function mapArtifact(value: unknown, index: number): Artifact {
  const raw = objectFrom(value) as RawArtifact;
  const id = stringValue(raw.id ?? raw.artifact_id) ?? `artifact-${index + 1}`;
  const kind = artifactKind(raw.kind ?? raw.type ?? raw.artifact_type);

  return {
    id,
    kind,
    title: stringValue(raw.title ?? raw.name) ?? id,
    status: artifactStatus(raw.status),
    downloadPath: stringValue(raw.download_path ?? raw.path),
  };
}

function mapHistoryItem(value: unknown, index: number): ChatAnswer {
  const raw = objectFrom(value) as RawHistoryItem;
  const id = stringValue(raw.id ?? raw.turn) ?? `answer-${index + 1}`;
  return {
    id: `answer-${String(index + 1).padStart(3, "0")}-${id}`,
    question: stringValue(raw.question ?? raw.query ?? raw.prompt) ?? "",
    markdown: stringValue(raw.answer ?? raw.markdown ?? raw.response) ?? "",
    sourceIds: stringArray(raw.sourceIds ?? raw.source_ids),
    citations: citationArray(raw.citations ?? raw.sources),
    savedNoteId: stringValue(raw.savedNoteId ?? raw.saved_note_id),
  };
}

function citationArray(value: unknown): Citation[] {
  return (arrayFrom(value) ?? []).map((item, index) => {
    const raw = objectFrom(item);
    const sourceId = stringValue(raw.sourceId ?? raw.source_id ?? raw.id) ?? `source-${index + 1}`;
    return {
      label: stringValue(raw.label ?? raw.index) ?? String(index + 1),
      sourceId,
      title: stringValue(raw.title ?? raw.sourceTitle ?? raw.source_title ?? raw.name) ?? sourceId,
    };
  });
}

function sourceKind(value: unknown): SourceKind {
  const normalized = stringValue(value)?.toLowerCase();
  if (normalized === "file" || normalized === "pdf" || normalized === "markdown") {
    return "file";
  }
  if (normalized === "url" || normalized === "website" || normalized === "web") {
    return "url";
  }
  if (normalized === "youtube") {
    return "youtube";
  }
  if (normalized === "drive" || normalized === "google-drive") {
    return "drive";
  }
  if (normalized === "research") {
    return "research";
  }
  return "text";
}

function sourceStatus(value: unknown): SourceStatus {
  const normalized = stringValue(value)?.toLowerCase();
  if (normalized === "indexing" || normalized === "processing" || normalized === "queued") {
    return "indexing";
  }
  if (normalized === "failed" || normalized === "error") {
    return "failed";
  }
  return "ready";
}

function artifactKind(value: unknown): ArtifactKind {
  const normalized = stringValue(value)?.toLowerCase().replace(/_/g, "-");
  if (normalized && ARTIFACT_KINDS.includes(normalized as ArtifactKind)) {
    return normalized as ArtifactKind;
  }
  return "report";
}

function artifactStatus(value: unknown): ArtifactStatus {
  const normalized = stringValue(value)?.toLowerCase();
  if (normalized === "queued" || normalized === "pending") {
    return "queued";
  }
  if (normalized === "running" || normalized === "processing" || normalized === "generating") {
    return "running";
  }
  if (normalized === "failed" || normalized === "error") {
    return "failed";
  }
  return "ready";
}

function arrayFrom(value: unknown): unknown[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

function objectFrom(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function stringArray(value: unknown): string[] {
  return (arrayFrom(value) ?? []).flatMap((item) => {
    const text = stringValue(item);
    return text ? [text] : [];
  });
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

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function booleanValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}
