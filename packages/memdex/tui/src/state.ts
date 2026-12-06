import {
  cancelJob,
  createJob,
  createJobQueue,
  enqueueJob,
  failJob,
  finishJob,
  jobStatusCounts,
  latestError,
  startJob,
  type Job,
  type JobInput,
  type JobQueue,
  type JobStatus,
} from "./jobs";
import {
  appendNotebookPickerQuery,
  cloneNotebookPickerState,
  createNotebookPickerState,
  deleteNotebookPickerQueryBackward,
  filteredNotebookItems,
  moveNotebookPickerCursor,
  openNotebookPickerState,
  scrollNotebookPicker,
  selectedNotebookItem,
  setNotebookPickerCursor,
  setNotebookPickerError,
  setNotebookPickerItems,
  type NotebookListItem,
  type NotebookPickerState,
} from "./notebook-picker";
import type {
  ArtifactKind,
  ChatMode,
  ResponseLength,
  ShareViewLevel,
  ShareVisibility,
} from "./notebooklm";
import type { RepoIndexProjection } from "./repo-index";

export type Pane = "sources" | "chat-answer" | "chat-input" | "studio" | "jobs";
export type ModalKind =
  | "add-source"
  | "generate"
  | "chat-config"
  | "note"
  | "share"
  | "research"
  | "notebook-picker"
  | "artifact-detail"
  | "loading-notebook"
  | "confirm-delete";
export type SourceKind = "file" | "url" | "youtube" | "text" | "drive" | "research";
export type SourceStatus = "ready" | "indexing" | "failed";
export type ArtifactStatus = "queued" | "running" | "ready" | "failed";
export type AuthStatus = "unknown" | "ok" | "failed";
export type CacheStatus = "fresh" | "stale" | "refreshing";

export type NotebookInfo = {
  id: string;
  title: string;
  profile?: string;
};

export type Source = {
  id: string;
  title: string;
  kind: SourceKind;
  status: SourceStatus;
  selected?: boolean;
  detail?: string;
  guide?: string;
  fulltext?: string;
};

export type Citation = {
  label: string;
  sourceId: string;
  title: string;
};

export type ChatAnswer = {
  id: string;
  question: string;
  markdown: string;
  sourceIds: string[];
  citations: Citation[];
  savedNoteId?: string;
};

export type ChatMessageRole = "assistant" | "user";
export type ChatMessageStatus = "sending" | "ready" | "error" | "stopped";

export type ChatMessage = {
  id: string;
  role: ChatMessageRole;
  markdown: string;
  sourceIds: string[];
  citations: Citation[];
  status: ChatMessageStatus;
};

export type ChatSubmission = {
  question: string;
  sourceIds: string[];
  pendingMessageId: string;
};

export type ChatConfig = {
  mode: ChatMode;
  responseLength: ResponseLength;
  persona?: string;
};

export type Note = {
  id: string;
  title: string;
  content: string;
};

export type ArtifactPreviewStatus = "idle" | "loading" | "ready" | "failed" | "unsupported";

export type Artifact = {
  id: string;
  kind: ArtifactKind;
  title: string;
  status: ArtifactStatus;
  downloadPath?: string;
  error?: string;
  preview?: string;
  previewStatus?: ArtifactPreviewStatus;
  previewError?: string;
};

export type Diagnostics = {
  authStatus: AuthStatus;
  profile?: string;
  shareStatus?: ShareVisibility;
  shareViewLevel?: ShareViewLevel;
  cacheStatus?: CacheStatus;
  cacheAgeSeconds?: number;
  cacheUpdatedAt?: string;
  repoIndex?: RepoIndexProjection;
  repairCommand: string;
  lastError?: string;
};

export type NotebookTuiInput = {
  notebook: NotebookInfo;
  loading?: boolean;
  sources?: Source[];
  chat?: {
    question?: string;
    answer?: string;
    citations?: Citation[];
    history?: Array<Partial<Pick<ChatAnswer, "id" | "question" | "markdown" | "sourceIds" | "citations" | "savedNoteId">>>;
    config?: Partial<ChatConfig>;
  };
  notes?: Note[];
  artifacts?: Artifact[];
  jobs?: Array<Omit<Job, "createdAt" | "updatedAt"> & Partial<Pick<Job, "createdAt" | "updatedAt">>>;
  diagnostics?: Partial<Diagnostics>;
};

