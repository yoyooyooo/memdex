import { chatLines, chatStopButtonRange, chatTranscriptHeightForRows, chatTranscriptRows } from "./chat-render";
import {
  computeNotebookLayout,
  type NotebookLayout,
  type RenderOptions,
} from "./layout";
import {
  renderNotebookPickerModal,
} from "./notebook-picker-render";
import type { NotebookTuiSnapshot, Pane } from "./state";
import { shouldOfferRepoUpload } from "./repo-index";
import { studioActionKindAtPoint, studioArtifactIdAtPoint, studioLines } from "./studio-render";
import { draftFromPayload, studioActionForKind, type GenerateModalMouseAction, type GenerateModalOptionKey, type StudioGenerateDraft } from "./studio-artifacts";
import { displayWidth, truncateCells } from "./terminal-width";
export { studioActionKindAtPoint, studioArtifactIdAtPoint } from "./studio-render";

const SOURCE_LIST_START_ROW = 3;

export function renderNotebook(snapshotValue: NotebookTuiSnapshot, options: RenderOptions): string {
  const layout = computeNotebookLayout(options);
  const sourceRows = sourceLines(snapshotValue, layout.sourcesWidth, layout.mainRows);
  const chatRows = chatLines(snapshotValue, layout.chatWidth, layout.mainRows);
  const studioRows = studioLines(snapshotValue, layout.studioWidth, layout.mainRows);
  const lines: string[] = [];
  const cache = snapshotValue.diagnostics.cacheStatus ? ` cache:${snapshotValue.diagnostics.cacheStatus}` : "";
  const title = `notebook: ${snapshotValue.notebook.title} (${snapshotValue.notebook.id}) profile: ${snapshotValue.diagnostics.profile ?? "default"}${cache}`;

  lines.push(titledBorder("top", title, layout.innerWidth));
  lines.push(splitBorder("top", layout, snapshotValue));
  for (let index = 0; index < layout.mainRows; index += 1) {
    lines.push(splitLine(sourceRows[index], chatRows[index], studioRows[index], layout));
  }
  lines.push(splitBorder("bottom", layout));
  lines.push(fullLine(jobStatusLine(snapshotValue), layout.innerWidth));
  lines.push(fullLine(helpLine(snapshotValue), layout.innerWidth));
  lines.push(titledBorder("bottom", "", layout.innerWidth));

  if (snapshotValue.modal) {
    if (snapshotValue.modal.kind === "notebook-picker") {
      drawNotebookPickerModal(lines, layout, snapshotValue);
    } else {
      drawModal(lines, layout, modalLines(snapshotValue));
    }
  }

  return lines.slice(0, layout.height).join("\n");
}

export function paneAtPoint(
  layout: NotebookLayout,
  x: number,
  y: number,
): Pane | undefined {
  if (y === layout.statusRow || y === layout.helpRow) {
    return "jobs";
  }
  if (y < layout.contentTop || y >= layout.contentTop + layout.mainRows) {
    return undefined;
  }
  if (x <= 0 || x >= layout.width - 1) {
    return undefined;
  }
  const sourceEnd = 1 + layout.sourcesWidth;
  const chatStart = sourceEnd + 1;
  const chatEnd = chatStart + layout.chatWidth;
  const studioStart = chatEnd + 1;
  if (x <= sourceEnd) {
    return "sources";
  }
  if (x >= chatStart && x <= chatEnd) {
    return y >= chatInputStartRow(layout) ? "chat-input" : "chat-answer";
  }
  if (x >= studioStart) {
    return "studio";
  }
  return undefined;
}


export function currentNotebookTitleAtPoint(
  layout: NotebookLayout,
  x: number,
  y: number,
): boolean {
  return y === 0 && x > 0 && x < layout.width - 1;
}

export function sourceVisibleRowAtPoint(
  layout: NotebookLayout,
  y: number,
): number | undefined {
  const row = y - layout.contentTop - SOURCE_LIST_START_ROW;
  if (row < 0 || row >= sourceListHeight(layout)) {
    return undefined;
  }
  return row;
}

