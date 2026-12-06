import { displayWidth } from "./terminal-width";

export type NotebookListItem = {
  id: string;
  title: string;
  createdAt?: string;
  updatedAt?: string;
  lastUploadedAt?: string;
  sourceCount?: number;
  isOwner?: boolean;
};

export type NotebookPickerState = {
  notebooks: NotebookListItem[];
  query: string;
  cursor: number;
  scroll: number;
  loading: boolean;
  error?: string;
};

export function createNotebookPickerState(): NotebookPickerState {
  return {
    notebooks: [],
    query: "",
    cursor: 0,
    scroll: 0,
    loading: false,
  };
}

export function cloneNotebookPickerState(picker: NotebookPickerState): NotebookPickerState {
  return {
    notebooks: picker.notebooks.map((notebook) => ({ ...notebook })),
    query: picker.query,
    cursor: picker.cursor,
    scroll: picker.scroll,
    loading: picker.loading,
    error: picker.error,
  };
}

export function openNotebookPickerState(picker: NotebookPickerState): void {
  picker.query = "";
  picker.cursor = 0;
  picker.scroll = 0;
  picker.loading = true;
  picker.error = undefined;
}

export function setNotebookPickerItems(picker: NotebookPickerState, notebooks: NotebookListItem[]): void {
  picker.notebooks = notebooks.map((notebook) => ({ ...notebook }));
  picker.loading = false;
  picker.error = undefined;
  clampPicker(picker);
}

export function setNotebookPickerError(picker: NotebookPickerState, error: string): void {
  picker.loading = false;
  picker.error = error;
}

export function appendNotebookPickerQuery(picker: NotebookPickerState, value: string): void {
  picker.query += value;
  picker.cursor = 0;
  picker.scroll = 0;
}

export function deleteNotebookPickerQueryBackward(picker: NotebookPickerState): boolean {
  if (!picker.query) {
    return false;
  }
  picker.query = picker.query.slice(0, -1);
  picker.cursor = 0;
  picker.scroll = 0;
  return true;
}

export function filteredNotebookItems(picker: NotebookPickerState): NotebookListItem[] {
  const query = picker.query.trim().toLowerCase();
  if (!query) {
    return picker.notebooks;
  }
  return picker.notebooks.filter((notebook) =>
    `${notebook.title} ${notebook.id}`.toLowerCase().includes(query)
  );
}

export function moveNotebookPickerCursor(
  picker: NotebookPickerState,
  delta: number,
  visibleCount: number,
): void {
  const items = filteredNotebookItems(picker);
  if (items.length === 0) {
    picker.cursor = 0;
    picker.scroll = 0;
    return;
  }
  picker.cursor = clampNumber(picker.cursor + delta, 0, items.length - 1);
  ensureNotebookPickerCursorVisible(picker, visibleCount);
}

export function scrollNotebookPicker(
  picker: NotebookPickerState,
  delta: number,
  visibleCount: number,
): void {
  const length = filteredNotebookItems(picker).length;
  const maxScroll = Math.max(0, length - Math.max(1, visibleCount));
  picker.scroll = clampNumber(picker.scroll + delta, 0, maxScroll);
}

export function setNotebookPickerCursor(picker: NotebookPickerState, index: number): boolean {
  const items = filteredNotebookItems(picker);
  if (index < 0 || index >= items.length) {
    return false;
  }
  picker.cursor = index;
  return true;
}

export function selectedNotebookItem(picker: NotebookPickerState): NotebookListItem | undefined {
  return filteredNotebookItems(picker)[picker.cursor];
}

export function notebookPickerDate(notebook: NotebookListItem): string {
  const value = notebook.lastUploadedAt ?? notebook.updatedAt ?? notebook.createdAt;
  if (!value) {
    return "时间未知";
  }
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return value;
  }
  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

export function notebookPickerSourceText(notebook: NotebookListItem): string {
  return typeof notebook.sourceCount === "number" ? `${notebook.sourceCount} 个来源` : "? 个来源";
}

export function truncateNotebookTitle(title: string, fallback: string): string {
  return displayWidth(title.trim()) > 0 ? title.trim() : fallback;
}

function ensureNotebookPickerCursorVisible(picker: NotebookPickerState, visibleCount: number): void {
  const count = Math.max(1, visibleCount);
  if (picker.cursor < picker.scroll) {
    picker.scroll = picker.cursor;
  }
  if (picker.cursor >= picker.scroll + count) {
    picker.scroll = picker.cursor - count + 1;
  }
  clampPicker(picker);
}

function clampPicker(picker: NotebookPickerState): void {
  const length = filteredNotebookItems(picker).length;
  picker.cursor = clampNumber(picker.cursor, 0, Math.max(0, length - 1));
  picker.scroll = clampNumber(picker.scroll, 0, Math.max(0, length - 1));
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