export type NotebookTuiState = {
  notebook: NotebookInfo;
  loading: boolean;
  focus: Pane;
  sourceCursor: number;
  sourceScroll: number;
  artifactCursor: number;
  jobCursor: number;
  sources: Source[];
  selectedSourceIds: Set<string>;
  chat: {
    input: string;
    config: ChatConfig;
    answers: ChatAnswer[];
    history: ChatAnswer[];
    messages: ChatMessage[];
    scroll: number;
  };
  notes: Note[];
  artifacts: Artifact[];
  jobQueue: JobQueue;
  notebookPicker: NotebookPickerState;
  modal?: {
    kind: ModalKind;
    targetId?: string;
    payload?: Record<string, string>;
    requiresConfirmation?: boolean;
  };
  diagnostics: Diagnostics;
};

export type NotebookTuiSnapshot = {
  notebook: NotebookInfo;
  loading: boolean;
  focus: Pane;
  sourceScroll: number;
  sources: Array<Source & { selected: boolean; active: boolean }>;
  selectedSourceIds: string[];
  selectedCount: number;
  chat: {
    input: string;
    config: ChatConfig;
    answers: ChatAnswer[];
    messages: ChatMessage[];
    scroll: number;
    isAsking: boolean;
    historyCount: number;
    latestAnswer?: ChatAnswer;
  };
  notes: Note[];
  artifacts: Array<Artifact & { active: boolean }>;
  jobs: Array<Job & { active: boolean }>;
  jobCounts: Record<JobStatus, number>;
  notebookPicker: NotebookPickerState;
  modal?: NotebookTuiState["modal"];
  diagnostics: Diagnostics;
};

const FOCUS_ORDER: Pane[] = ["sources", "chat-answer", "chat-input", "studio", "jobs"];

export function createNotebookState(input: NotebookTuiInput): NotebookTuiState {
  const sources = input.sources?.map((source) => ({ ...source })) ?? [];
  const selectedSourceIds = new Set(
    sources.filter((source) => source.selected).map((source) => source.id),
  );
  const loadedHistory = (input.chat?.history ?? [])
    .filter((answer) => answer.question || answer.markdown)
    .map((answer, index): ChatAnswer => ({
      id: answer.id ?? `answer-${String(index + 1).padStart(3, "0")}`,
      question: answer.question ?? "",
      markdown: answer.markdown ?? "",
      sourceIds: answer.sourceIds ?? [],
      citations: answer.citations ?? [],
      savedNoteId: answer.savedNoteId,
    }));
  const fixtureAnswer = input.chat?.answer
    ? [{
      id: "answer-001",
      question: input.chat.question ?? "",
      markdown: input.chat.answer,
      sourceIds: [...selectedSourceIds],
      citations: input.chat.citations ?? [],
    }]
    : [];
  const initialAnswers = loadedHistory.length ? loadedHistory : fixtureAnswer;
  const initialMessages = chatMessagesFromAnswers(initialAnswers);

  return {
    notebook: { ...input.notebook },
    loading: input.loading ?? false,
    focus: "sources",
    sourceCursor: 0,
    sourceScroll: 0,
    artifactCursor: 0,
    jobCursor: 0,
    sources,
    selectedSourceIds,
    chat: {
      input: input.chat?.answer ? "" : input.chat?.question ?? "",
      config: {
        mode: input.chat?.config?.mode ?? "default",
        responseLength: input.chat?.config?.responseLength ?? "default",
        persona: input.chat?.config?.persona,
      },
      answers: initialAnswers,
      history: initialAnswers,
      messages: initialMessages,
      scroll: initialMessages.length ? Number.MAX_SAFE_INTEGER : 0,
    },
    notes: input.notes?.map((note) => ({ ...note })) ?? [],
    artifacts: input.artifacts?.map((artifact) => ({ ...artifact })) ?? [],
    jobQueue: createJobQueue(
      input.jobs?.map((job) => ({
        ...job,
        createdAt: job.createdAt ?? new Date(0).toISOString(),
        updatedAt: job.updatedAt ?? new Date(0).toISOString(),
      })) ?? [],
    ),
    notebookPicker: createNotebookPickerState(),
    diagnostics: {
      authStatus: input.diagnostics?.authStatus ?? "unknown",
      profile: input.diagnostics?.profile ?? input.notebook.profile,
      shareStatus: input.diagnostics?.shareStatus,
      shareViewLevel: input.diagnostics?.shareViewLevel,
      repairCommand: input.diagnostics?.repairCommand ?? "notebooklm auth check --test",
      lastError: input.diagnostics?.lastError,
      cacheStatus: input.diagnostics?.cacheStatus,
      cacheAgeSeconds: input.diagnostics?.cacheAgeSeconds,
      cacheUpdatedAt: input.diagnostics?.cacheUpdatedAt,
      repoIndex: input.diagnostics?.repoIndex,
    },
  };
}

