import {
  TextRenderable,
  createCliRenderer,
  type KeyEvent,
  type MouseEvent,
} from "@opentui/core";
import { chatTranscriptRows } from "./chat-render";
import { loadNotebookInputCached, loadNotebookListCached, readCachedNotebookInput, readCachedNotebookList, writeNotebookInputCache } from "./cached-live";
import {
  repoIndexFailure,
  repoIndexChecking,
  repoIndexUploading,
  shouldOfferRepoUpload,
  type RepoIndexAdapter,
  repoRefreshIntervalMs,
} from "./repo-index";
import { TuiPersistence } from "./persistence";
import { downloadArtifactPreview, isTextPreviewArtifact } from "./artifact-preview";
import { handleChatKey, handleGenerateModalKey, handleNotebookPickerKey } from "./tui-key-handlers";
import {
  buildGenerateArtifactInput,
  defaultGenerateDraft,
  applyGenerateDraftMouseAction,
  generateArtifactDraftTitle,
  draftFromPayload,
  payloadFromDraft,
  type StudioGenerateDraft,
} from "./studio-artifacts";
import {
  NotebookLmCliAdapter,
  type CommandResult,
  type NotebookLmCommand,
  type RunCommandOptions,
} from "./notebooklm";
import {
  notebookPickerIndexAtPoint,
  notebookPickerVisibleCount,
  renderNotebookPickerModal,
} from "./notebook-picker-render";
import { renderNotebookStyled } from "./notebook-style";
import { cleanCommandError, parseAskResult, parseGenerateArtifactResult } from "./notebook-results";
import {
  chatInputStartRow,
  generateModalMouseActionAtPoint,
  chatStopButtonAtPoint,
  chatTranscriptHeight,
  chatTranscriptVisibleRowAtPoint,
  currentNotebookTitleAtPoint,
  paneAtPoint,
  repoUploadButtonAtPoint,
  modalCloseButtonAtPoint,
  renderNotebook,
  sourceListHeight,
  sourceVisibleRowAtPoint,
  studioArtifactIdAtPoint,
  studioActionKindAtPoint,
} from "./notebook-screen";
import {
  computeNotebookLayout,
  notebookContentWidthForTerminalWidth,
  paneRatiosFromWidths,
  paneWidthsFromRatios,
  resizeNotebookPaneWidths,
  splitterAtPoint,
  type NotebookLayout,
  type NotebookPaneRatios,
  type NotebookPaneWidths,
  type NotebookSplitter,
  type RenderOptions,
} from "./layout";
import {
  closeModal,
  completeChatAnswer,
  cancelStateJob,
  enqueueStateJob,
  failNotebookLoad,
  failChatAnswer,
  failNotebookPicker,
  failStateJob,
  finishStateJob,
  focusNext,
  focusPane,
  focusPrevious,
  loadNotebookPickerItems,
  markNotebookSwitching,
  moveCursor,
  openModal,
  openNotebookPicker,
  replaceNotebookInput,
  scrollChat,
  scrollNotebookPickerList,
  replaceArtifact,
  scrollSources,
  notebookAtPickerIndex,
  selectedNotebook,
  setSourceCursorFromVisibleRow,
  notebookInputFromState,
  setRepoIndexDiagnostic,
  snapshot,
  setArtifactStatus,
  startStateJob,
  stopChatAnswer,
  submitChatQuestion,
  upsertArtifact,
  toggleAllSources,
  toggleCurrentSource,
  type NotebookTuiInput,
  type NotebookTuiSnapshot,
  type NotebookTuiState,
} from "./state";

