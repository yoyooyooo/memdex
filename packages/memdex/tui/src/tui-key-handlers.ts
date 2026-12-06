import type { KeyEvent } from "@opentui/core";
import { chatTranscriptRows } from "./chat-render";
import type { NotebookLayout } from "./layout";
import { notebookPickerVisibleCount, renderNotebookPickerModal } from "./notebook-picker-render";
import { chatTranscriptHeight } from "./notebook-screen";
import {
  appendChatInputLine,
  appendChatInputText,
  appendNotebookQuery,
  closeModal,
  deleteChatInputBackward,
  deleteNotebookQueryBackward,
  focusPane,
  moveNotebookCursor,
  scrollChat,
  snapshot,
  type NotebookTuiState,
} from "./state";
import {
  appendGeneratePrompt,
  cycleGenerateDraftOption,
  deleteGeneratePromptBackward,
  draftFromPayload,
  payloadFromDraft,
} from "./studio-artifacts";

export function handleChatKey(
  state: NotebookTuiState,
  key: KeyEvent,
  layout: NotebookLayout,
  runChatAsk: () => boolean,
  stopChatAsk: () => boolean,
): boolean {
  if (key.name === "escape" && snapshot(state).chat.isAsking && stopChatAsk()) {
    return true;
  }
  if (state.focus === "chat-answer") {
    if (key.name === "up" || key.name === "k" || key.name === "pageup") {
      const visibleHeight = chatTranscriptHeight(layout);
      const delta = key.name === "pageup" ? -visibleHeight : -1;
      scrollChat(state, delta, visibleHeight, chatTranscriptRows(snapshot(state), layout.chatWidth).length);
      return true;
    }
    if (key.name === "down" || key.name === "j" || key.name === "pagedown") {
      const visibleHeight = chatTranscriptHeight(layout);
      const delta = key.name === "pagedown" ? visibleHeight : 1;
      scrollChat(state, delta, visibleHeight, chatTranscriptRows(snapshot(state), layout.chatWidth).length);
      return true;
    }
    if (key.name === "return" || key.name === "enter") {
      if (state.chat.input.trim()) {
        runChatAsk();
      } else {
        focusPane(state, "chat-input");
      }
      return true;
    }
    return false;
  }

  if (state.focus !== "chat-input") {
    return false;
  }
  if (key.name === "escape") {
    focusPane(state, "chat-answer");
    return true;
  }
  if (key.name === "return" || key.name === "enter") {
    if (key.shift || key.meta || key.option) {
      appendChatInputLine(state);
    } else {
      runChatAsk();
    }
    return true;
  }
  if (key.name === "backspace") {
    deleteChatInputBackward(state);
    return true;
  }
  if (isPrintableKey(key)) {
    appendChatInputText(state, key.sequence);
    return true;
  }
  return false;
}

export function handleGenerateModalKey(
  state: NotebookTuiState,
  key: KeyEvent,
  runGenerate: () => boolean,
): boolean {
  if (state.modal?.kind !== "generate") {
    return false;
  }
  if (key.name === "escape") {
    closeModal(state);
    return true;
  }
  if (key.name === "return" || key.name === "enter") {
    runGenerate();
    return true;
  }
  const draft = draftFromPayload(state.modal.payload);
  if (key.name === "backspace") {
    state.modal.payload = payloadFromDraft(deleteGeneratePromptBackward(draft));
    return true;
  }
  if (["f", "l", "q", "d", "o", "s", "a"].includes(key.name)) {
    state.modal.payload = payloadFromDraft(cycleGenerateDraftOption(draft, key.name));
    return true;
  }
  if (isPrintableKey(key)) {
    state.modal.payload = payloadFromDraft(appendGeneratePrompt(draft, key.sequence));
    return true;
  }
  return true;
}

export function handleNotebookPickerKey(
  state: NotebookTuiState,
  key: KeyEvent,
  layout: NotebookLayout,
  selectNotebook: () => boolean,
): boolean {
  if (state.modal?.kind !== "notebook-picker") {
    return false;
  }
  const pickerLayout = renderNotebookPickerModal(snapshot(state).notebookPicker, layout.width, layout.height).layout;
  const visibleCount = notebookPickerVisibleCount(pickerLayout);
  if (key.name === "escape") {
    closeModal(state);
    return true;
  }
  if (key.name === "up" || key.name === "k") {
    moveNotebookCursor(state, -1, visibleCount);
    return true;
  }
  if (key.name === "down" || key.name === "j") {
    moveNotebookCursor(state, 1, visibleCount);
    return true;
  }
  if (key.name === "pageup") {
    moveNotebookCursor(state, -visibleCount, visibleCount);
    return true;
  }
  if (key.name === "pagedown") {
    moveNotebookCursor(state, visibleCount, visibleCount);
    return true;
  }
  if (key.name === "return" || key.name === "enter") {
    selectNotebook();
    return true;
  }
  if (key.name === "backspace") {
    deleteNotebookQueryBackward(state);
    return true;
  }
  if (isPrintableKey(key)) {
    appendNotebookQuery(state, key.sequence);
    return true;
  }
  return true;
}

function isPrintableKey(key: KeyEvent): boolean {
  return (
    !key.ctrl &&
    !key.meta &&
    !key.option &&
    key.sequence.length === 1 &&
    key.sequence >= " " &&
    key.sequence !== "\u007f"
  );
}