export function sourceListHeight(layout: NotebookLayout): number {
  return Math.max(1, layout.mainRows - SOURCE_LIST_START_ROW - 1);
}

export function chatTranscriptHeight(layout: NotebookLayout): number {
  return chatTranscriptHeightForRows(layout.mainRows);
}

export function chatInputStartRow(layout: NotebookLayout): number {
  return layout.contentTop + chatTranscriptHeight(layout);
}

export function chatTranscriptVisibleRowAtPoint(
  layout: NotebookLayout,
  y: number,
): number | undefined {
  const row = y - layout.contentTop;
  if (row < 0 || row >= chatTranscriptHeight(layout)) {
    return undefined;
  }
  return row;
}

export function chatStopButtonAtPoint(
  layout: NotebookLayout,
  x: number,
  y: number,
): boolean {
  if (y !== chatInputStartRow(layout)) {
    return false;
  }
  const sourceEnd = 1 + layout.sourcesWidth;
  const chatStart = sourceEnd + 1;
  const relativeX = x - chatStart;
  const range = chatStopButtonRange(layout.chatWidth);
  return relativeX >= range.start && relativeX <= range.end;
}

export function repoUploadButtonAtPoint(
  snapshotValue: NotebookTuiSnapshot,
  layout: NotebookLayout,
  x: number,
  y: number,
): boolean {
  if (y !== layout.statusRow || !shouldOfferRepoUpload(snapshotValue.diagnostics.repoIndex)) {
    return false;
  }
  const line = jobStatusLine(snapshotValue);
  const marker = "[upload repo]";
  const index = line.indexOf(marker);
  if (index < 0) {
    return false;
  }
  const start = 1 + index;
  return x >= start && x < start + marker.length;
}

export function generateModalMouseActionAtPoint(
  snapshotValue: NotebookTuiSnapshot,
  layout: NotebookLayout,
  x: number,
  y: number,
): GenerateModalMouseAction | undefined {
  if (snapshotValue.modal?.kind !== "generate") {
    return undefined;
  }
  const content = generateModalLines(snapshotValue);
  const frame = modalFrame(layout, content.length);
  if (x < frame.left || x >= frame.left + frame.width || y < frame.top || y >= frame.top + frame.height) {
    return { type: "consume" };
  }
  const contentRow = y - frame.top - 1;
  if (contentRow < 0 || contentRow >= content.length) {
    return { type: "consume" };
  }
  if (contentRow === 0 && x >= frame.left + frame.width - 6) {
    return { type: "close" };
  }
  const contentX = x - frame.left - 1;
  if (content[contentRow]?.includes("[生成]") && chipAtCell(content[contentRow], contentX)?.label === "生成") {
    return { type: "submit" };
  }
  return generateModalRowAction(draftFromPayload(snapshotValue.modal.payload), contentRow, content[contentRow] ?? "", contentX);
}


export function modalCloseButtonAtPoint(
  snapshotValue: NotebookTuiSnapshot,
  layout: NotebookLayout,
  x: number,
  y: number,
): boolean {
  if (!snapshotValue.modal) {
    return false;
  }
  const content = modalLines(snapshotValue);
  const frame = modalFrame(layout, content.length);
  if (y !== frame.top + 1) {
    return false;
  }
  const rawIndex = content[0]?.indexOf("×") ?? -1;
  if (rawIndex < 0) {
    return false;
  }
  const closeIndex = displayWidth(content[0].slice(0, rawIndex));
  const closeX = frame.left + 1 + closeIndex;
  return x >= closeX - 2 && x <= closeX + 2;
}

function sourceLines(snapshotValue: NotebookTuiSnapshot, width: number, height: number): string[] {
  const visibleHeight = Math.max(1, height - SOURCE_LIST_START_ROW - 1);
  const visibleSources = snapshotValue.sources.slice(
    snapshotValue.sourceScroll,
    snapshotValue.sourceScroll + visibleHeight,
  );
  const end = Math.min(snapshotValue.sources.length, snapshotValue.sourceScroll + visibleHeight);
  const rows = [
    fit("a add  Space toggle  A all", width),
    fit(`selected ${snapshotValue.selectedCount}/${snapshotValue.sources.length}`, width),
    snapshotValue.loading
      ? fit("loading notebook data...", width)
      : fit(`showing ${snapshotValue.sources.length === 0 ? 0 : snapshotValue.sourceScroll + 1}-${end}`, width),
    ...visibleSources.map((source) => fit(
      `${source.active ? ">" : " "} [${source.selected ? "x" : " "}] ${source.title}`,
      width,
    )),
    fit("mouse: click focus, wheel scroll", width),
  ];
  return padRows(rows, width, height);
}