export function snapshot(state: NotebookTuiState): NotebookTuiSnapshot {
  clampCursors(state);
  const latestAnswer = state.chat.answers.at(-1);
  return {
    notebook: { ...state.notebook },
    loading: state.loading,
    focus: state.focus,
    sourceScroll: state.sourceScroll,
    sources: state.sources.map((source, index) => ({
      ...source,
      selected: state.selectedSourceIds.has(source.id),
      active: state.focus === "sources" && index === state.sourceCursor,
    })),
    selectedSourceIds: state.sources
      .filter((source) => state.selectedSourceIds.has(source.id))
      .map((source) => source.id),
    selectedCount: state.selectedSourceIds.size,
    chat: {
      input: state.chat.input,
      config: { ...state.chat.config },
      answers: state.chat.answers.map((answer) => ({ ...answer, citations: [...answer.citations] })),
      messages: state.chat.messages.map((message) => ({
        ...message,
        sourceIds: [...message.sourceIds],
        citations: [...message.citations],
      })),
      scroll: state.chat.scroll,
      isAsking: state.chat.messages.some((message) => message.status === "sending"),
      historyCount: state.chat.history.length,
      latestAnswer: latestAnswer ? { ...latestAnswer, citations: [...latestAnswer.citations] } : undefined,
    },
    notes: state.notes.map((note) => ({ ...note })),
    artifacts: state.artifacts.map((artifact, index) => ({
      ...artifact,
      active: state.focus === "studio" && index === state.artifactCursor,
    })),
    jobs: state.jobQueue.jobs.map((job, index) => ({
      ...job,
      active: state.focus === "jobs" && index === state.jobCursor,
    })),
    jobCounts: jobStatusCounts(state.jobQueue),
    notebookPicker: cloneNotebookPickerState(state.notebookPicker),
    modal: state.modal ? { ...state.modal, payload: state.modal.payload ? { ...state.modal.payload } : undefined } : undefined,
    diagnostics: {
      ...state.diagnostics,
      lastError: state.diagnostics.lastError ?? latestError(state.jobQueue),
    },
  };
}

export function notebookInputFromState(state: NotebookTuiState): NotebookTuiInput {
  return {
    notebook: { ...state.notebook },
    loading: false,
    sources: state.sources.map((source) => ({
      ...source,
      selected: state.selectedSourceIds.has(source.id),
    })),
    chat: {
      history: state.chat.history.map((answer) => ({
        ...answer,
        sourceIds: [...answer.sourceIds],
        citations: answer.citations.map((citation) => ({ ...citation })),
      })),
      config: { ...state.chat.config },
    },
    notes: state.notes.map((note) => ({ ...note })),
    artifacts: state.artifacts.map((artifact) => ({ ...artifact })),
    diagnostics: {
      authStatus: state.diagnostics.authStatus,
      profile: state.diagnostics.profile,
      shareStatus: state.diagnostics.shareStatus,
      shareViewLevel: state.diagnostics.shareViewLevel,
      repairCommand: state.diagnostics.repairCommand,
      lastError: state.diagnostics.lastError,
      repoIndex: state.diagnostics.repoIndex ? { ...state.diagnostics.repoIndex } : undefined,
    },
  };
}

export function setRepoIndexDiagnostic(state: NotebookTuiState, repoIndex: RepoIndexProjection): void {
  state.diagnostics.repoIndex = repoIndex;
  if (repoIndex.status === "failed") {
    state.diagnostics.lastError = repoIndex.error || repoIndex.message;
  }
}

export function focusNext(state: NotebookTuiState): void {
  state.focus = FOCUS_ORDER[(FOCUS_ORDER.indexOf(state.focus) + 1) % FOCUS_ORDER.length];
}

