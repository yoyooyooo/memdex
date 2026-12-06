import { describe, expect, test } from "bun:test";
import {
  appendChatInputLine,
  appendChatInputText,
  cancelStateJob,
  clearHistory,
  closeModal,
  configureChat,
  completeChatAnswer,
  createNotebookState,
  deleteNote,
  deleteChatInputBackward,
  enqueueStateJob,
  failChatAnswer,
  failNotebookLoad,
  failNotebookPicker,
  failStateJob,
  finishStateJob,
  focusNext,
  focusPane,
  focusPrevious,
  loadNotebookPickerItems,
  markNotebookSwitching,
  notebookAtPickerIndex,
  moveCursor,
  moveNotebookCursor,
  openModal,
  openNotebookPicker,
  recordChatAnswer,
  replaceNotebookInput,
  replaceArtifact,
  renameNote,
  saveLatestAnswerAsNote,
  scrollChat,
  scrollSources,
  selectedSourceCount,
  selectedNotebook,
  setArtifactStatus,
  setAuthDiagnostic,
  setChatInput,
  setSourceCursorFromVisibleRow,
  setShareStatus,
  snapshot,
  startStateJob,
  stopChatAnswer,
  submitChatQuestion,
  toggleAllSources,
  toggleCurrentSource,
  updateNote,
  upsertArtifact,
} from "./state";