function jobStatusLine(snapshotValue: NotebookTuiSnapshot): string {
  const counts = snapshotValue.jobCounts;
  const lastError = snapshotValue.diagnostics.lastError ? ` error: ${snapshotValue.diagnostics.lastError}` : "";
  const latestJob = snapshotValue.jobs.at(-1);
  const latest = latestJob ? ` latest: ${latestJob.status} ${latestJob.commandPreview}` : " latest: none";
  const repo = repoIndexStatusText(snapshotValue);
  const jobs = `Jobs queued:${counts.queued} running:${counts.running} ready:${counts.ready} failed:${counts.failed}${latest}${lastError}`;
  return repo ? `${repo} | ${jobs}` : jobs;
}

function repoIndexStatusText(snapshotValue: NotebookTuiSnapshot): string {
  const repoIndex = snapshotValue.diagnostics.repoIndex;
  if (!repoIndex || repoIndex.status === "fresh" || repoIndex.status === "uploaded" || repoIndex.status === "unknown" || repoIndex.status === "not-initialized") {
    return "";
  }
  const changed = repoIndex.changedPathCount ? ` changed:${repoIndex.changedPathCount}` : "";
  const upload = shouldOfferRepoUpload(repoIndex) ? " [upload repo]" : "";
  return `repo:${repoIndex.status}${changed}${upload}`;
}

function helpLine(snapshotValue: NotebookTuiSnapshot): string {
  const focus = snapshotValue.focus;
  if (snapshotValue.chat.isAsking && (focus === "chat-input" || focus === "chat-answer")) {
    return `focus: ${focus} | Esc stop | click [ stop ] | Tab focus | Ctrl-C quit`;
  }
  if (focus === "chat-input") {
    return "focus: chat-input | Enter send | Shift/Option+Enter newline | Tab focus | Ctrl-C quit";
  }
  if (focus === "chat-answer") {
    return "focus: chat | j/k scroll | Enter input/send | Tab focus | q quit";
  }
  return `focus: ${focus} | Tab focus | Ctrl-R refresh repo | u upload repo | j/k move | Space toggle source | a add | g generate | Esc close | q quit`;
}

function modalLines(snapshotValue: NotebookTuiSnapshot): string[] {
  const kind = snapshotValue.modal?.kind;
  if (kind === "add-source") {
    return [
      "Add Source",
      "file | url | youtube | text | drive | research",
      "Research: Web/Drive + Fast/Deep + import-all/cited-only",
    ];
  }
  if (kind === "generate") {
    return generateModalLines(snapshotValue);
  }
  if (kind === "artifact-detail") {
    return artifactDetailModalLines(snapshotValue);
  }
  if (kind === "confirm-delete") {
    return ["Confirm", `target: ${snapshotValue.modal?.targetId ?? "unknown"}`, "Enter confirms, Esc cancels"];
  }
  if (kind === "loading-notebook") {
    return [
      "Loading Notebook",
      snapshotValue.modal?.payload?.title ?? snapshotValue.notebook.title,
      "metadata, sources, artifacts, chat history...",
    ];
  }
  return [kind ?? "Modal"];
}

function artifactDetailModalLines(snapshotValue: NotebookTuiSnapshot): string[] {
  const artifact = snapshotValue.artifacts.find((candidate) => candidate.id === snapshotValue.modal?.targetId);
  if (!artifact) {
    return ["Artifact Details", "missing artifact", `id: ${snapshotValue.modal?.targetId ?? "unknown"}`, "", "Esc 关闭"];
  }
  return [
    "Artifact Details                                               ×",
    "",
    artifact.title,
    `kind: ${artifact.kind}`,
    `status: ${artifact.status}`,
    `id: ${artifact.id}`,
    ...(artifact.error ? ["", `error: ${artifact.error}`] : []),
    "",
    ...artifactPreviewLines(artifact),
    "",
    "Esc 关闭",
  ];
}