export function focusPrevious(state: NotebookTuiState): void {
  state.focus = FOCUS_ORDER[
    (FOCUS_ORDER.indexOf(state.focus) - 1 + FOCUS_ORDER.length) % FOCUS_ORDER.length
  ];
}

export function focusPane(state: NotebookTuiState, pane: Pane): void {
  state.focus = pane;
  clampCursors(state);
}

export function moveCursor(state: NotebookTuiState, delta: number, visibleHeight = 10): void {
  if (state.focus === "sources") {
    state.sourceCursor = wrapIndex(state.sourceCursor + delta, state.sources.length);
    ensureSourceCursorVisible(state, visibleHeight);
  } else if (state.focus === "studio") {
    state.artifactCursor = wrapIndex(state.artifactCursor + delta, state.artifacts.length);
  } else if (state.focus === "jobs") {
    state.jobCursor = wrapIndex(state.jobCursor + delta, state.jobQueue.jobs.length);
  }
}

export function setSourceCursorFromVisibleRow(state: NotebookTuiState, row: number): boolean {
  const index = state.sourceScroll + Math.max(0, Math.floor(row));
  if (index < 0 || index >= state.sources.length) {
    return false;
  }
  state.focus = "sources";
  state.sourceCursor = index;
  return true;
}

export function scrollSources(state: NotebookTuiState, delta: number, visibleHeight: number): void {
  state.sourceScroll = clampIndex(
    state.sourceScroll + delta,
    Math.max(1, state.sources.length - Math.max(1, visibleHeight) + 1),
  );
  if (state.sourceCursor < state.sourceScroll) {
    state.sourceCursor = state.sourceScroll;
  }
  const lastVisible = state.sourceScroll + Math.max(1, visibleHeight) - 1;
  if (state.sourceCursor > lastVisible) {
    state.sourceCursor = Math.min(lastVisible, Math.max(0, state.sources.length - 1));
  }
}

export function replaceNotebookInput(state: NotebookTuiState, input: NotebookTuiInput): void {
  const focus = state.focus;
  const next = createNotebookState({
    ...input,
    loading: false,
  });
  Object.assign(state, next);
  state.focus = focus;
  closeLoadingNotebookModal(state);
  clampCursors(state);
}

export function failNotebookLoad(state: NotebookTuiState, error: string): void {
  state.loading = false;
  state.diagnostics.authStatus = "failed";
  state.diagnostics.lastError = error;
  closeLoadingNotebookModal(state);
}

export function toggleCurrentSource(state: NotebookTuiState): boolean {
  const source = state.sources[state.sourceCursor];
  if (!source) {
    return false;
  }
  if (state.selectedSourceIds.has(source.id)) {
    state.selectedSourceIds.delete(source.id);
  } else {
    state.selectedSourceIds.add(source.id);
  }
  return true;
}

export function toggleAllSources(state: NotebookTuiState): void {
  if (state.selectedSourceIds.size === state.sources.length) {
    state.selectedSourceIds.clear();
    return;
  }
  state.selectedSourceIds = new Set(state.sources.map((source) => source.id));
}

export function openModal(
  state: NotebookTuiState,
  kind: ModalKind,
  options: Omit<NonNullable<NotebookTuiState["modal"]>, "kind"> = {},
): void {
  state.modal = { kind, ...options };
}

export function closeModal(state: NotebookTuiState): boolean {
  if (!state.modal) {
    return false;
  }
  state.modal = undefined;
  return true;
}

export function openNotebookPicker(state: NotebookTuiState): void {
  openNotebookPickerState(state.notebookPicker);
  openModal(state, "notebook-picker");
}

export function loadNotebookPickerItems(state: NotebookTuiState, notebooks: NotebookListItem[]): void {
  setNotebookPickerItems(state.notebookPicker, notebooks);
}

export function failNotebookPicker(state: NotebookTuiState, error: string): void {
  setNotebookPickerError(state.notebookPicker, error);
  state.diagnostics.lastError = error;
}

export function appendNotebookQuery(state: NotebookTuiState, value: string): void {
  appendNotebookPickerQuery(state.notebookPicker, value);
}

export function deleteNotebookQueryBackward(state: NotebookTuiState): boolean {
  return deleteNotebookPickerQueryBackward(state.notebookPicker);
}

