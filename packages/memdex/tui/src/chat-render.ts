import { renderMarkdownPreview } from "./markdown";
import type { NotebookTuiSnapshot } from "./state";
import { displayWidth, sliceCells, truncateCells } from "./terminal-width";

const CHAT_INPUT_ROWS = 4;
const CHAT_USER_RIGHT_MARGIN = 2;
const USER_BUBBLE_PADDING_X = 1;
const USER_BUBBLE_MAX_RATIO = 0.8;
const TRANSCRIPT_CACHE_LIMIT = 4;
const STOP_BUTTON_LABEL = "[ stop ]";

const transcriptCache = new Map<string, string[]>();

export function chatLines(snapshotValue: NotebookTuiSnapshot, width: number, height: number): string[] {
  const transcriptHeight = chatTranscriptHeightForRows(height);
  const inputHeight = Math.max(1, height - transcriptHeight);
  const transcriptRows = chatTranscriptRows(snapshotValue, width);
  const maxScroll = Math.max(0, transcriptRows.length - transcriptHeight);
  const scroll = Math.min(snapshotValue.chat.scroll, maxScroll);
  const visibleTranscript = padRows(
    transcriptRows.slice(scroll, scroll + transcriptHeight),
    width,
    transcriptHeight,
  );

  return [
    ...visibleTranscript,
    ...chatInputLines(snapshotValue, width, inputHeight),
  ];
}

export function chatTranscriptRows(snapshotValue: NotebookTuiSnapshot, width: number): string[] {
  const key = transcriptCacheKey(snapshotValue, width);
  const cached = transcriptCache.get(key);
  if (cached) {
    return cached;
  }

  const rows: string[] = [];
  if (snapshotValue.loading) {
    rows.push(fit("Assistant", width));
    rows.push(fit("  loading notebook metadata, sources, artifacts...", width));
    rows.push("");
  }
  if (snapshotValue.chat.messages.length === 0) {
    rows.push(fit("Assistant", width));
    rows.push(fit("  No messages yet.", width));
    rememberTranscriptRows(key, rows);
    return rows;
  }

  for (const message of snapshotValue.chat.messages) {
    if (rows.length > 0) {
      rows.push("");
    }
    rows.push(...chatMessageLines(message, width));
  }
  rememberTranscriptRows(key, rows);
  return rows;
}

export function chatTranscriptHeightForRows(rows: number): number {
  return Math.max(1, rows - CHAT_INPUT_ROWS);
}

function chatMessageLines(
  message: NotebookTuiSnapshot["chat"]["messages"][number],
  width: number,
): string[] {
  if (message.role === "user") {
    return userBubbleLines(message.markdown || " ", width);
  }

  const contentWidth = Math.max(1, width - 2);
  const label = message.status === "sending"
    ? "Assistant ..."
    : message.status === "error"
      ? "Assistant error"
      : message.status === "stopped"
        ? "Assistant stopped"
      : "Assistant";
  const body = message.status === "sending"
    ? ["asking..."]
    : message.status === "stopped"
      ? ["stopped"]
    : renderMarkdownPreview(message.markdown || " ", message.citations, {
      width: contentWidth,
      maxLines: 1000,
    });
  const lines = [
    label,
    ...body.map((line) => line ? `  ${line}` : ""),
  ];
  return lines.map((line) => fit(line, width));
}

function transcriptCacheKey(snapshotValue: NotebookTuiSnapshot, width: number): string {
  const messages = snapshotValue.chat.messages.map((message) => [
    message.id,
    message.role,
    message.status,
    message.markdown.length,
    message.markdown.charCodeAt(0) || 0,
    message.markdown.charCodeAt(message.markdown.length - 1) || 0,
    message.citations.length,
    message.sourceIds.length,
  ].join(":"));
  return `${width}|${snapshotValue.loading ? 1 : 0}|${messages.join("|")}`;
}

function rememberTranscriptRows(key: string, rows: string[]): void {
  transcriptCache.set(key, rows);
  if (transcriptCache.size <= TRANSCRIPT_CACHE_LIMIT) {
    return;
  }
  const oldest = transcriptCache.keys().next().value;
  if (oldest) {
    transcriptCache.delete(oldest);
  }
}