function artifactPreviewLines(artifact: NotebookTuiSnapshot["artifacts"][number]): string[] {
  if (artifact.previewStatus === "loading") {
    return ["内容预览", "正在加载 artifact 内容..."];
  }
  if (artifact.previewStatus === "unsupported") {
    return ["内容预览", "此 artifact 类型暂不支持终端内嵌预览。"];
  }
  if (artifact.previewStatus === "failed") {
    return ["内容预览", `加载失败: ${artifact.previewError ?? "unknown"}`];
  }
  if (!artifact.preview) {
    return ["内容预览", "尚未加载内容。"];
  }
  return [
    "内容预览",
    ...artifact.preview.split(/\r?\n/).slice(0, 16).map((line) => truncateCells(line || " ", 110)),
  ];
}

function generateModalLines(snapshotValue: NotebookTuiSnapshot): string[] {
  const draft = draftFromPayload(snapshotValue.modal?.payload);
  const action = studioActionForKind(draft.kind);
  const lines = [`${action.icon} ${generateTitle(draft.kind)}                                               ×`, ""];
  if (draft.kind === "report") {
    lines.push(
      "格式",
      cardLine([
        optionLabel(draft.format, "custom", "自制格式"),
        optionLabel(draft.format, "briefing-doc", "简报文档"),
        optionLabel(draft.format, "study-guide", "学习指南"),
        optionLabel(draft.format, "blog-post", "博文"),
      ]),
      "✦ 建议的格式",
      cardLine(["行业竞争分析报告", "企业智能体架构方案", "核心概念术语解析", "个人知识库实践指南"]),
    );
  } else if (draft.kind === "slide-deck") {
    lines.push(
      "格式",
      cardLine([optionLabel(draft.format, "detailed", "详细演示文稿"), optionLabel(draft.format, "presenter", "演示用幻灯片")]),
      "选择语言                 时长",
      `中文（简体）             ${segmented([optionLabel(draft.length, "short", "短"), optionLabel(draft.length, "default", "默认")])}`,
    );
  } else if (draft.kind === "flashcards") {
    lines.push(
      "卡片数量                          难度等级",
      `${segmented([optionLabel(draft.quantity, "fewer", "更少"), optionLabel(draft.quantity, "standard", "标准（默认）"), optionLabel(draft.quantity, "more", "更多")])}        ${segmented([optionLabel(draft.difficulty, "easy", "简单"), optionLabel(draft.difficulty, "medium", "中等（默认）"), optionLabel(draft.difficulty, "hard", "困难")])}`,
    );
  } else if (draft.kind === "quiz") {
    lines.push(
      "题目数量                          难度等级",
      `${segmented([optionLabel(draft.quantity, "fewer", "更少"), optionLabel(draft.quantity, "standard", "标准（默认）"), optionLabel(draft.quantity, "more", "更多")])}        ${segmented([optionLabel(draft.difficulty, "easy", "简单"), optionLabel(draft.difficulty, "medium", "中等（默认）"), optionLabel(draft.difficulty, "hard", "困难")])}`,
    );
  } else if (draft.kind === "infographic") {
    lines.push(
      "选择语言                 选择屏幕方向",
      `中文（简体）             ${segmented([optionLabel(draft.orientation, "landscape", "横向"), optionLabel(draft.orientation, "portrait", "纵向"), optionLabel(draft.orientation, "square", "方形")])}`,
      "选择视觉风格",
      segmented([optionLabel(draft.style, "auto", "自动选择"), optionLabel(draft.style, "kawaii", "可爱"), optionLabel(draft.style, "clay", "泥塑风"), optionLabel(draft.style, "sketch-note", "手绘笔记"), optionLabel(draft.style, "anime", "动漫"), optionLabel(draft.style, "editorial", "编辑风")]),
      "详细程度",
      segmented([optionLabel(draft.detail, "concise", "简短"), optionLabel(draft.detail, "standard", "标准"), optionLabel(draft.detail, "detailed", "详细 BETA 版")]),
    );
  } else if (draft.kind === "data-table") {
    lines.push("选择语言", "中文（简体）");
  } else if (draft.kind === "audio") {
    lines.push("格式", segmented([optionLabel(draft.format, "deep-dive", "深度解析"), optionLabel(draft.format, "brief", "简短"), optionLabel(draft.format, "critique", "批判"), optionLabel(draft.format, "debate", "辩论")]), "时长", segmented([optionLabel(draft.length, "short", "短"), optionLabel(draft.length, "default", "默认"), optionLabel(draft.length, "long", "长")]));
  } else if (draft.kind === "video") {
    lines.push("格式", segmented([optionLabel(draft.format, "explainer", "解释器"), optionLabel(draft.format, "brief", "简短"), optionLabel(draft.format, "cinematic", "电影感")]), "视觉风格", segmented([optionLabel(draft.style, "auto", "自动"), optionLabel(draft.style, "whiteboard", "白板"), optionLabel(draft.style, "kawaii", "可爱"), optionLabel(draft.style, "anime", "动漫")]));
  } else if (draft.kind === "mind-map") {
    lines.push("说明", "围绕资料自动创建可探索的主题结构。可输入自定义说明。");
  }
  lines.push(
    "",
    promptLabel(draft.kind),
    promptBox(draft),
    "",
    "快捷键：f 格式  l 时长  q 数量  d 难度/详细度  o 方向  s 风格  a 来源范围  Enter 生成  Esc 关闭",
    "                                                                  [生成]",
  );
  return lines;
}

