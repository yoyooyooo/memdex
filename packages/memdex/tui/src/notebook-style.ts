import {
  StyledText,
  brightYellow,
  type TextChunk,
} from "@opentui/core";
import { computeNotebookLayout, type NotebookLayout, type RenderOptions } from "./layout";
import { renderNotebook } from "./notebook-screen";
import type { NotebookTuiSnapshot, Pane } from "./state";
import { displayWidth } from "./terminal-width";

export function renderNotebookStyled(
  snapshotValue: NotebookTuiSnapshot,
  options: RenderOptions,
): StyledText {
  const plain = renderNotebook(snapshotValue, options);
  const layout = computeNotebookLayout(options);
  const rangesByLine = snapshotValue.modal ? new Map<number, LineRange[]>() : activePaneRanges(snapshotValue.focus, layout);
  const chunks: TextChunk[] = [];
  const lines = plain.split("\n");

  for (const [lineIndex, line] of lines.entries()) {
    appendStyledLine(chunks, line, rangesByLine.get(lineIndex) ?? []);
    if (lineIndex < lines.length - 1) {
      chunks.push(plainChunk("\n"));
    }
  }

  return new StyledText(chunks);
}

type LineRange = {
  start: number;
  end: number;
};

function activePaneRanges(pane: Pane, layout: NotebookLayout): Map<number, LineRange[]> {
  const ranges = new Map<number, LineRange[]>();
  if (pane === "jobs") {
    addRange(ranges, layout.mainRows + 2, 0, layout.width - 1);
    addRange(ranges, layout.statusRow, 0, layout.width - 1);
    addRange(ranges, layout.helpRow, 0, layout.width - 1);
    addRange(ranges, layout.helpRow + 1, 0, layout.width - 1);
    return ranges;
  }

  const sourceLeft = 0;
  const sourceRight = layout.sourcesWidth + 1;
  const chatLeft = sourceRight;
  const chatRight = chatLeft + layout.chatWidth + 1;
  const studioLeft = chatRight;
  const studioRight = layout.width - 1;
  const [left, right] = pane === "sources"
    ? [sourceLeft, sourceRight]
    : pane === "studio"
      ? [studioLeft, studioRight]
      : [chatLeft, chatRight];

  addRange(ranges, 1, left, right);
  addRange(ranges, layout.mainRows + 2, left, right);
  for (let line = layout.contentTop; line < layout.contentTop + layout.mainRows; line += 1) {
    addRange(ranges, line, left, left);
    addRange(ranges, line, right, right);
  }

  return ranges;
}

function addRange(
  ranges: Map<number, LineRange[]>,
  line: number,
  start: number,
  end: number,
): void {
  const next = ranges.get(line) ?? [];
  next.push({ start, end });
  ranges.set(line, next);
}

function appendStyledLine(chunks: TextChunk[], line: string, ranges: LineRange[]): void {
  if (ranges.length === 0) {
    chunks.push(plainChunk(line));
    return;
  }

  let cell = 0;
  let text = "";
  let current: boolean | undefined;
  for (const char of line) {
    const width = displayWidth(char);
    const active = cellIsInRanges(cell, Math.max(cell, cell + width - 1), ranges);
    if (current === undefined) {
      current = active;
    }
    if (active === current) {
      text += char;
      cell += width;
      continue;
    }
    chunks.push(current ? brightYellow(text) : plainChunk(text));
    text = char;
    current = active;
    cell += width;
  }
  if (text) {
    chunks.push(current ? brightYellow(text) : plainChunk(text));
  }
}

function cellIsInRanges(start: number, end: number, ranges: LineRange[]): boolean {
  return ranges.some((range) => start <= range.end && end >= range.start);
}

function plainChunk(text: string): TextChunk {
  return {
    __isChunk: true,
    text,
  };
}