export function moveNotebookCursor(state: NotebookTuiState, delta: number, visibleCount: number): void {
  moveNotebookPickerCursor(state.notebookPicker, delta, visibleCount);
}

export function scrollNotebookPickerList(state: NotebookTuiState, delta: number, visibleCount: number): void {
  scrollNotebookPicker(state.notebookPicker, delta, visibleCount);
}

export function setNotebookCursor(state: NotebookTuiState, index: number): boolean {
  return setNotebookPickerCursor(state.notebookPicker, index);
}

export function notebookAtPickerIndex(state: NotebookTuiState, index: number): NotebookListItem | undefined {
  return filteredNotebookItems(state.notebookPicker)[index];
}

export function selectedNotebook(state: NotebookTuiState): NotebookListItem | undefined {
  return selectedNotebookItem(state.notebookPicker);
}

export function markNotebookSwitching(state: NotebookTuiState, notebook: NotebookListItem): void {
  const focus = state.focus;
  const next = createNotebookState({
    notebook: {
      id: notebook.id,
      title: notebook.title,
      profile: state.notebook.profile,
    },
    loading: true,
    diagnostics: {
      authStatus: "unknown",
      profile: state.notebook.profile,
      repairCommand: state.diagnostics.repairCommand,
    },
  });
  Object.assign(state, next);
  state.focus = focus;
  openModal(state, "loading-notebook", {
    payload: {
      title: notebook.title,
      id: notebook.id,
    },
  });
}

function closeLoadingNotebookModal(state: NotebookTuiState): void {
  if (state.modal?.kind === "loading-notebook") {
    closeModal(state);
  }
}

export function setChatInput(state: NotebookTuiState, input: string): void {
  state.chat.input = input;
}

export function appendChatInputText(state: NotebookTuiState, text: string): void {
  state.chat.input += text;
}

export function appendChatInputLine(state: NotebookTuiState): void {
  state.chat.input += "\n";
}

export function deleteChatInputBackward(state: NotebookTuiState): boolean {
  if (!state.chat.input) {
    return false;
  }
  state.chat.input = state.chat.input.slice(0, -1);
  return true;
}

export function submitChatQuestion(state: NotebookTuiState): ChatSubmission | undefined {
  const question = state.chat.input.trim();
  if (!question) {
    state.chat.input = "";
    return undefined;
  }
  const sourceIds = [...state.selectedSourceIds];
  appendChatMessage(state, {
    role: "user",
    markdown: question,
    sourceIds,
    citations: [],
    status: "ready",
  });
  const pendingMessage = appendChatMessage(state, {
    role: "assistant",
    markdown: "",
    sourceIds,
    citations: [],
    status: "sending",
  });
  state.chat.input = "";
  scrollChatToBottom(state);
  return {
    question,
    sourceIds,
    pendingMessageId: pendingMessage.id,
  };
}

export function completeChatAnswer(
  state: NotebookTuiState,
  pendingMessageId: string,
  answer: Omit<ChatAnswer, "id" | "sourceIds"> & { id?: string; sourceIds?: string[] },
): ChatAnswer {
  const value = createChatAnswer(state, answer);
  const pending = state.chat.messages.find((message) => message.id === pendingMessageId);
  if (pending) {
    pending.role = "assistant";
    pending.markdown = value.markdown;
    pending.sourceIds = [...value.sourceIds];
    pending.citations = [...value.citations];
    pending.status = "ready";
  } else {
    appendAssistantMessageForAnswer(state, value);
  }
  state.chat.answers.push(value);
  state.chat.history.push(value);
  scrollChatToBottom(state);
  return value;
}

export function failChatAnswer(
  state: NotebookTuiState,
  pendingMessageId: string,
  error: string,
): boolean {
  const pending = state.chat.messages.find((message) => message.id === pendingMessageId);
  if (!pending) {
    return false;
  }
  pending.role = "assistant";
  pending.markdown = error;
  pending.citations = [];
  pending.status = "error";
  state.diagnostics.lastError = error;
  scrollChatToBottom(state);
  return true;
}

export function stopChatAnswer(
  state: NotebookTuiState,
  pendingMessageId: string,
): boolean {
  const pending = state.chat.messages.find((message) => message.id === pendingMessageId);
  if (!pending || pending.status !== "sending") {
    return false;
  }
  pending.role = "assistant";
  pending.markdown = "stopped";
  pending.citations = [];
  pending.status = "stopped";
  scrollChatToBottom(state);
  return true;
}