function generateTitle(kind: string): string {
  if (kind === "data-table") return "自定义数据表格";
  if (kind === "flashcards") return "自定义抽认卡";
  if (kind === "report") return "创建报告";
  if (kind === "slide-deck") return "自定义演示文稿";
  if (kind === "infographic") return "自定义信息图";
  if (kind === "quiz") return "自定义测验";
  if (kind === "audio") return "自定义音频概览";
  if (kind === "video") return "自定义视频概览";
  return "自定义思维导图";
}

function promptLabel(kind: string): string {
  if (kind === "flashcards") return "主题应该是什么？";
  if (kind === "infographic") return "描述您要创建的信息图";
  return `请描述您要创建的${studioActionForKind(kind).label}`;
}

function promptBox(draft: StudioGenerateDraft): string {
  const placeholder = draft.prompt || promptPlaceholder(draft.kind);
  return `╭─ ${truncateCells(placeholder, 104)}`;
}

function promptPlaceholder(kind: string): string {
  if (kind === "data-table") return "示例提示：创建一个表格，列出这些研究论文的主要发现，包括标题、作者和主要结果列";
  if (kind === "flashcards") return "示例提示：抽认卡必须专注于一个特定主题，并让正面内容简短易记";
  if (kind === "slide-deck") return "添加一份概略提纲，或指定受众、风格和重点。";
  if (kind === "infographic") return "指定风格、颜色或侧重点：使用蓝色主题，并强调 3 个关键统计数据。";
  return "添加结构、受众、风格或重点。";
}

function cardLine(values: string[]): string {
  return values.map((value) => `[${value}]`).join("  ");
}

function segmented(values: string[]): string {
  return values.map((value) => `[${value}]`).join("");
}

function optionLabel(current: string | undefined, value: string, label: string): string {
  return current === value ? `✓ ${label}` : label;
}