function userBubbleLines(markdown: string, width: number): string[] {
  const availableWidth = Math.max(4, width - CHAT_USER_RIGHT_MARGIN);
  const maxOuter = Math.max(4, Math.min(availableWidth, Math.floor(availableWidth * USER_BUBBLE_MAX_RATIO)));
  const maxContent = Math.max(1, maxOuter - 2 - USER_BUBBLE_PADDING_X * 2);
  const contentRows = plainPreviewLines(markdown, maxContent);
  const contentWidth = Math.min(
    maxContent,
    Math.max(1, ...contentRows.map(displayWidth)),
  );
  const innerWidth = contentWidth + USER_BUBBLE_PADDING_X * 2;
  const outerWidth = innerWidth + 2;
  const top = `╭${"─".repeat(Math.max(0, outerWidth - 2))}╮`;
  const bottom = `╰${"─".repeat(Math.max(0, outerWidth - 2))}╯`;
  const body = contentRows.map((row) =>
    `│${" ".repeat(USER_BUBBLE_PADDING_X)}${fit(row, contentWidth)}${" ".repeat(USER_BUBBLE_PADDING_X)}│`
  );
  return [top, ...body, bottom].map((line) => fit(alignRight(line, width - CHAT_USER_RIGHT_MARGIN), width));
}

function plainPreviewLines(markdown: string, width: number): string[] {
  return markdown
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .split(/\r?\n/)
    .flatMap((line) => line.trim() ? wrapWords(line, width) : [""]);
}

function chatInputLines(
  snapshotValue: NotebookTuiSnapshot,
  width: number,
  height: number,
): string[] {
  const textRows = Math.max(1, height - 1);
  const inputRows = inputPreviewLines(
    snapshotValue.chat.input,
    Math.max(1, width - 2),
    textRows,
    snapshotValue.focus === "chat-input",
  );
  return padRows([
    separator("input", width, snapshotValue.chat.isAsking),
    ...inputRows.map((line) => fit(`${snapshotValue.focus === "chat-input" ? ">" : " "} ${line}`, width)),
  ], width, height);
}

function inputPreviewLines(
  input: string,
  width: number,
  maxRows: number,
  focused: boolean,
): string[] {
  const wrapped = (input ? input.split(/\r?\n/) : [""])
    .flatMap((line) => wrapPlain(line, width));
  const visible = wrapped.slice(-maxRows);
  const lastIndex = Math.max(0, visible.length - 1);
  if (focused) {
    visible[lastIndex] = addInputCursor(visible[lastIndex] ?? "", width);
  }
  return visible;
}

export function chatStopButtonRange(width: number): { start: number; end: number } {
  const end = width - 1;
  const start = Math.max(0, end - STOP_BUTTON_LABEL.length + 1);
  return { start, end };
}

function separator(label: string, width: number, showStop = false): string {
  const value = `-- ${label} `;
  if (!showStop) {
    return displayWidth(value) >= width
      ? truncateCells(value, width)
      : `${value}${"-".repeat(width - displayWidth(value))}`;
  }
  const range = chatStopButtonRange(width);
  const leftWidth = Math.max(0, range.start - 1);
  const left = displayWidth(value) >= leftWidth
    ? truncateCells(value, leftWidth)
    : `${value}${"-".repeat(leftWidth - displayWidth(value))}`;
  return fit(`${left} ${STOP_BUTTON_LABEL}`, width);
}

function wrapPlain(value: string, width: number): string[] {
  if (!value) {
    return [""];
  }
  const rows: string[] = [];
  let rest = value;
  while (displayWidth(rest) > width) {
    const chunk = sliceCells(rest, width);
    rows.push(chunk);
    rest = rest.slice(chunk.length);
  }
  rows.push(rest);
  return rows;
}

function wrapWords(value: string, width: number): string[] {
  const words = value.trim().split(/\s+/);
  const rows: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (displayWidth(next) <= width) {
      current = next;
      continue;
    }
    if (current) {
      rows.push(current);
    }
    if (displayWidth(word) > width) {
      const chunks = wrapPlain(word, width);
      rows.push(...chunks.slice(0, -1));
      current = chunks.at(-1) ?? "";
    } else {
      current = word;
    }
  }
  if (current) {
    rows.push(current);
  }
  return rows.length ? rows : [""];
}

function addInputCursor(value: string, width: number): string {
  if (displayWidth(value) >= width) {
    return `${truncateCells(value, Math.max(0, width - 1))}|`;
  }
  return `${value}|`;
}

function alignRight(value: string, width: number): string {
  const cells = displayWidth(value);
  if (cells >= width) {
    return truncateCells(value, width);
  }
  return `${" ".repeat(width - cells)}${value}`;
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