export function scrollChat(
  state: NotebookTuiState,
  delta: number,
  visibleHeight: number,
  totalRows: number,
): void {
  const maxScroll = Math.max(0, totalRows - Math.max(1, visibleHeight));
  const current = Math.min(state.chat.scroll, maxScroll);
  state.chat.scroll = clampNumber(current + delta, 0, maxScroll);
}

export function scrollChatToBottom(state: NotebookTuiState): void {
  state.chat.scroll = Number.MAX_SAFE_INTEGER;
}

export function configureChat(state: NotebookTuiState, config: Partial<ChatConfig>): void {
  state.chat.config = {
    ...state.chat.config,
    ...config,
  };
}

export function recordChatAnswer(
  state: NotebookTuiState,
  answer: Omit<ChatAnswer, "id" | "sourceIds"> & { id?: string; sourceIds?: string[] },
): ChatAnswer {
  const value = createChatAnswer(state, answer);
  state.chat.answers.push(value);
  state.chat.history.push(value);
  appendAssistantMessageForAnswer(state, value);
  scrollChatToBottom(state);
  return value;
}

export function clearHistory(state: NotebookTuiState, confirmed: boolean): boolean {
  if (!confirmed) {
    openModal(state, "confirm-delete", {
      targetId: "chat-history",
      requiresConfirmation: true,
    });
    return false;
  }
  state.chat.history = [];
  return true;
}

export function saveLatestAnswerAsNote(state: NotebookTuiState, title: string): Note | undefined {
  const answer = state.chat.answers.at(-1);
  if (!answer) {
    return undefined;
  }
  const note = createNote(state, {
    title,
    content: answer.markdown,
  });
  answer.savedNoteId = note.id;
  return note;
}

export function createNote(state: NotebookTuiState, note: Omit<Note, "id"> & { id?: string }): Note {
  const value: Note = {
    id: note.id ?? `note-${String(state.notes.length + 1).padStart(3, "0")}`,
    title: note.title,
    content: note.content,
  };
  state.notes.push(value);
  return value;
}

export function updateNote(state: NotebookTuiState, noteId: string, content: string): boolean {
  const note = state.notes.find((candidate) => candidate.id === noteId);
  if (!note) {
    return false;
  }
  note.content = content;
  return true;
}

export function renameNote(state: NotebookTuiState, noteId: string, title: string): boolean {
  const note = state.notes.find((candidate) => candidate.id === noteId);
  if (!note) {
    return false;
  }
  note.title = title;
  return true;
}

export function deleteNote(state: NotebookTuiState, noteId: string, confirmed: boolean): boolean {
  if (!confirmed) {
    openModal(state, "confirm-delete", {
      targetId: noteId,
      requiresConfirmation: true,
    });
    return false;
  }
  const previousLength = state.notes.length;
  state.notes = state.notes.filter((note) => note.id !== noteId);
  return state.notes.length !== previousLength;
}

export function upsertArtifact(state: NotebookTuiState, artifact: Artifact): void {
  const index = state.artifacts.findIndex((candidate) => candidate.id === artifact.id);
  if (index === -1) {
    state.artifacts.push({ ...artifact });
  } else {
    state.artifacts[index] = { ...state.artifacts[index], ...artifact };
  }
}

export function replaceArtifact(state: NotebookTuiState, previousId: string, artifact: Artifact): void {
  const index = state.artifacts.findIndex((candidate) => candidate.id === previousId);
  if (index === -1) {
    upsertArtifact(state, artifact);
    return;
  }
  state.artifacts[index] = { ...artifact };
}

export function setArtifactStatus(
  state: NotebookTuiState,
  artifactId: string,
  status: ArtifactStatus,
  error?: string,
): boolean {
  const artifact = state.artifacts.find((candidate) => candidate.id === artifactId);
  if (!artifact) {
    return false;
  }
  artifact.status = status;
  artifact.error = error;
  return true;
}

export function enqueueStateJob(state: NotebookTuiState, input: JobInput): Job {
  const job = createJob(input);
  enqueueJob(state.jobQueue, job);
  return job;
}