function generateModalRowAction(
  draft: StudioGenerateDraft,
  contentRow: number,
  line: string,
  contentX: number,
): GenerateModalMouseAction {
  const chip = chipAtCell(line, contentX);
  if (!chip) {
    return { type: "consume" };
  }
  const label = normalizeChipLabel(chip.label);
  if (draft.kind === "report") {
    if (contentRow === 3) {
      return optionAction("format", label, {
        "自制格式": "custom",
        "简报文档": "briefing-doc",
        "学习指南": "study-guide",
        "博文": "blog-post",
      });
    }
    if (contentRow === 5) {
      return { type: "prompt-preset", prompt: label };
    }
  }
  if (draft.kind === "slide-deck") {
    if (contentRow === 3) {
      return optionAction("format", label, { "详细演示文稿": "detailed", "演示用幻灯片": "presenter" });
    }
    if (contentRow === 5) {
      return optionAction("length", label, { "短": "short", "默认": "default" });
    }
  }
  if (draft.kind === "flashcards" || draft.kind === "quiz") {
    if (["更少", "标准（默认）", "更多"].includes(label)) {
      return optionAction("quantity", label, { "更少": "fewer", "标准（默认）": "standard", "更多": "more" });
    }
    if (["简单", "中等（默认）", "困难"].includes(label)) {
      return optionAction("difficulty", label, { "简单": "easy", "中等（默认）": "medium", "困难": "hard" });
    }
  }
  if (draft.kind === "infographic") {
    if (contentRow === 3) {
      return optionAction("orientation", label, { "横向": "landscape", "纵向": "portrait", "方形": "square" });
    }
    if (contentRow === 5) {
      return optionAction("style", label, { "自动选择": "auto", "可爱": "kawaii", "泥塑风": "clay", "手绘笔记": "sketch-note", "动漫": "anime", "编辑风": "editorial" });
    }
    if (contentRow === 7) {
      return optionAction("detail", label, { "简短": "concise", "标准": "standard", "详细 BETA 版": "detailed" });
    }
  }
  if (draft.kind === "audio") {
    if (contentRow === 3) {
      return optionAction("format", label, { "深度解析": "deep-dive", "简短": "brief", "批判": "critique", "辩论": "debate" });
    }
    if (contentRow === 5) {
      return optionAction("length", label, { "短": "short", "默认": "default", "长": "long" });
    }
  }
  if (draft.kind === "video") {
    if (contentRow === 3) {
      return optionAction("format", label, { "解释器": "explainer", "简短": "brief", "电影感": "cinematic" });
    }
    if (contentRow === 5) {
      return optionAction("style", label, { "自动": "auto", "白板": "whiteboard", "可爱": "kawaii", "动漫": "anime" });
    }
  }
  return { type: "consume" };
}

function optionAction(
  key: GenerateModalOptionKey,
  label: string,
  values: Record<string, string>,
): GenerateModalMouseAction {
  const value = values[label];
  return value ? { type: "option", key, value } : { type: "consume" };
}

function normalizeChipLabel(label: string): string {
  return label.replace(/^✓\s*/, "").trim();
}

function chipAtCell(line: string, targetCell: number): { label: string } | undefined {
  let cell = 0;
  let inChip = false;
  let chipStart = 0;
  let label = "";
  for (const char of line) {
    const width = displayWidth(char);
    if (char === "[") {
      inChip = true;
      chipStart = cell;
      label = "";
    } else if (char === "]" && inChip) {
      const chipEnd = cell + width;
      if (targetCell >= chipStart && targetCell < chipEnd) {
        return { label };
      }
      inChip = false;
    } else if (inChip) {
      label += char;
    }
    cell += width;
  }
  return undefined;
}

function modalFrame(layout: NotebookLayout, contentHeight: number): { left: number; top: number; width: number; height: number } {
  const preferred = Math.max(72, Math.floor(layout.innerWidth * 0.92));
  const width = Math.min(layout.innerWidth - 4, preferred);
  return {
    left: Math.floor((layout.width - width) / 2),
    top: 4,
    width,
    height: contentHeight + 2,
  };
}

function drawModal(lines: string[], layout: NotebookLayout, content: string[]): void {
  const frame = modalFrame(layout, content.length);
  const box = [
    `╭${"─".repeat(frame.width - 2)}╮`,
    ...content.map((line) => `│${fit(line, frame.width - 2)}│`),
    `╰${"─".repeat(frame.width - 2)}╯`,
  ];
  for (const [index, line] of box.entries()) {
    const target = frame.top + index;
    if (target >= lines.length) {
      break;
    }
    lines[target] = spliceFixed(lines[target], frame.left, line);
  }
}

