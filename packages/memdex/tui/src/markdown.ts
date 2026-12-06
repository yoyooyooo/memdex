import {
  MarkdownRenderable,
  ScrollBoxRenderable,
  type MarkdownOptions,
  type ScrollBoxOptions,
} from "@opentui/core";
import type { Citation } from "./state";
import { displayWidth, sliceCells } from "./terminal-width";

export type MarkdownPreviewOptions = {
  width: number;
  maxLines?: number;
};

export type OpenTuiMarkdownContract = {
  answerRenderable: "MarkdownRenderable";
  scrollContainer: "ScrollBoxRenderable";
  contentMode: NonNullable<MarkdownOptions["internalBlockMode"]>;
  scrollY: NonNullable<ScrollBoxOptions["scrollY"]>;
};

export function openTuiMarkdownContract(): OpenTuiMarkdownContract {
  return {
    answerRenderable: MarkdownRenderable.name as "MarkdownRenderable",
    scrollContainer: ScrollBoxRenderable.name as "ScrollBoxRenderable",
    contentMode: "top-level",
    scrollY: true,
  };
}

export function renderMarkdownPreview(
  markdown: string,
  citations: Citation[],
  options: MarkdownPreviewOptions,
): string[] {
  const width = Math.max(20, options.width);
  const maxLines = options.maxLines ?? 12;
  const body = formatMarkdown(markdown, width);
  const citationLines = citations.length === 0
    ? []
    : [
      "Citations:",
      ...citations.map((citation) =>
        `[${citation.label}] ${citation.title} (${citation.sourceId})`
      ),
    ].flatMap((line) => wrap(line, width));

  return [...body, ...citationLines].slice(0, maxLines);
}

function formatMarkdown(markdown: string, width: number): string[] {
  const rows: string[] = [];
  let inCodeFence = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) {
      rows.push(...wrapIndented("  ", line.trimEnd(), width));
      continue;
    }
    rows.push(...formatMarkdownLine(line, width));
  }
  return rows;
}

function formatMarkdownLine(line: string, width: number): string[] {
  if (line.trim() === "") {
    return [""];
  }
  if (/^\s*[-*+]\s*$/.test(line)) {
    return [];
  }
  if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
    return ["─".repeat(width)];
  }
  const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
  if (heading) {
    return wrap(cleanInlineMarkdown(heading[2]).toUpperCase(), width);
  }
  const quote = line.match(/^\s*>\s?(.*)$/);
  if (quote) {
    return wrapIndented("│ ", cleanInlineMarkdown(quote[1]), width);
  }
  const bullet = line.match(/^(\s*)[-*+]\s+(.*)$/);
  if (bullet) {
    return wrapIndented(`${indentPrefix(bullet[1])}- `, cleanInlineMarkdown(bullet[2]), width);
  }
  const numbered = line.match(/^(\s*)(\d+[.)])\s+(.*)$/);
  if (numbered) {
    return wrapIndented(`${indentPrefix(numbered[1])}${numbered[2]} `, cleanInlineMarkdown(numbered[3]), width);
  }
  return wrap(cleanInlineMarkdown(line), width);
}

function cleanInlineMarkdown(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1");
}

function indentPrefix(value: string): string {
  return " ".repeat(Math.floor(displayWidth(value) / 2) * 2);
}

function wrapIndented(prefix: string, value: string, width: number): string[] {
  const bodyWidth = Math.max(1, width - displayWidth(prefix));
  const rows = wrap(value, bodyWidth);
  return rows.map((row, index) => `${index === 0 ? prefix : " ".repeat(displayWidth(prefix))}${row}`);
}

function wrap(value: string, width: number): string[] {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (displayWidth(next) <= width) {
      current = next;
      continue;
    }
    if (current) {
      lines.push(current);
    }
    if (displayWidth(word) > width) {
      const chunks = wrapCells(word, width);
      lines.push(...chunks.slice(0, -1));
      current = chunks.at(-1) ?? "";
    } else {
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.length ? lines : [""];
}

function wrapCells(value: string, width: number): string[] {
  const rows: string[] = [];
  let rest = value;
  while (displayWidth(rest) > width) {
    const chunk = sliceCells(rest, width);
    rows.push(chunk);
    rest = rest.slice(chunk.length);
  }
  if (rest) {
    rows.push(rest);
  }
  return rows;
}
