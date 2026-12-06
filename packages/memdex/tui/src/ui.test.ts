import { describe, expect, test } from "bun:test";
import demoFixture from "../examples/demo-notebook.json";
import { chatTranscriptRows } from "./chat-render";
import { openTuiMarkdownContract, renderMarkdownPreview } from "./markdown";
import {
  createNotebookState,
  focusPane,
  loadNotebookPickerItems,
  markNotebookSwitching,
  openModal,
  openNotebookPicker,
  recordChatAnswer,
  setChatInput,
  snapshot,
  submitChatQuestion,
  type NotebookTuiInput,
} from "./state";
import { displayWidth } from "./terminal-width";
import {
  chatInputStartRow,
  chatStopButtonAtPoint,
  chatTranscriptVisibleRowAtPoint,
  cleanCommandError,
  canDrawTui,
  generateModalMouseActionAtPoint,
  canStartNotebookSwitch,
  modalCloseButtonAtPoint,
  isCurrentNotebookSwitch,
  computeNotebookLayout,
  notebookContentWidthForTerminalWidth,
  paneRatiosFromWidths,
  paneWidthsFromRatios,
  paneAtPoint,
  renderNotebook,
  repoUploadButtonAtPoint,
  renderNotebookStyled,
  resizeNotebookPaneWidths,
  parseGenerateArtifactResult,
  scrollChatTranscriptForLayout,
  sourceListHeight,
  sourceVisibleRowAtPoint,
  studioArtifactIdAtPoint,
  splitterAtPoint,
} from "./ui";
function cellIndexOf(line: string, needle: string): number {
  const index = line.indexOf(needle);
  expect(index).toBeGreaterThanOrEqual(0);
  return displayWidth(line.slice(0, index));
}