function drawNotebookPickerModal(
  lines: string[],
  layout: NotebookLayout,
  snapshotValue: NotebookTuiSnapshot,
): void {
  const modal = renderNotebookPickerModal(snapshotValue.notebookPicker, layout.width, layout.height);
  for (const [index, line] of modal.lines.entries()) {
    const target = modal.layout.top + index;
    if (target >= lines.length) {
      break;
    }
    lines[target] = spliceFixed(lines[target], modal.layout.left, line);
  }
}

function splitBorder(
  position: "top" | "bottom",
  layout: NotebookLayout,
  snapshotValue?: NotebookTuiSnapshot,
): string {
  const left = position === "top" && snapshotValue
    ? titleSegment(panelTitle("Sources", snapshotValue.focus === "sources"), layout.sourcesWidth)
    : "─".repeat(layout.sourcesWidth);
  const middle = position === "top" && snapshotValue
    ? titleSegment(panelTitle("Chat", snapshotValue.focus === "chat-answer" || snapshotValue.focus === "chat-input"), layout.chatWidth)
    : "─".repeat(layout.chatWidth);
  const right = position === "top" && snapshotValue
    ? titleSegment(panelTitle("Studio", snapshotValue.focus === "studio"), layout.studioWidth)
    : "─".repeat(layout.studioWidth);
  return position === "top"
    ? `├${left}┬${middle}┬${right}┤`
    : `├${left}┴${middle}┴${right}┤`;
}

function splitLine(left: string, middle: string, right: string, layout: NotebookLayout): string {
  return `│${fit(left, layout.sourcesWidth)}│${fit(middle, layout.chatWidth)}│${fit(right, layout.studioWidth)}│`;
}

function titledBorder(position: "top" | "bottom", title: string, width: number): string {
  if (position === "bottom") {
    return `└${"─".repeat(width)}┘`;
  }
  const trimmed = ` ${title} `;
  const label = displayWidth(trimmed) > width ? `${truncateCells(trimmed, width - 3)}...` : trimmed;
  return `┌${label}${"─".repeat(Math.max(0, width - displayWidth(label)))}┐`;
}

function fullLine(value: string, width: number): string {
  return `│${fit(value, width)}│`;
}

function panelTitle(title: string, focused: boolean): string {
  return `${focused ? "●" : "○"} ${title}`;
}

function titleSegment(title: string, width: number): string {
  const value = `─ ${title} `;
  return displayWidth(value) >= width
    ? truncateCells(value, width)
    : `${value}${"─".repeat(width - displayWidth(value))}`;
}

function padRows(rows: string[], width: number, height: number): string[] {
  const padded = rows.slice(0, height).map((row) => fit(row, width));
  while (padded.length < height) {
    padded.push(" ".repeat(width));
  }
  return padded;
}

function fit(value: string, width: number): string {
  const cells = displayWidth(value);
  if (cells === width) {
    return value;
  }
  if (cells > width) {
    return `${truncateCells(value, Math.max(0, width - 3))}...`;
  }
  return `${value}${" ".repeat(width - cells)}`;
}

function spliceFixed(target: string, start: number, insert: string): string {
  const targetWidth = displayWidth(target);
  const insertWidth = displayWidth(insert);
  const left = padCells(truncateCells(target, start), start);
  const right = dropCells(target, start + insertWidth);
  return fixedCells(`${left}${insert}${right}`, targetWidth);
}

function dropCells(value: string, cells: number): string {
  let used = 0;
  let output = "";
  for (const char of value) {
    const width = displayWidth(char);
    if (used + width <= cells) {
      used += width;
      continue;
    }
    if (used < cells) {
      output += " ".repeat(used + width - cells);
      used += width;
      continue;
    }
    output += char;
    used += width;
  }
  return output;
}

function fixedCells(value: string, width: number): string {
  return padCells(truncateCells(value, width), width);
}

function padCells(value: string, width: number): string {
  return `${value}${" ".repeat(Math.max(0, width - displayWidth(value)))}`;
}