export {
  computeNotebookLayout,
  notebookContentWidthForTerminalWidth,
  paneRatiosFromWidths,
  paneWidthsFromRatios,
  resizeNotebookPaneWidths,
  splitterAtPoint,
  type NotebookLayout,
  type NotebookPaneRatios,
  type NotebookPaneWidths,
  type NotebookSplitter,
  type RenderOptions,
} from "./layout";
export {
  studioArtifactIdAtPoint,
  chatInputStartRow,
  chatStopButtonAtPoint,
  chatTranscriptHeight,
  chatTranscriptVisibleRowAtPoint,
  currentNotebookTitleAtPoint,
  generateModalMouseActionAtPoint,
  paneAtPoint,
  modalCloseButtonAtPoint,
  renderNotebook,
  sourceListHeight,
  sourceVisibleRowAtPoint,
  repoUploadButtonAtPoint,
  studioActionKindAtPoint,
} from "./notebook-screen";
export { cleanCommandError, parseGenerateArtifactResult } from "./notebook-results";
export { renderNotebookStyled } from "./notebook-style";

export type RunNotebookTuiOptions = {
  initialLoad?: Promise<NotebookTuiInput>;
  askAdapter?: NotebookAskAdapter;
  notebookAdapter?: NotebookLmCliAdapter;
  persistence?: TuiPersistence;
  repo?: string;
  repoRefreshSeconds?: number;
  repoIndexAdapter?: RepoIndexAdapter;
  cacheTtlSeconds?: number;
};

const SOURCE_LIST_START_ROW = 3;

export type NotebookAskAdapter = {
  ask(input: {
    notebookId: string;
    question: string;
    sourceIds?: string[];
    timeoutSeconds?: number;
  }): NotebookLmCommand;
  run(command: NotebookLmCommand, options?: RunCommandOptions): Promise<CommandResult>;
};

export function scrollChatTranscriptForLayout(
  state: NotebookTuiState,
  layout: NotebookLayout,
  delta: number,
): void {
  const snap = snapshot(state);
  scrollChat(
    state,
    delta,
    chatTranscriptHeight(layout),
    chatTranscriptRows(snap, layout.chatWidth).length,
  );
}

export function canDrawTui(input: { alive: boolean; rendererDestroyed: boolean }): boolean {
  return input.alive && !input.rendererDestroyed;
}

export function canStartNotebookSwitch(input: { loadingSwitchInFlight: boolean }): boolean {
  return !input.loadingSwitchInFlight;
}

export function isCurrentNotebookSwitch(currentToken: number, switchToken: number): boolean {
  return currentToken === switchToken;
}