describe("notebooklm-tui render", () => {
  test("renders fixture-backed three-pane surface and jobs area", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    const output = renderNotebook(snapshot(state), { width: 110, height: 30 });

    expect(output).toContain("Sources");
    expect(output).toContain("Chat");
    expect(output).toContain("Studio");
    expect(output).toContain("Jobs queued");
    expect(output).toContain("Goal Proof System.md");
    expect(output).toContain("CLAIM BOUNDARY");
    expect(output).toContain("Citations:");
    expect(output).toContain("… ▥ Audio overview");
  });

  test("renders add source and generate modals with expected controls", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);

    openModal(state, "add-source");
    const addOutput = renderNotebook(snapshot(state), { width: 110, height: 30 });
    expect(addOutput).toContain("Add Source");
    expect(addOutput).toContain("file | url | youtube | text | drive | research");
    expect(addOutput).toContain("Fast/Deep");

    openModal(state, "generate");
    const generateOutput = renderNotebook(snapshot(state), { width: 110, height: 30 });
    expect(generateOutput).toContain("自定义音频概览");
    expect(generateOutput).toContain("深度解析");
    expect(generateOutput).toContain("时长");

    openModal(state, "generate", { payload: { kind: "flashcards" } });
    const flashcardOutput = renderNotebook(snapshot(state), { width: 120, height: 32 });
    expect(flashcardOutput).toContain("自定义抽认卡");
    expect(flashcardOutput).toContain("卡片数量");
    expect(flashcardOutput).toContain("标准（默认）");
    expect(flashcardOutput).toContain("中等（默认）");
  });

  test("renders Studio like NotebookLM web cards with empty-state guidance", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [],
    });
    const output = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });

    expect(output).toContain("▥ 音频概览");
    expect(output).toContain("▭ 演示文稿");
    expect(output).toContain("⌘ 思维导图");
    expect(output).toContain("Studio 输出将保存在此处");
    expect(output).toContain("────────────────");

  });
  test("renders official-like Studio artifact rows", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [
        { id: "art-1", kind: "report", title: "memdex 与 notebooklm 的整体关系", status: "ready" },
        { id: "job-1", kind: "report", title: "企业智能体架构方案", status: "failed", error: "VALIDATION_ERROR" },
      ],
    });
    const output = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });

    expect(output).toContain("✓ ◰ memdex 与 notebooklm 的整体");
    expect(output).toContain("✕ ◰ 企业智能体架构方案");
    expect(output).toContain("VALIDATION_ERROR");
    expect(output).not.toContain("Report · ready");
    expect(output).not.toContain("Report · failed");
    expect(output).not.toContain("share: not-loaded");
    expect(output).not.toContain("actions: g generate");
  });

  test("opens artifact detail modal from a Studio artifact row", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [{ id: "art-1", kind: "report", title: "memdex 与 notebooklm 的整体关系", status: "ready" }],
    });
    const layout = computeNotebookLayout({ width: 150, height: 40, paneWidths: { studioWidth: 44 } });
    const output = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });
    const lines = output.split("\n");
    const row = lines.findIndex((line) => line.includes("memdex 与 notebooklm"));

    expect(studioArtifactIdAtPoint(snapshot(state), layout, 105, row)).toBe("art-1");
    openModal(state, "artifact-detail", { targetId: "art-1" });
    const modal = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });
    expect(modal).toContain("Artifact Details");
    expect(modal).toContain("memdex 与 notebooklm 的整体关系");
    expect(modal).toContain("kind: report");
    expect(modal).toContain("status: ready");
    expect(modal).toContain("id: art-1");
  });

  test("renders artifact detail modal content preview", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [{
        id: "art-1",
        kind: "report",
        title: "Report",
        status: "ready",
        previewStatus: "ready",
        preview: "# Report\n\nGenerated content\n\n- key point",
      }],
    });
    openModal(state, "artifact-detail", { targetId: "art-1" });

    const output = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });

    expect(output).toContain("内容预览");
    expect(output).toContain("# Report");
    expect(output).toContain("Generated content");
    expect(output).toContain("- key point");
  });

  test("detects modal close button for artifact detail", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [{ id: "art-1", kind: "report", title: "Report", status: "ready" }],
    });
    openModal(state, "artifact-detail", { targetId: "art-1" });
    const layout = computeNotebookLayout({ width: 150, height: 40, paneWidths: { studioWidth: 44 } });
    const output = renderNotebook(snapshot(state), { width: 150, height: 40, paneWidths: { studioWidth: 44 } });
    const lines = output.split("\n");
    const row = lines.findIndex((line) => line.includes("Artifact Details"));
    const column = cellIndexOf(lines[row], "×");

    expect(modalCloseButtonAtPoint(snapshot(state), layout, column, row)).toBe(true);
  });

  test("renders kind-specific web-style Studio generation sheets", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);

    openModal(state, "generate", { payload: { kind: "report" } });
    const report = renderNotebook(snapshot(state), { width: 140, height: 36 });
    expect(report).toContain("创建报告");
    expect(report).toContain("自制格式");
    expect(report).toContain("简报文档");
    expect(report).toContain("建议的格式");

    openModal(state, "generate", { payload: { kind: "slide-deck" } });
    const slides = renderNotebook(snapshot(state), { width: 140, height: 36 });
    expect(slides).toContain("自定义演示文稿");
    expect(slides).toContain("详细演示文稿");
    expect(slides).toContain("演示用幻灯片");
    expect(slides).toContain("时长");

    openModal(state, "generate", { payload: { kind: "infographic" } });
    const infographic = renderNotebook(snapshot(state), { width: 140, height: 40 });
    expect(infographic).toContain("自定义信息图");
    expect(infographic).toContain("选择屏幕方向");
    expect(infographic).toContain("选择视觉风格");
    expect(infographic).toContain("详细程度");

  });
  test("captures generate modal mouse clicks instead of passing through panes", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    openModal(state, "generate", { payload: { kind: "report" } });
    const layout = computeNotebookLayout({ width: 140, height: 36 });
    const output = renderNotebook(snapshot(state), { width: 140, height: 36 });
    const lines = output.split("\n");
    const formatRow = lines.findIndex((line) => line.includes("自制格式"));
    const submitRow = lines.findIndex((line) => line.includes("[生成]"));

    const studyGuideColumn = cellIndexOf(lines[formatRow], "学习指南") + 2;
    const suggestionRow = lines.findIndex((line) => line.includes("企业智能体架构方案"));
    const suggestionColumn = cellIndexOf(lines[suggestionRow], "企业智能体架构方案") + 2;
    const submitColumn = cellIndexOf(lines[submitRow], "生成") + 2;

    expect(generateModalMouseActionAtPoint(snapshot(state), layout, 2, 2)).toEqual({ type: "consume" });
    expect(generateModalMouseActionAtPoint(snapshot(state), layout, studyGuideColumn, formatRow)).toEqual({ type: "option", key: "format", value: "study-guide" });
    expect(generateModalMouseActionAtPoint(snapshot(state), layout, suggestionColumn, suggestionRow)).toEqual({ type: "prompt-preset", prompt: "企业智能体架构方案" });
    expect(generateModalMouseActionAtPoint(snapshot(state), layout, submitColumn, submitRow)).toEqual({ type: "submit" });
  });

  test("renders notebook picker as filterable card modal", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    openNotebookPicker(state);
    loadNotebookPickerItems(state, [
      { id: "nb-faro", title: "memdex:faro", createdAt: "2026-06-03T01:33:24", sourceCount: 4 },
      { id: "nb-twitter", title: "Twitter Timeline 2026-06-02", createdAt: "2026-06-02T18:36:29", sourceCount: 5 },
    ]);
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });

    expect(output).toContain("Select Notebook");
    expect(output).toContain("search:");
    expect(output).toContain("memdex:faro");
    expect(output).toContain("2026年6月3日 · 4 个来源");
  });

  test("keeps lines fixed to terminal width", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    const output = renderNotebook(snapshot(state), { width: 100, height: 24 });

    for (const line of output.split("\n")) {
      expect(displayWidth(line)).toBe(100);
    }
  });

  test("parses generated Studio artifact id from NotebookLM JSON variants", () => {
    expect(parseGenerateArtifactResult({
      exitCode: 0,
      stdout: JSON.stringify({ artifact: { id: "art-1", title: "Report" } }),
      stderr: "",
      command: { bin: "notebooklm", argv: [], commandPreview: "generate", expectsJson: true },
    })).toEqual({ id: "art-1", title: "Report" });
    expect(parseGenerateArtifactResult({
      exitCode: 0,
      stdout: JSON.stringify({ task_id: "task-1" }),
      stderr: "",
      command: { bin: "notebooklm", argv: [], commandPreview: "generate", expectsJson: true },
    })).toEqual({ id: "task-1", title: "task-1" });
  });

  test("documents OpenTUI Markdown renderable contract", () => {
    expect(openTuiMarkdownContract()).toEqual({
      answerRenderable: "MarkdownRenderable",
      scrollContainer: "ScrollBoxRenderable",
      contentMode: "top-level",
      scrollY: true,
    });
  });

  test("renders markdown preview with citations", () => {
    const lines = renderMarkdownPreview(
      "## Answer\n\nUse **explicit** `-n`.\n\n- preserve citations",
      [{ label: "1", sourceId: "src-1", title: "CLI notes" }],
      { width: 32 },
    );

    expect(lines).toContain("ANSWER");
    expect(lines).toContain("Use explicit -n.");
    expect(lines).toContain("- preserve citations");
    expect(lines).toContain("[1] CLI notes (src-1)");
  });

  test("cleans NotebookLM warning logs before showing assistant errors", () => {
    const stderr = [
      "08:23:00 WARNING [notebooklm.middleware.tracing] [req=abc] rpc failed: chat.ask (TransportServerError)",
      "08:23:00 WARNING [notebooklm._core] [req=abc] chat.ask retry timed out after 30.0s",
    ].join("\n");

    expect(cleanCommandError(stderr)).toBe("chat.ask retry timed out after 30.0s");
  });

  test("does not draw after cleanup destroyed the renderer", () => {
    expect(canDrawTui({ alive: true, rendererDestroyed: false })).toBe(true);
    expect(canDrawTui({ alive: false, rendererDestroyed: false })).toBe(false);
    expect(canDrawTui({ alive: true, rendererDestroyed: true })).toBe(false);
  });

  test("keeps cached notebook switching interactive while background refresh is pending", () => {
    expect(canStartNotebookSwitch({ loadingSwitchInFlight: false })).toBe(true);
    expect(canStartNotebookSwitch({ loadingSwitchInFlight: true })).toBe(false);
    expect(isCurrentNotebookSwitch(3, 3)).toBe(true);
    expect(isCurrentNotebookSwitch(4, 3)).toBe(false);
  });

  test("computes stable responsive layout tracks", () => {
    const layout = computeNotebookLayout({ width: 90, height: 22 });

    expect(layout.sourcesWidth).toBe(28);
    expect(layout.studioWidth).toBe(28);
    expect(layout.chatWidth).toBeGreaterThan(25);
    expect(layout.mainRows).toBe(16);
  });

  test("resizes notebook panes from draggable splitters with adaptive chat width", () => {
    const layout = computeNotebookLayout({ width: 120, height: 30 });

    expect(splitterAtPoint(layout, 1 + layout.sourcesWidth, layout.contentTop)).toBe("sources-chat");
    expect(splitterAtPoint(layout, 2 + layout.sourcesWidth + layout.chatWidth, layout.contentTop)).toBe("chat-studio");

    const widerSources = resizeNotebookPaneWidths(layout, {}, "sources-chat", 42);
    const sourceLayout = computeNotebookLayout({ width: 120, height: 30, paneWidths: widerSources });
    expect(sourceLayout.sourcesWidth).toBe(41);
    expect(sourceLayout.studioWidth).toBe(layout.studioWidth);
    expect(sourceLayout.sourcesWidth + sourceLayout.chatWidth + sourceLayout.studioWidth).toBe(
      layout.sourcesWidth + layout.chatWidth + layout.studioWidth,
    );

    const widerStudio = resizeNotebookPaneWidths(layout, {}, "chat-studio", 86);
    const studioLayout = computeNotebookLayout({ width: 120, height: 30, paneWidths: widerStudio });
    expect(studioLayout.sourcesWidth).toBe(layout.sourcesWidth);
    expect(studioLayout.studioWidth).toBe(32);
    expect(studioLayout.chatWidth).toBeGreaterThanOrEqual(30);
  });

  test("renders repo freshness with a clickable upload affordance", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      diagnostics: {
        authStatus: "ok",
        repoIndex: {
          status: "stale",
          changedPathCount: 2,
          changedPathPreview: ["README.md", "src/index.ts"],
          message: "2 changed paths not uploaded",
          uploadable: true,
        },
      },
    });
    const layout = computeNotebookLayout({ width: 120, height: 30 });
    const output = renderNotebook(snapshot(state), { width: 120, height: 30 });
    const lines = output.split("\n");
    const row = lines.findIndex((line) => line.includes("[upload repo]"));
    const column = lines[row].indexOf("[upload repo]") + 2;

    expect(output).toContain("repo:stale changed:2 [upload repo]");
    expect(output).not.toContain("[refresh repo]");
    expect(repoUploadButtonAtPoint(snapshot(state), layout, column, row)).toBe(true);
  });

  test("hides clean repo freshness from the compact status line", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      diagnostics: {
        authStatus: "ok",
        repoIndex: {
          status: "fresh",
          changedPathCount: 0,
          changedPathPreview: [],
          message: "repo index fresh",
          uploadable: false,
        },
      },
    });
    const output = renderNotebook(snapshot(state), { width: 120, height: 30 });

    expect(output).not.toContain("repo:fresh");
    expect(output).not.toContain("[refresh repo]");
  });

  test("round-trips persisted pane ratios across terminal widths", () => {
    const contentWidth = notebookContentWidthForTerminalWidth(120);
    const wideWidths = paneWidthsFromRatios(contentWidth, { sourcesRatio: 0.35, studioRatio: 0.2 });
    const wideLayout = computeNotebookLayout({ width: 120, height: 30, paneWidths: wideWidths });

    const ratios = paneRatiosFromWidths(contentWidth, {
      sourcesWidth: wideLayout.sourcesWidth,
      studioWidth: wideLayout.studioWidth,
    });
    const narrowWidths = paneWidthsFromRatios(notebookContentWidthForTerminalWidth(90), ratios);
    const narrowLayout = computeNotebookLayout({ width: 90, height: 30, paneWidths: narrowWidths });

    expect(ratios.sourcesRatio).toBeCloseTo(wideLayout.sourcesWidth / contentWidth, 5);
    expect(ratios.studioRatio).toBeCloseTo(wideLayout.studioWidth / contentWidth, 5);
    expect(narrowLayout.chatWidth).toBeGreaterThanOrEqual(30);
  });

  test("uses solid lazygit-like borders instead of ASCII dividers", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    const output = renderNotebook(snapshot(state), { width: 100, height: 24 });

    expect(output).toContain("┌");
    expect(output).toContain("├");
    expect(output).toContain("┬");
    expect(output).toContain("● Sources");
    expect(output).not.toContain("+---");
  });

  test("styles active pane border without changing rendered text", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    const snapshotValue = snapshot(state);
    const plain = renderNotebook(snapshotValue, { width: 100, height: 24 });
    const styled = renderNotebookStyled(snapshotValue, { width: 100, height: 24 });
    const restored = styled.chunks.map((chunk) => chunk.text).join("");

    expect(restored).toBe(plain);
    expect(styled.chunks.some((chunk) => chunk.fg && chunk.text.includes("● Sources"))).toBe(true);
    expect(styled.chunks.some((chunk) => chunk.fg && chunk.text.includes("│"))).toBe(true);
  });

  test("does not leak active pane highlight through modal overlay text", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [{
        id: "art-1",
        kind: "report",
        title: "Memdex 与 NotebookLM TUI 系统技术简报",
        status: "ready",
        previewStatus: "ready",
        preview: "# Memdex 与 NotebookLM TUI 系统技术简报\n\n该系统通过 notebooklm-tui 提供终端预览。",
      }],
    });
    openModal(state, "artifact-detail", { targetId: "art-1" });

    const styled = renderNotebookStyled(snapshot(state), { width: 120, height: 30 });

    expect(styled.chunks.some((chunk) => chunk.fg)).toBe(false);
  });

  test("maps mouse coordinates to panes and source visible rows", () => {
    const layout = computeNotebookLayout({ width: 110, height: 30 });

    expect(paneAtPoint(layout, 4, 4)).toBe("sources");
    expect(paneAtPoint(layout, 50, 4)).toBe("chat-answer");
    expect(paneAtPoint(layout, 90, 4)).toBe("studio");
    expect(paneAtPoint(layout, 10, layout.statusRow)).toBe("jobs");
    expect(sourceVisibleRowAtPoint(layout, layout.contentTop + 3)).toBe(0);
    expect(sourceVisibleRowAtPoint(layout, layout.contentTop + 3 + sourceListHeight(layout))).toBeUndefined();
  });

  test("renders source list by title instead of id", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [
        { id: "source-secret-id", title: "Readable.md", kind: "file", status: "ready", selected: true },
      ],
      artifacts: [],
      jobs: [],
    });
    const output = renderNotebook(snapshot(state), { width: 100, height: 24 });

    expect(output).toContain("Readable.md");
    expect(output).not.toContain("source-secret-id");
  });

  test("renders loading shell before live data arrives", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Loading notebook" },
      loading: true,
    });
    const output = renderNotebook(snapshot(state), { width: 110, height: 24 });

    expect(output).toContain("loading notebook data");
    expect(output).toContain("loading notebook metadata");
  });

  test("renders notebook switch as empty loading state with modal", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    markNotebookSwitching(state, { id: "nb-next", title: "Next Notebook" });
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });

    expect(output).toContain("Loading Notebook");
    expect(output).toContain("Next Notebook");
    expect(output).toContain("metadata, sources, artifacts, chat history");
    expect(output).not.toContain("Goal Proof System.md");
    expect(output).not.toContain("audio running");
    for (const line of output.split("\n")) {
      expect(displayWidth(line)).toBe(120);
    }
  });

  test("renders chat transcript above bottom multiline input", () => {
    const state = createNotebookState(demoFixture as NotebookTuiInput);
    focusPane(state, "chat-input");
    setChatInput(state, "Line 1\nLine 2");
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });
    const lines = output.split("\n");
    const inputLine = lines.findIndex((line) => line.includes("-- input"));

    expect(output).toContain("Assistant");
    expect(output).toContain("CLAIM BOUNDARY");
    expect(output).toContain("╭");
    expect(inputLine).toBeGreaterThan(20);
    expect(lines.slice(inputLine).join("\n")).toContain("> Line 1");
    expect(lines.slice(inputLine).join("\n")).toContain("> Line 2|");
  });

  test("renders user message as right-side unlabeled bubble capped at 80 percent", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });
    setChatInput(state, "x".repeat(140));
    submitChatQuestion(state);
    const rows = chatTranscriptRows(snapshot(state), 100);
    const top = rows.find((line) => line.includes("╭"))?.trim();
    const body = rows.find((line) => line.includes("│"))?.trim();

    expect(top).toBeDefined();
    expect(top).not.toContain("User");
    expect(displayWidth(top ?? "")).toBeLessThanOrEqual(Math.floor((100 - 2) * 0.8));
    expect(body).toContain("│ x");
    for (const line of rows.filter(Boolean)) {
      expect(displayWidth(line)).toBe(100);
    }
  });

  test("renders assistant markdown across the available chat width", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });
    recordChatAnswer(state, {
      question: "wide",
      markdown: "x".repeat(120),
      citations: [],
    });
    const rows = chatTranscriptRows(snapshot(state), 80);
    const assistantBody = rows.find((line) => line.startsWith("  x")) ?? "";

    expect(displayWidth(assistantBody.trimEnd())).toBe(80);
  });

  test("scrolls chat transcript through the UI helper without losing its row renderer", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });
    recordChatAnswer(state, {
      question: "long answer",
      markdown: Array.from({ length: 40 }, (_, index) => `line ${index + 1}`).join("\n"),
      citations: [],
    });
    const layout = computeNotebookLayout({ width: 120, height: 24 });

    scrollChatTranscriptForLayout(state, layout, 3);

    expect(snapshot(state).chat.scroll).toBeGreaterThan(0);
  });

  test("renders stop button while assistant response is pending", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });
    setChatInput(state, "Will stop");
    submitChatQuestion(state);
    const layout = computeNotebookLayout({ width: 120, height: 32 });
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });

    expect(output).toContain("[ stop ]");
    expect(chatStopButtonAtPoint(layout, 88, chatInputStartRow(layout))).toBe(true);
    expect(chatStopButtonAtPoint(layout, 50, chatInputStartRow(layout))).toBe(false);
  });

  test("wraps Chinese assistant markdown without corrupting Studio pane", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      sources: [{ id: "src-1", title: "Plan", kind: "file", status: "ready", selected: true }],
    });
    recordChatAnswer(state, {
      question: "介绍本项目",
      markdown: [
        "## 项目介绍",
        "Fermi 是一个 Channel-native Agent Work Management 平台，用于支持多用户在同一个协作面上共享工作和结果引用，并通过严格权限管理智能体和机器的访问。",
        "- 核心能力：频道、智能体、消息、议题、结果和人工确认入口。",
      ].join("\n\n"),
      citations: [{ label: "1", sourceId: "src-1", title: "Plan" }],
    });
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });

    expect(output).toContain("项目介绍");
    expect(output).toContain("▥ 音频");
    for (const line of output.split("\n")) {
      expect(displayWidth(line)).toBe(120);
    }
  });

  test("keeps notebook picker overlay cell-width fixed with wide characters", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "当前笔记" },
      sources: [{ id: "src-1", title: "中文 Source", kind: "file", status: "ready", selected: true }],
      artifacts: [{ id: "art-1", kind: "report", title: "报告", status: "ready" }],
    });
    openNotebookPicker(state);
    loadNotebookPickerItems(state, [
      {
        id: "nb-wide-1",
        title: "memdex:中文笔记 与 emoji 🤖",
        createdAt: "2026-06-04T08:46:17",
        sourceCount: 151,
      },
      {
        id: "nb-wide-2",
        title: "NotebookLM 来源梳理 📦",
        createdAt: "2026-06-03T01:33:24",
        sourceCount: 4,
        isOwner: false,
      },
    ]);
    const output = renderNotebook(snapshot(state), { width: 120, height: 32 });

    expect(output).toContain("中文笔记");
    expect(output).toContain("来源梳理");
    for (const line of output.split("\n")) {
      expect(displayWidth(line)).toBe(120);
    }

  });
  test("renders failed generated artifact in Studio pane", () => {
    const state = createNotebookState({
      notebook: { id: "nb", title: "Demo notebook" },
      artifacts: [{ id: "job-1", kind: "report", title: "企业智能体架构方案", status: "failed", error: "generation failed" }],
    });
    const output = renderNotebook(snapshot(state), { width: 120, height: 30 });

    expect(output).toContain("✕ ◰ 企业智能体架构方案");
    expect(output).toContain("generation failed");
    expect(output).not.toContain("Report · failed");
  });

  test("maps chat transcript and input rows separately", () => {
    const layout = computeNotebookLayout({ width: 120, height: 32 });
    const chatX = layout.sourcesWidth + 4;
    const inputY = chatInputStartRow(layout);

    expect(paneAtPoint(layout, chatX, layout.contentTop)).toBe("chat-answer");
    expect(paneAtPoint(layout, chatX, inputY)).toBe("chat-input");
    expect(chatTranscriptVisibleRowAtPoint(layout, layout.contentTop)).toBe(0);
    expect(chatTranscriptVisibleRowAtPoint(layout, inputY)).toBeUndefined();
  });
});