describe("notebooklm-tui state", () => {
  test("cycles pane focus in NotebookLM layout order", () => {
    const state = demoState();

    expect(snapshot(state).focus).toBe("sources");
    focusNext(state);
    expect(snapshot(state).focus).toBe("chat-answer");
    focusNext(state);
    expect(snapshot(state).focus).toBe("chat-input");
    focusNext(state);
    expect(snapshot(state).focus).toBe("studio");
    focusNext(state);
    expect(snapshot(state).focus).toBe("jobs");
    focusPrevious(state);
    expect(snapshot(state).focus).toBe("studio");
  });

  test("toggles one source and all sources with stable counts", () => {
    const state = demoState();

    expect(selectedSourceCount(state)).toBe(1);
    toggleCurrentSource(state);
    expect(snapshot(state).selectedSourceIds).toEqual([]);

    moveCursor(state, 1);
    toggleCurrentSource(state);
    expect(snapshot(state).selectedSourceIds).toEqual(["src-2"]);

    toggleAllSources(state);
    expect(snapshot(state).selectedSourceIds).toEqual(["src-1", "src-2", "src-3"]);

    toggleAllSources(state);
    expect(snapshot(state).selectedSourceIds).toEqual([]);
  });

  test("opens and closes modals for source, generate, and confirmation surfaces", () => {
    const state = demoState();

    openModal(state, "add-source", { payload: { kind: "file" } });
    expect(snapshot(state).modal?.kind).toBe("add-source");
    expect(closeModal(state)).toBe(true);

    openModal(state, "generate", { payload: { kind: "report" } });
    expect(snapshot(state).modal?.payload?.kind).toBe("report");
    expect(closeModal(state)).toBe(true);
    expect(closeModal(state)).toBe(false);
  });

  test("opens notebook picker, filters notebooks, and marks selected notebook switching", () => {
    const state = demoState();

    openNotebookPicker(state);
    loadNotebookPickerItems(state, [
      { id: "nb-1", title: "memdex:fermi", createdAt: "2026-06-04T08:46:17", sourceCount: 151 },
      { id: "nb-2", title: "memdex:faro", createdAt: "2026-06-03T01:33:24", sourceCount: 4 },
    ]);
    expect(snapshot(state).modal?.kind).toBe("notebook-picker");
    expect(selectedNotebook(state)?.id).toBe("nb-1");

    moveNotebookCursor(state, 1, 4);
    expect(selectedNotebook(state)?.id).toBe("nb-2");

    expect(notebookAtPickerIndex(state, 0)?.id).toBe("nb-1");
    expect(snapshot(state).notebookPicker.cursor).toBe(1);
    markNotebookSwitching(state, selectedNotebook(state)!);

    expect(snapshot(state).modal).toMatchObject({
      kind: "loading-notebook",
      payload: { id: "nb-2", title: "memdex:faro" },
    });
    expect(snapshot(state).loading).toBe(true);
    expect(snapshot(state).notebook).toMatchObject({ id: "nb-2", title: "memdex:faro" });
    expect(snapshot(state).sources).toEqual([]);
    expect(snapshot(state).artifacts).toEqual([]);
    expect(snapshot(state).chat.messages).toEqual([]);

    failNotebookPicker(state, "list failed");
    expect(snapshot(state).diagnostics.lastError).toBe("list failed");
  });

  test("runs job lifecycle queued, running, ready, failed, canceled", () => {
    const state = demoState();
    const job = enqueueStateJob(state, {
      id: "job-ask",
      kind: "ask",
      commandPreview: "notebooklm ask Q -n nb -s src-1 --json",
      targetNotebookId: "nb",
    });

    expect(job.status).toBe("queued");
    expect(startStateJob(state, "job-ask")).toBe(true);
    expect(snapshot(state).jobs[0].status).toBe("running");
    expect(finishStateJob(state, "job-ask")).toBe(true);
    expect(snapshot(state).jobs[0].status).toBe("ready");

    const failed = enqueueStateJob(state, {
      id: "job-fail",
      kind: "artifact-generate",
      commandPreview: "notebooklm generate audio -n nb --json",
      targetNotebookId: "nb",
    });
    expect(startStateJob(state, failed.id)).toBe(true);
    expect(failStateJob(state, failed.id, "auth expired")).toBe(true);
    expect(snapshot(state).diagnostics.lastError).toBe("auth expired");

    const canceled = enqueueStateJob(state, {
      id: "job-cancel",
      kind: "research",
      commandPreview: "notebooklm source add-research topic -n nb --json",
      targetNotebookId: "nb",
    });
    expect(cancelStateJob(state, canceled.id)).toBe(true);
    expect(snapshot(state).jobCounts).toMatchObject({
      ready: 1,
      failed: 1,
      canceled: 1,
    });
  });

  test("records chat answer, config, history, and note save", () => {
    const state = demoState();
    setChatInput(state, "What changed?");
    configureChat(state, {
      mode: "custom",
      responseLength: "longer",
      persona: "reviewer",
    });
    recordChatAnswer(state, {
      question: "What changed?",
      markdown: "## Answer\n\nUse explicit `-n`.",
      citations: [{ label: "1", sourceId: "src-1", title: "Plan" }],
    });

    expect(snapshot(state).chat.config).toMatchObject({
      mode: "custom",
      responseLength: "longer",
      persona: "reviewer",
    });
    expect(snapshot(state).chat.latestAnswer?.sourceIds).toEqual(["src-1"]);
    const note = saveLatestAnswerAsNote(state, "Answer note");
    expect(note?.id).toBe("note-001");
    expect(snapshot(state).chat.latestAnswer?.savedNoteId).toBe("note-001");

    expect(clearHistory(state, false)).toBe(false);
    expect(snapshot(state).modal?.requiresConfirmation).toBe(true);
    expect(clearHistory(state, true)).toBe(true);
    expect(snapshot(state).chat.historyCount).toBe(0);
  });

  test("hydrates previous chat history into transcript on notebook load", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      chat: {
        history: [
          {
            question: "介绍本项目",
            markdown: "## 项目介绍\n\nFermi 是协作平台。",
            citations: [{ label: "1", sourceId: "src-1", title: "Plan" }],
          },
          {
            question: "下一步是什么",
            markdown: "继续做 history load。",
          },
        ],
      },
    });

    const value = snapshot(state);
    expect(value.chat.historyCount).toBe(2);
    expect(value.chat.messages).toMatchObject([
      { role: "user", markdown: "介绍本项目" },
      { role: "assistant", markdown: "## 项目介绍\n\nFermi 是协作平台。" },
      { role: "user", markdown: "下一步是什么" },
      { role: "assistant", markdown: "继续做 history load。" },
    ]);
    expect(value.chat.scroll).toBeGreaterThan(1000);
  });

  test("edits multiline chat input and resolves async transcript messages", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });

    appendChatInputText(state, "What");
    appendChatInputLine(state);
    appendChatInputText(state, "changed?");
    expect(snapshot(state).chat.input).toBe("What\nchanged?");

    expect(deleteChatInputBackward(state)).toBe(true);
    appendChatInputText(state, "?");
    const submission = submitChatQuestion(state)!;
    let value = snapshot(state);
    expect(value.chat.input).toBe("");
    expect(value.chat.messages.at(-2)).toMatchObject({ role: "user", markdown: "What\nchanged?" });
    expect(value.chat.messages.at(-1)).toMatchObject({ role: "assistant", status: "sending" });

    completeChatAnswer(state, submission.pendingMessageId, {
      question: submission.question,
      markdown: "## Answer\n\nUse selected sources.",
      citations: [{ label: "1", sourceId: "src-1", title: "Plan" }],
      sourceIds: submission.sourceIds,
    });
    value = snapshot(state);
    expect(value.chat.latestAnswer?.markdown).toContain("Use selected sources");
    expect(value.chat.messages.at(-1)).toMatchObject({ role: "assistant", status: "ready" });

    setChatInput(state, "Will fail");
    const failed = submitChatQuestion(state)!;
    expect(failChatAnswer(state, failed.pendingMessageId, "auth expired")).toBe(true);
    expect(snapshot(state).chat.messages.at(-1)).toMatchObject({ status: "error", markdown: "auth expired" });

    setChatInput(state, "Stop this");
    const stopped = submitChatQuestion(state)!;
    expect(stopChatAnswer(state, stopped.pendingMessageId)).toBe(true);
    expect(snapshot(state).chat.messages.at(-1)).toMatchObject({ status: "stopped", markdown: "stopped" });

    scrollChat(state, 10, 2, 8);
    expect(snapshot(state).chat.scroll).toBe(6);
    scrollChat(state, -3, 2, 8);
    expect(snapshot(state).chat.scroll).toBe(3);
  });

  test("manages notes through CRUD state helpers with delete confirmation", () => {
    const state = demoState();
    const note = saveLatestAnswerAsNote(state, "Seed")!;

    expect(updateNote(state, note.id, "Updated")).toBe(true);
    expect(renameNote(state, note.id, "Renamed")).toBe(true);
    expect(snapshot(state).notes[0]).toMatchObject({
      title: "Renamed",
      content: "Updated",
    });
    expect(deleteNote(state, note.id, false)).toBe(false);
    expect(snapshot(state).modal?.kind).toBe("confirm-delete");
    expect(deleteNote(state, note.id, true)).toBe(true);
    expect(snapshot(state).notes).toEqual([]);
  });

  test("tracks artifact state and diagnostics without credential fields", () => {
    const state = demoState();

    upsertArtifact(state, {
      id: "art-1",
      kind: "report",
      title: "Report",
      status: "queued",
    });
    expect(setArtifactStatus(state, "art-1", "running")).toBe(true);
    expect(setArtifactStatus(state, "art-1", "ready")).toBe(true);
    setAuthDiagnostic(state, "failed", "run notebooklm auth check --test");
    setShareStatus(state, "public", "chat-only");

    const value = snapshot(state);
    expect(value.artifacts[0]).toMatchObject({ id: "art-1", status: "ready" });
    replaceArtifact(state, "art-1", {
      id: "art-real",
      kind: "report",
      title: "Real report",
      status: "queued",
    });
    setArtifactStatus(state, "art-real", "failed", "generation failed");
    expect(snapshot(state).artifacts[0]).toMatchObject({
      id: "art-real",
      title: "Real report",
      status: "failed",
      error: "generation failed",
    });
    expect(value.diagnostics).toMatchObject({
      authStatus: "failed",
      shareStatus: "public",
      shareViewLevel: "chat-only",
    });
    expect(JSON.stringify(value)).not.toContain("cookie");
    expect(JSON.stringify(value)).not.toContain("password");
    expect(JSON.stringify(value)).not.toContain("token");
  });

  test("keeps cursor scoped to the active list", () => {
    const state = demoState();

    moveCursor(state, -1);
    expect(snapshot(state).sources.at(-1)?.active).toBe(true);
    focusPane(state, "studio");
    moveCursor(state, 1);
    expect(snapshot(state).artifacts[0].active).toBe(true);
  });

  test("scrolls sources and maps visible mouse row to absolute cursor", () => {
    const state = demoState();

    scrollSources(state, 2, 2);
    expect(snapshot(state).sourceScroll).toBe(1);
    expect(setSourceCursorFromVisibleRow(state, 1)).toBe(true);
    expect(snapshot(state).sources[2].active).toBe(true);

    moveCursor(state, -1, 2);
    expect(snapshot(state).sourceScroll).toBe(1);
    expect(snapshot(state).sources[1].active).toBe(true);
  });

  test("replaces async loaded notebook input and records load failure", () => {
    const state = createNotebookState({
      notebook: { id: "loading", title: "Loading" },
      loading: true,
    });
    openModal(state, "loading-notebook");

    replaceNotebookInput(state, {
      notebook: { id: "nb", title: "Loaded" },
      sources: [{ id: "src", title: "Loaded.md", kind: "file", status: "ready", selected: true }],
      artifacts: [{ id: "art", title: "Report", kind: "report", status: "ready" }],
    });

    expect(snapshot(state)).toMatchObject({
      loading: false,
      notebook: { id: "nb", title: "Loaded" },
      selectedCount: 1,
    });
    expect(snapshot(state).modal).toBeUndefined();

    openModal(state, "loading-notebook");
    failNotebookLoad(state, "auth expired");
    expect(snapshot(state).diagnostics).toMatchObject({
      authStatus: "failed",
      lastError: "auth expired",
    });
    expect(snapshot(state).modal).toBeUndefined();

    openModal(state, "notebook-picker");
    replaceNotebookInput(state, {
      notebook: { id: "nb-2", title: "Loaded again" },
    });
    expect(snapshot(state).modal?.kind).toBe("notebook-picker");
  });
});

function demoState() {
  return createNotebookState({
    notebook: { id: "nb", title: "Demo notebook" },
    sources: [
      { id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true },
      { id: "src-2", title: "CLI", kind: "text", status: "ready" },
      { id: "src-3", title: "Research", kind: "research", status: "indexing" },
    ],
    artifacts: [
      { id: "art-1", kind: "report", title: "Report", status: "ready" },
    ],
    chat: {
      question: "What changed?",
      answer: "## Seed answer\n\n- cite sources",
      citations: [{ label: "1", sourceId: "src-1", title: "Plan" }],
    },
  });
}