export function startStateJob(state: NotebookTuiState, id: string): boolean {
  return startJob(state.jobQueue, id);
}

export function finishStateJob(state: NotebookTuiState, id: string): boolean {
  return finishJob(state.jobQueue, id);
}

export function failStateJob(state: NotebookTuiState, id: string, error: string): boolean {
  const updated = failJob(state.jobQueue, id, error);
  if (updated) {
    state.diagnostics.lastError = error;
  }
  return updated;
}

export function cancelStateJob(state: NotebookTuiState, id: string): boolean {
  return cancelJob(state.jobQueue, id);
}

export function setAuthDiagnostic(
  state: NotebookTuiState,
  authStatus: AuthStatus,
  lastError?: string,
): void {
  state.diagnostics.authStatus = authStatus;
  state.diagnostics.lastError = lastError;
}

export function setShareStatus(
  state: NotebookTuiState,
  shareStatus: ShareVisibility,
  shareViewLevel: ShareViewLevel,
): void {
  state.diagnostics.shareStatus = shareStatus;
  state.diagnostics.shareViewLevel = shareViewLevel;
}

export function selectedSourceCount(state: NotebookTuiState): number {
  return state.selectedSourceIds.size;
}

function clampCursors(state: NotebookTuiState): void {
  state.sourceCursor = clampIndex(state.sourceCursor, state.sources.length);
  state.sourceScroll = clampIndex(state.sourceScroll, state.sources.length);
  state.artifactCursor = clampIndex(state.artifactCursor, state.artifacts.length);
  state.jobCursor = clampIndex(state.jobCursor, state.jobQueue.jobs.length);
}

function ensureSourceCursorVisible(state: NotebookTuiState, visibleHeight: number): void {
  const height = Math.max(1, visibleHeight);
  if (state.sourceCursor < state.sourceScroll) {
    state.sourceScroll = state.sourceCursor;
  }
  if (state.sourceCursor >= state.sourceScroll + height) {
    state.sourceScroll = state.sourceCursor - height + 1;
  }
  state.sourceScroll = clampIndex(
    state.sourceScroll,
    Math.max(1, state.sources.length - height + 1),
  );
}

function createChatAnswer(
  state: NotebookTuiState,
  answer: Omit<ChatAnswer, "id" | "sourceIds"> & { id?: string; sourceIds?: string[] },
): ChatAnswer {
  return {
    id: answer.id ?? `answer-${String(state.chat.answers.length + 1).padStart(3, "0")}`,
    question: answer.question,
    markdown: answer.markdown,
    sourceIds: answer.sourceIds ?? [...state.selectedSourceIds],
    citations: answer.citations,
    savedNoteId: answer.savedNoteId,
  };
}

function appendAssistantMessageForAnswer(state: NotebookTuiState, answer: ChatAnswer): ChatMessage {
  return appendChatMessage(state, {
    role: "assistant",
    markdown: answer.markdown,
    sourceIds: answer.sourceIds,
    citations: answer.citations,
    status: "ready",
  });
}

function appendChatMessage(
  state: NotebookTuiState,
  message: Omit<ChatMessage, "id">,
): ChatMessage {
  const value: ChatMessage = {
    id: `message-${String(state.chat.messages.length + 1).padStart(3, "0")}`,
    role: message.role,
    markdown: message.markdown,
    sourceIds: [...message.sourceIds],
    citations: [...message.citations],
    status: message.status,
  };
  state.chat.messages.push(value);
  return value;
}

function chatMessagesFromAnswers(answers: ChatAnswer[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const answer of answers) {
    if (answer.question) {
      messages.push({
        id: `message-${String(messages.length + 1).padStart(3, "0")}`,
        role: "user",
        markdown: answer.question,
        sourceIds: [...answer.sourceIds],
        citations: [],
        status: "ready",
      });
    }
    if (answer.markdown) {
      messages.push({
        id: `message-${String(messages.length + 1).padStart(3, "0")}`,
        role: "assistant",
        markdown: answer.markdown,
        sourceIds: [...answer.sourceIds],
        citations: [...answer.citations],
        status: "ready",
      });
    }
  }
  return messages;
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }
  return Math.min(Math.max(0, index), length - 1);
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapIndex(index: number, length: number): number {
  if (length <= 0) {
    return 0;
  }
  return (index + length) % length;
}
