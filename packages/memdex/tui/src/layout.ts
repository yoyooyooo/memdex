export type RenderOptions = {
  width: number;
  height: number;
  paneWidths?: NotebookPaneWidths;
};

export type NotebookLayout = {
  width: number;
  height: number;
  innerWidth: number;
  sourcesWidth: number;
  chatWidth: number;
  studioWidth: number;
  mainRows: number;
  contentTop: number;
  statusRow: number;
  helpRow: number;
};

export type NotebookPaneWidths = {
  sourcesWidth?: number;
  studioWidth?: number;
};

export type NotebookPaneRatios = {
  sourcesRatio?: number;
  studioRatio?: number;
};

export type NotebookSplitter = "sources-chat" | "chat-studio";

const DEFAULT_SOURCES_WIDTH = 28;
const DEFAULT_STUDIO_WIDTH = 28;
const MIN_SOURCES_WIDTH = 18;
const MIN_CHAT_WIDTH = 30;
const MIN_STUDIO_WIDTH = 18;

export function notebookContentWidthForTerminalWidth(width: number): number {
  const normalizedWidth = Math.max(90, width);
  return normalizedWidth - 4;
}

export function paneWidthsFromRatios(
  contentWidth: number,
  ratios: NotebookPaneRatios = {},
): Required<NotebookPaneWidths> {
  return normalizePaneWidths(contentWidth, {
    sourcesWidth: isRatio(ratios.sourcesRatio) ? contentWidth * ratios.sourcesRatio : undefined,
    studioWidth: isRatio(ratios.studioRatio) ? contentWidth * ratios.studioRatio : undefined,
  });
}

export function paneRatiosFromWidths(
  contentWidth: number,
  paneWidths: Required<NotebookPaneWidths>,
): Required<NotebookPaneRatios> {
  const normalized = normalizePaneWidths(contentWidth, paneWidths);
  return {
    sourcesRatio: normalized.sourcesWidth / contentWidth,
    studioRatio: normalized.studioWidth / contentWidth,
  };
}

export function computeNotebookLayout(options: RenderOptions): NotebookLayout {
  const width = Math.max(90, options.width);
  const height = Math.max(22, options.height);
  const innerWidth = width - 2;
  const contentWidth = notebookContentWidthForTerminalWidth(width);
  const paneWidths = normalizePaneWidths(contentWidth, options.paneWidths);
  const sourcesWidth = paneWidths.sourcesWidth;
  const studioWidth = paneWidths.studioWidth;
  const chatWidth = innerWidth - sourcesWidth - studioWidth - 2;
  const mainRows = Math.max(10, height - 6);
  return {
    width,
    height,
    innerWidth,
    sourcesWidth,
    chatWidth,
    studioWidth,
    mainRows,
    contentTop: 2,
    statusRow: mainRows + 3,
    helpRow: mainRows + 4,
  };
}

export function splitterAtPoint(
  layout: NotebookLayout,
  x: number,
  y: number,
): NotebookSplitter | undefined {
  if (!isMainSplitterRow(layout, y)) {
    return undefined;
  }
  const positions = splitterPositions(layout);
  if (x === positions.sourcesChat) {
    return "sources-chat";
  }
  if (x === positions.chatStudio) {
    return "chat-studio";
  }
  return undefined;
}

export function resizeNotebookPaneWidths(
  layout: NotebookLayout,
  paneWidths: NotebookPaneWidths,
  splitter: NotebookSplitter,
  x: number,
): Required<NotebookPaneWidths> {
  if (splitter === "sources-chat") {
    return normalizePaneWidths(layout.sourcesWidth + layout.chatWidth + layout.studioWidth, {
      ...paneWidths,
      sourcesWidth: x - 1,
      studioWidth: layout.studioWidth,
    });
  }
  return normalizePaneWidths(layout.sourcesWidth + layout.chatWidth + layout.studioWidth, {
    ...paneWidths,
    sourcesWidth: layout.sourcesWidth,
    studioWidth: layout.width - 2 - x,
  });
}

function normalizePaneWidths(
  contentWidth: number,
  paneWidths: NotebookPaneWidths = {},
): Required<NotebookPaneWidths> {
  const sourcesMax = Math.max(MIN_SOURCES_WIDTH, contentWidth - MIN_CHAT_WIDTH - MIN_STUDIO_WIDTH);
  const sourcesWidth = clamp(
    Math.round(paneWidths.sourcesWidth ?? DEFAULT_SOURCES_WIDTH),
    MIN_SOURCES_WIDTH,
    sourcesMax,
  );
  const studioMax = Math.max(MIN_STUDIO_WIDTH, contentWidth - sourcesWidth - MIN_CHAT_WIDTH);
  const studioWidth = clamp(
    Math.round(paneWidths.studioWidth ?? DEFAULT_STUDIO_WIDTH),
    MIN_STUDIO_WIDTH,
    studioMax,
  );
  return { sourcesWidth, studioWidth };
}

function splitterPositions(layout: NotebookLayout): { sourcesChat: number; chatStudio: number } {
  return {
    sourcesChat: 1 + layout.sourcesWidth,
    chatStudio: 2 + layout.sourcesWidth + layout.chatWidth,
  };
}

function isMainSplitterRow(layout: NotebookLayout, y: number): boolean {
  return y === 1
    || y === layout.mainRows + 2
    || (y >= layout.contentTop && y < layout.contentTop + layout.mainRows);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isRatio(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
