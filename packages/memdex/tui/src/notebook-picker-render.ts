import {
  filteredNotebookItems,
  notebookPickerDate,
  notebookPickerSourceText,
  truncateNotebookTitle,
  type NotebookListItem,
  type NotebookPickerState,
} from "./notebook-picker";
import { displayWidth, truncateCells } from "./terminal-width";

export type NotebookPickerLayout = {
  left: number;
  top: number;
  width: number;
  height: number;
  cardWidth: number;
  cardHeight: number;
  columns: number;
  listTop: number;
  visibleRows: number;
};

const CARD_HEIGHT = 6;
const CARD_GAP = 2;

export function computeNotebookPickerLayout(width: number, height: number): NotebookPickerLayout {
  const modalWidth = Math.min(
    Math.floor(width * 0.8),
    Math.max(Math.max(58, Math.floor(width * 0.5)), Math.floor(width * 0.7)),
  );
  const modalHeight = Math.min(
    Math.floor(height * 0.8),
    Math.max(Math.max(16, Math.floor(height * 0.5)), Math.floor(height * 0.7)),
  );
  const innerWidth = modalWidth - 2;
  const columns = innerWidth >= 72 ? 2 : 1;
  const cardWidth = columns === 2
    ? Math.floor((innerWidth - CARD_GAP) / 2)
    : innerWidth;
  const listTop = 5;
  const visibleRows = Math.max(1, Math.floor((modalHeight - listTop - 1) / CARD_HEIGHT));
  return {
    left: Math.floor((width - modalWidth) / 2),
    top: Math.floor((height - modalHeight) / 2),
    width: modalWidth,
    height: modalHeight,
    cardWidth,
    cardHeight: CARD_HEIGHT,
    columns,
    listTop,
    visibleRows,
  };
}

export function notebookPickerVisibleCount(layout: NotebookPickerLayout): number {
  return layout.visibleRows * layout.columns;
}

export function notebookPickerIndexAtPoint(
  layout: NotebookPickerLayout,
  picker: NotebookPickerState,
  x: number,
  y: number,
): number | undefined {
  const relX = x - layout.left - 1;
  const relY = y - layout.top - layout.listTop;
  if (relX < 0 || relY < 0) {
    return undefined;
  }
  const row = Math.floor(relY / layout.cardHeight);
  const colStride = layout.cardWidth + CARD_GAP;
  const col = Math.floor(relX / colStride);
  if (row < 0 || row >= layout.visibleRows || col < 0 || col >= layout.columns) {
    return undefined;
  }
  if (relX - col * colStride >= layout.cardWidth) {
    return undefined;
  }
  const index = picker.scroll + row * layout.columns + col;
  return index < filteredNotebookItems(picker).length ? index : undefined;
}

export function renderNotebookPickerModal(
  picker: NotebookPickerState,
  width: number,
  height: number,
): { lines: string[]; layout: NotebookPickerLayout } {
  const layout = computeNotebookPickerLayout(width, height);
  const innerWidth = layout.width - 2;
  const lines = [
    `╭${titleLine("Select Notebook", innerWidth)}╮`,
    `│${fit(`search: ${picker.query}${picker.loading ? "  loading..." : ""}`, innerWidth)}│`,
    `│${fit("Enter select | Esc close | type filter | Backspace delete", innerWidth)}│`,
    `├${"─".repeat(innerWidth)}┤`,
  ];

  if (picker.error) {
    lines.push(`│${fit(`error: ${picker.error}`, innerWidth)}│`);
  } else {
    lines.push(...cardRows(picker, layout));
  }
  while (lines.length < layout.height - 1) {
    lines.push(`│${" ".repeat(innerWidth)}│`);
  }
  lines.push(`╰${"─".repeat(innerWidth)}╯`);
  return { lines: lines.slice(0, layout.height), layout };
}

function cardRows(picker: NotebookPickerState, layout: NotebookPickerLayout): string[] {
  const items = filteredNotebookItems(picker);
  if (!picker.loading && items.length === 0) {
    return [`│${fit("No matching notebooks.", layout.width - 2)}│`];
  }
  const visible = items.slice(picker.scroll, picker.scroll + notebookPickerVisibleCount(layout));
  const rows: string[] = [];
  for (let offset = 0; offset < visible.length; offset += layout.columns) {
    const cards = visible.slice(offset, offset + layout.columns).map((item, column) =>
      renderCard(item, layout.cardWidth, picker.scroll + offset + column === picker.cursor)
    );
    while (cards.length < layout.columns) {
      cards.push(emptyCard(layout.cardWidth));
    }
    for (let row = 0; row < CARD_HEIGHT; row += 1) {
      const line = cards.map((card) => card[row]).join(" ".repeat(CARD_GAP));
      rows.push(`│${fit(line, layout.width - 2)}│`);
    }
  }
  return rows;
}

function renderCard(item: NotebookListItem, width: number, active: boolean): string[] {
  const border = active ? "═" : "─";
  const leftTop = active ? "╔" : "╭";
  const rightTop = active ? "╗" : "╮";
  const leftBottom = active ? "╚" : "╰";
  const rightBottom = active ? "╝" : "╯";
  const title = truncateNotebookTitle(item.title, item.id);
  const meta = `${notebookPickerDate(item)} · ${notebookPickerSourceText(item)}`;
  return [
    `${leftTop}${border.repeat(width - 2)}${rightTop}`,
    `│${fit(item.isOwner === false ? "📦 shared" : "🤖 notebook", width - 2)}│`,
    `│${fit(title, width - 2)}│`,
    `│${fit(meta, width - 2)}│`,
    `│${fit(item.id.slice(0, 8), width - 2)}│`,
    `${leftBottom}${border.repeat(width - 2)}${rightBottom}`,
  ];
}

function emptyCard(width: number): string[] {
  return Array.from({ length: CARD_HEIGHT }, () => " ".repeat(width));
}

function titleLine(title: string, width: number): string {
  const value = ` ${title} `;
  return displayWidth(value) >= width
    ? truncateCells(value, width)
    : `${value}${"─".repeat(width - displayWidth(value))}`;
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