export async function runNotebookTui(
  state: NotebookTuiState,
  options: RunNotebookTuiOptions = {},
): Promise<void> {
  const renderer = await createCliRenderer({
    clearOnShutdown: true,
    consoleMode: "disabled",
    enableMouseMovement: true,
    exitOnCtrlC: false,
    screenMode: "alternate-screen",
    targetFps: 30,
    useMouse: true,
  });
  const text = new TextRenderable(renderer, {
    id: "notebooklm-tui",
    content: "",
    width: "100%",
    height: "100%",
    selectable: false,
    wrapMode: "none",
  });
  renderer.root.add(text);

  await new Promise<void>((resolve) => {
    let alive = true;
    let fallbackAskAdapter: NotebookAskAdapter | undefined;
    let fallbackNotebookAdapter: NotebookLmCliAdapter | undefined;
    let activeAsk: {
      controller: AbortController;
      jobId: string;
      pendingMessageId: string;
    } | undefined;
    const cacheTtlSeconds = options.cacheTtlSeconds ?? 120;
    const repoRefreshMs = repoRefreshIntervalMs(options.repoRefreshSeconds);
    const initialWidth = renderer.terminalWidth || renderer.width || 100;
    const initialHeight = renderer.terminalHeight || renderer.height || 28;
    let paneWidths: NotebookPaneWidths = options.persistence
      ? paneWidthsFromRatios(notebookContentWidthForTerminalWidth(initialWidth), options.persistence.readPaneRatios())
      : {};
    let draggingSplitter: NotebookSplitter | undefined;
    let notebookListLoading = false;
    let loadingNotebookSwitchInFlight = false;
    let notebookSwitchToken = 0;
    let repoIndexCheckInFlight = false;
    let repoRefreshTimer: ReturnType<typeof setInterval> | undefined;
    let layout = computeNotebookLayout({
      width: initialWidth,
      height: initialHeight,
      paneWidths,
    });
    const cleanup = () => {
      alive = false;
      if (repoRefreshTimer) {
        clearInterval(repoRefreshTimer);
      }
      activeAsk?.controller.abort();
      if (!renderer.isDestroyed) {
        renderer.destroy();
      }
      resolve();
    };
    const draw = () => {
      if (!canDrawTui({ alive, rendererDestroyed: renderer.isDestroyed })) {
        return;
      }
      const size = {
        width: renderer.terminalWidth || renderer.width || 100,
        height: renderer.terminalHeight || renderer.height || 28,
        paneWidths,
      };
      layout = computeNotebookLayout(size);
      text.content = renderNotebookStyled(snapshot(state), size);
      renderer.requestRender();
    };
    const writeCurrentNotebookCache = () => {
      if (!options.persistence) {
        return;
      }
      writeNotebookInputCache(
        options.persistence,
        notebookInputFromState(state),
        state.notebook.id,
        state.notebook.profile,
        { repo: options.repo, ttlSeconds: cacheTtlSeconds },
      );
    };

    const savePaneWidthPreferences = () => {
      if (!options.persistence) {
        return;
      }
      const current = computeNotebookLayout({
        width: layout.width,
        height: layout.height,
        paneWidths,
      });
      options.persistence.savePaneRatios(paneRatiosFromWidths(
        notebookContentWidthForTerminalWidth(current.width),
        { sourcesWidth: current.sourcesWidth, studioWidth: current.studioWidth },
      ));
    };

    const runChatAsk = () => {
      if (activeAsk) {
        return false;
      }
      const submission = submitChatQuestion(state);
      if (!submission) {
        return false;
      }
      const controller = new AbortController();
      const adapter = options.askAdapter
        ?? (fallbackAskAdapter ??= new NotebookLmCliAdapter({ profile: state.notebook.profile }));
      const command = adapter.ask({
        notebookId: state.notebook.id,
        question: submission.question,
        sourceIds: submission.sourceIds,
        timeoutSeconds: 120,
      });
      const job = enqueueStateJob(state, {
        kind: "ask",
        commandPreview: command.commandPreview,
        targetNotebookId: state.notebook.id,
      });
      startStateJob(state, job.id);
      activeAsk = {
        controller,
        jobId: job.id,
        pendingMessageId: submission.pendingMessageId,
      };
      draw();
      adapter.run(command, { signal: controller.signal })
        .then((result) => {
          if (!alive || activeAsk?.pendingMessageId !== submission.pendingMessageId) {
            return;
          }
          activeAsk = undefined;
          try {
            const answer = parseAskResult(result);
            completeChatAnswer(state, submission.pendingMessageId, {
              question: submission.question,
              markdown: answer.markdown,
              citations: answer.citations,
              sourceIds: submission.sourceIds,
              savedNoteId: answer.savedNoteId,
            });
            finishStateJob(state, job.id);
            writeCurrentNotebookCache();
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            failChatAnswer(state, submission.pendingMessageId, message);
            failStateJob(state, job.id, message);
          }
          draw();
        })
        .catch((error) => {
          if (!alive || activeAsk?.pendingMessageId !== submission.pendingMessageId) {
            return;
          }
          activeAsk = undefined;
          const message = error instanceof Error ? error.message : String(error);
          failChatAnswer(state, submission.pendingMessageId, message);
          failStateJob(state, job.id, message);
          draw();
        });
      return true;
    };

    const stopChatAsk = () => {
      if (!activeAsk) {
        return false;
      }
      const stopped = activeAsk;
      activeAsk = undefined;
      stopped.controller.abort();
      stopChatAnswer(state, stopped.pendingMessageId);
      cancelStateJob(state, stopped.jobId);
      draw();
      return true;
    };

    const runGenerateArtifact = () => {
      if (state.modal?.kind !== "generate") {
        return false;
      }
      const draft = draftFromPayload(state.modal.payload);
      const adapter = adapterForNotebook();
      const command = adapter.generateArtifact(buildGenerateArtifactInput(
        state.notebook.id,
        draft,
        snapshot(state).selectedSourceIds,
      ));
      const job = enqueueStateJob(state, {
        kind: "artifact-generate",
        commandPreview: command.commandPreview,
        targetNotebookId: state.notebook.id,
      });
      const pendingArtifactId = job.id;
      upsertArtifact(state, {
        id: pendingArtifactId,
        kind: draft.kind,
        title: generateArtifactDraftTitle(draft),
        status: "running",
      });
      startStateJob(state, job.id);
      closeModal(state);
      draw();
      adapter.run(command)
        .then((result) => {
          if (!alive) {
            return;
          }
          const artifact = parseGenerateArtifactResult(result);
          replaceArtifact(state, pendingArtifactId, {
            id: artifact.id,
            kind: draft.kind,
            title: artifact.title,
            status: "queued",
          });
          finishStateJob(state, job.id);
          draw();
        })
        .catch((error) => {
          if (!alive) {
            return;
          }
          const message = error instanceof Error ? error.message : String(error);
          setArtifactStatus(state, pendingArtifactId, "failed", message);
          failStateJob(state, job.id, message);
          draw();
        });
      return true;
    };

    const openGenerateModal = (kind: StudioGenerateDraft["kind"] = "audio") => {
      openModal(state, "generate", { payload: payloadFromDraft(defaultGenerateDraft(kind)) });
      draw();
    };

    const openArtifactDetailModal = (artifactId: string) => {
      const artifact = state.artifacts.find((candidate) => candidate.id === artifactId);
      openModal(state, "artifact-detail", { targetId: artifactId });
      if (!artifact) {
        draw();
        return;
      }
      if (!isTextPreviewArtifact(artifact.kind)) {
        upsertArtifact(state, { ...artifact, previewStatus: "unsupported" });
        draw();
        return;
      }
      if (artifact.status !== "ready") {
        draw();
        return;
      }
      if (artifact.previewStatus === "ready" || artifact.previewStatus === "loading") {
        draw();
        return;
      }
      upsertArtifact(state, { ...artifact, previewStatus: "loading", previewError: undefined });
      draw();
      downloadArtifactPreview(adapterForNotebook(), state.notebook.id, artifact)
        .then((preview) => {
          if (!alive) return;
          upsertArtifact(state, { ...artifact, preview, previewStatus: "ready", previewError: undefined });
          draw();
        })
        .catch((error) => {
          if (!alive) return;
          const message = error instanceof Error ? error.message : String(error);
          upsertArtifact(state, { ...artifact, previewStatus: "failed", previewError: message });
          draw();
        });
    };

    const handleGenerateModalMouseAction = (action: ReturnType<typeof generateModalMouseActionAtPoint>) => {
      if (!action || state.modal?.kind !== "generate") {
        return false;
      }
      if (action.type === "close") {
        closeModal(state);
        return true;
      }
      if (action.type === "submit") {
        return runGenerateArtifact();
      }
      if (action.type !== "consume") {
        const draft = draftFromPayload(state.modal.payload);
        state.modal.payload = payloadFromDraft(applyGenerateDraftMouseAction(draft, action));
      }
      return true;
    };

    const checkRepoIndex = (visible = false) => {
      if (!options.repo || !options.repoIndexAdapter || repoIndexCheckInFlight || state.diagnostics.repoIndex?.status === "uploading") {
        return false;
      }
      repoIndexCheckInFlight = true;
      if (visible) {
        setRepoIndexDiagnostic(state, repoIndexChecking(state.diagnostics.repoIndex));
        draw();
      }
      options.repoIndexAdapter.check(options.repo)
        .then((repoIndex) => {
          if (!alive) {
            return;
          }
          setRepoIndexDiagnostic(state, repoIndex);
          draw();
        })
        .catch((error) => {
          if (!alive) {
            return;
          }
          setRepoIndexDiagnostic(state, repoIndexFailure(error));
          draw();
        })
        .finally(() => {
          repoIndexCheckInFlight = false;
        });
      return true;
    };

    const uploadRepoIndex = () => {
      if (!options.repo || !options.repoIndexAdapter || !shouldOfferRepoUpload(state.diagnostics.repoIndex)) {
        return false;
      }
      const previous = state.diagnostics.repoIndex;
      setRepoIndexDiagnostic(state, repoIndexUploading(previous));
      const job = enqueueStateJob(state, {
        kind: "repo-upload",
        commandPreview: `memdex refresh --repo ${options.repo} --force`,
        targetNotebookId: state.notebook.id,
      });
      startStateJob(state, job.id);
      draw();
      options.repoIndexAdapter.upload(options.repo)
        .then((repoIndex) => {
          if (!alive) {
            return;
          }
          setRepoIndexDiagnostic(state, repoIndex);
          finishStateJob(state, job.id);
          return loadNotebookInputCached(adapterForNotebook(), state.notebook.id, state.notebook.profile, {
            persistence: options.persistence,
            repo: options.repo,
            ttlSeconds: cacheTtlSeconds,
          });
        })
        .then((input) => {
          if (!alive || !input) {
            return;
          }
          replaceNotebookInput(state, input);
          draw();
        })
        .catch((error) => {
          if (!alive) {
            return;
          }
          const repoIndex = repoIndexFailure(error);
          setRepoIndexDiagnostic(state, repoIndex);
          failStateJob(state, job.id, repoIndex.message);
          draw();
        });
      return true;
    };

    const adapterForNotebook = () =>
      options.notebookAdapter ?? (fallbackNotebookAdapter ??= new NotebookLmCliAdapter({ profile: state.notebook.profile }));

    const loadNotebookPicker = () => {
      if (notebookListLoading) {
        return;
      }
      notebookListLoading = true;
      const cached = options.persistence
        ? readCachedNotebookList(options.persistence, state.notebook.profile, { repo: options.repo })
        : undefined;
      if (cached) {
        loadNotebookPickerItems(state, cached.data);
        draw();
      }
      loadNotebookListCached(adapterForNotebook(), {
        persistence: options.persistence,
        profile: state.notebook.profile,
        repo: options.repo,
        ttlSeconds: cacheTtlSeconds,
      })
        .then((notebooks) => {
          notebookListLoading = false;
          loadNotebookPickerItems(state, notebooks);
          draw();
        })
        .catch((error) => {
          notebookListLoading = false;
          failNotebookPicker(state, error instanceof Error ? error.message : String(error));
          draw();
        });
    };

    const openNotebookPickerModal = () => {
      openNotebookPicker(state);
      draw();
      loadNotebookPicker();
    };

    const switchToNotebook = (notebook: NonNullable<ReturnType<typeof selectedNotebook>>) => {
      const profile = state.notebook.profile;
      const cached = options.persistence
        ? readCachedNotebookInput(options.persistence, notebook.id, profile, { repo: options.repo })
        : undefined;
      if (!cached && !canStartNotebookSwitch({ loadingSwitchInFlight: loadingNotebookSwitchInFlight })) {
        return false;
      }
      const switchToken = notebookSwitchToken + 1;
      notebookSwitchToken = switchToken;
      const adapter = adapterForNotebook();
      if (cached) {
        replaceNotebookInput(state, cached.data);
        closeModal(state);
      } else {
        loadingNotebookSwitchInFlight = true;
        markNotebookSwitching(state, notebook);
      }
      draw();
      loadNotebookInputCached(adapter, notebook.id, profile, {
        persistence: options.persistence,
        repo: options.repo,
        ttlSeconds: cacheTtlSeconds,
      })
        .then((input) => {
          if (!alive || !isCurrentNotebookSwitch(notebookSwitchToken, switchToken)) {
            return;
          }
          loadingNotebookSwitchInFlight = false;
          replaceNotebookInput(state, input);
          draw();
        })
        .catch((error) => {
          if (!alive || !isCurrentNotebookSwitch(notebookSwitchToken, switchToken)) {
            return;
          }
          loadingNotebookSwitchInFlight = false;
          failNotebookLoad(state, error instanceof Error ? error.message : String(error));
          draw();
        });
      return true;
    };

    const switchToSelectedNotebook = () => {
      const notebook = selectedNotebook(state);
      return notebook ? switchToNotebook(notebook) : false;
    };

    const handleMouseFocus = (event: MouseEvent) => {
      if (state.modal?.kind === "notebook-picker") {
        const modal = renderNotebookPickerModal(snapshot(state).notebookPicker, layout.width, layout.height);
        const index = notebookPickerIndexAtPoint(modal.layout, state.notebookPicker, event.x, event.y);
        if (index !== undefined) {
          const notebook = notebookAtPickerIndex(state, index);
          if (notebook && switchToNotebook(notebook)) {
            event.preventDefault();
          }
        }
        return;
      }
      if (state.modal) {
        if (modalCloseButtonAtPoint(snapshot(state), layout, event.x, event.y)) {
          closeModal(state);
        } else {
          handleGenerateModalMouseAction(generateModalMouseActionAtPoint(snapshot(state), layout, event.x, event.y));
        }
        event.preventDefault();
        draw();
        return;
      }
      if (repoUploadButtonAtPoint(snapshot(state), layout, event.x, event.y) && uploadRepoIndex()) {
        event.preventDefault();
        return;
      }
      if (currentNotebookTitleAtPoint(layout, event.x, event.y)) {
        openNotebookPickerModal();
        event.preventDefault();
        return;
      }
      const artifactId = studioArtifactIdAtPoint(snapshot(state), layout, event.x, event.y);
      if (artifactId) {
        openArtifactDetailModal(artifactId);
        event.preventDefault();
        return;
      }
      const studioKind = studioActionKindAtPoint(layout, event.x, event.y);
      if (!state.modal && studioKind) {
        openGenerateModal(studioKind);
        event.preventDefault();
        return;
      }
      const splitter = splitterAtPoint(layout, event.x, event.y);
      if (splitter && event.button === 0) {
        draggingSplitter = splitter;
        event.preventDefault();
        return;
      }
      if (chatStopButtonAtPoint(layout, event.x, event.y) && stopChatAsk()) {
        event.preventDefault();
        return;
      }
      const pane = paneAtPoint(layout, event.x, event.y);
      if (!pane) {
        return;
      }
      focusPane(state, pane);
      const sourceRow = sourceVisibleRowAtPoint(layout, event.y);
      if (pane === "sources" && sourceRow !== undefined) {
        setSourceCursorFromVisibleRow(state, sourceRow);
      }
      event.preventDefault();
      draw();
    };

    const handleMouseDrag = (event: MouseEvent) => {
      if (!draggingSplitter) {
        return;
      }
      paneWidths = resizeNotebookPaneWidths(layout, paneWidths, draggingSplitter, event.x);
      event.preventDefault();
      draw();
    };

    const handleMouseDragEnd = (event: MouseEvent) => {
      if (!draggingSplitter) {
        return;
      }
      paneWidths = resizeNotebookPaneWidths(layout, paneWidths, draggingSplitter, event.x);
      draggingSplitter = undefined;
      savePaneWidthPreferences();
      event.preventDefault();
      draw();
    };

    const handleMouseScroll = (event: MouseEvent) => {
      if (state.modal?.kind === "notebook-picker") {
        const modal = renderNotebookPickerModal(snapshot(state).notebookPicker, layout.width, layout.height);
        const direction = event.scroll?.direction;
        const delta = direction === "up" ? -modal.layout.columns : direction === "down" ? modal.layout.columns : 0;
        if (delta !== 0) {
          scrollNotebookPickerList(state, delta, notebookPickerVisibleCount(modal.layout));
          event.preventDefault();
          draw();
        }
        return;
      }
      const pane = paneAtPoint(layout, event.x, event.y);
      const direction = event.scroll?.direction;
      const delta = direction === "up" ? -3 : direction === "down" ? 3 : 0;
      if (state.modal) {
        event.preventDefault();
        return;
      }
      if (delta === 0) {
        return;
      }
      if (pane === "sources" && sourceVisibleRowAtPoint(layout, event.y) !== undefined) {
        scrollSources(state, delta, sourceListHeight(layout));
      } else if (pane === "chat-answer" && chatTranscriptVisibleRowAtPoint(layout, event.y) !== undefined) {
        scrollChatTranscriptForLayout(state, layout, delta);
      } else {
        return;
      }
      event.preventDefault();
      draw();
    };

    text.onMouseDown = handleMouseFocus;
    text.onMouseDrag = handleMouseDrag;
    text.onMouseDragEnd = handleMouseDragEnd;
    text.onMouseUp = handleMouseDragEnd;
    text.onMouseScroll = handleMouseScroll;

    if (options.initialLoad) {
      options.initialLoad
        .then((input) => {
          if (!alive) {
            return;
          }
          replaceNotebookInput(state, input);
          writeCurrentNotebookCache();
          draw();
        })
        .catch((error) => {
          if (!alive) {
            return;
          }
          failNotebookLoad(state, error instanceof Error ? error.message : String(error));
          draw();
        });
    }

    renderer.keyInput.on("keypress", (key: KeyEvent) => {
      if (key.eventType === "release") {
        return;
      }
      if (key.ctrl && key.name === "c") {
        cleanup();
        return;
      }
      if (key.ctrl && key.name === "r" && checkRepoIndex(true)) {
        return;
      }
      if (handleGenerateModalKey(state, key, runGenerateArtifact)) {
        draw();
        return;
      }
      if (handleNotebookPickerKey(state, key, layout, switchToSelectedNotebook)) {
        draw();
        return;
      }
      if (handleChatKey(state, key, layout, runChatAsk, stopChatAsk)) {
        draw();
        return;
      }
      if (key.name === "u" && uploadRepoIndex()) {
        draw();
        return;
      }
      if (key.name === "q") {
        cleanup();
        return;
      }
      if (key.name === "tab") {
        if (key.shift) {
          focusPrevious(state);
        } else {
          focusNext(state);
        }
        draw();
        return;
      }
      if (key.name === "up" || key.name === "k") {
        moveCursor(state, -1, sourceListHeight(layout));
        draw();
        return;
      }
      if (key.name === "down" || key.name === "j") {
        moveCursor(state, 1, sourceListHeight(layout));
        draw();
        return;
      }
      if (key.name === "space" && snapshot(state).focus === "sources") {
        toggleCurrentSource(state);
        draw();
        return;
      }
      if (key.name === "a" && snapshot(state).focus === "sources") {
        openModal(state, "add-source");
        draw();
        return;
      }
      if (key.name === "g" && snapshot(state).focus === "studio") {
        openGenerateModal();
        return;
      }
      if (key.name === "escape" && closeModal(state)) {
        draw();
        return;
      }
      if (key.name === "A" && snapshot(state).focus === "sources") {
        toggleAllSources(state);
        draw();
      }
    });

    checkRepoIndex(true);
    if (repoRefreshMs && options.repo && options.repoIndexAdapter) {
      repoRefreshTimer = setInterval(() => checkRepoIndex(false), repoRefreshMs);
    }
    draw();
  });
}


