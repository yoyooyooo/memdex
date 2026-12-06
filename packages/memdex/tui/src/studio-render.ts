import type { NotebookLayout } from "./layout";
import type { ArtifactKind } from "./notebooklm";
import type { Artifact, NotebookTuiSnapshot } from "./state";
import { STUDIO_ARTIFACT_ACTIONS, type StudioArtifactAction } from "./studio-artifacts";
import { displayWidth, truncateCells } from "./terminal-width";

const CARD_HEIGHT = 2;

export function studioLines(snapshotValue: NotebookTuiSnapshot, width: number, height: number): string[] {
  const rows = [
    ...studioActionRows(width),
    separator(width),
    ...artifactOutputRows(snapshotValue, width),
  ];
  return padRows(rows, width, height);
}

export function studioActionKindAtPoint(
  layout: NotebookLayout,
  x: number,
  y: number,
): ArtifactKind | undefined {
  const studioStart = 1 + layout.sourcesWidth + 1 + layout.chatWidth + 1;
  const relativeX = x - studioStart;
  const relativeY = y - layout.contentTop;
  if (relativeX < 0 || relativeX >= layout.studioWidth || relativeY < 0) {
    return undefined;
  }
  const pairRow = Math.floor(relativeY / CARD_HEIGHT);
  if (pairRow >= Math.ceil(STUDIO_ARTIFACT_ACTIONS.length / 2)) {
    return undefined;
  }
  const { leftWidth, rightWidth } = cardWidths(layout.studioWidth);
  const rightStart = leftWidth + 2;
  const column = relativeX >= rightStart ? 1 : 0;
  if (column === 0 && relativeX >= leftWidth) {
    return undefined;
  }
  if (column === 1 && relativeX >= rightStart + rightWidth) {
    return undefined;
  }
  return STUDIO_ARTIFACT_ACTIONS[pairRow * 2 + column]?.kind;
}

export function studioArtifactIdAtPoint(
  snapshotValue: NotebookTuiSnapshot,
  layout: NotebookLayout,
  x: number,
  y: number,
): string | undefined {
  const studioStart = 1 + layout.sourcesWidth + 1 + layout.chatWidth + 1;
  const relativeX = x - studioStart;
  const relativeY = y - layout.contentTop;
  if (relativeX < 0 || relativeX >= layout.studioWidth || relativeY < 0) {
    return undefined;
  }
  let row = Math.ceil(STUDIO_ARTIFACT_ACTIONS.length / 2) * CARD_HEIGHT + 1;
  if (relativeY < row) {
    return undefined;
  }
  for (const artifact of snapshotValue.artifacts) {
    const rowCount = artifact.error ? 3 : 2;
    if (relativeY >= row && relativeY < row + rowCount) {
      return artifact.id;
    }
    row += rowCount;
  }
  return undefined;
}

function studioActionRows(width: number): string[] {
  const rows: string[] = [];
  const { leftWidth, rightWidth } = cardWidths(width);
  for (let index = 0; index < STUDIO_ARTIFACT_ACTIONS.length; index += 2) {
    const left = studioActionCard(STUDIO_ARTIFACT_ACTIONS[index], leftWidth);
    const rightAction = STUDIO_ARTIFACT_ACTIONS[index + 1];
    const right = rightAction ? studioActionCard(rightAction, rightWidth) : emptyCard(rightWidth);
    rows.push(fit(`${left}  ${right}`, width));
    rows.push(" ".repeat(width));
  }
  return rows;
}

function studioActionCard(action: StudioArtifactAction, width: number): string {
  const label = `${action.icon} ${action.label}`;
  const arrow = "›";
  const gap = Math.max(1, width - displayWidth(label) - displayWidth(arrow));
  return fit(`${label}${" ".repeat(gap)}${arrow}`, width);
}

function emptyCard(width: number): string {
  return " ".repeat(width);
}

function artifactOutputRows(snapshotValue: NotebookTuiSnapshot, width: number): string[] {
  if (snapshotValue.artifacts.length === 0) {
    return [
      fit("✦ Studio 输出将保存在此处", width),
      fit("  添加来源后，点击上方卡片生成音频、报告、思维导图等", width),
    ];
  }
  return snapshotValue.artifacts.flatMap((artifact) => artifactRows(artifact, width));
}

function artifactRows(artifact: Artifact, width: number): string[] {
  const kindIcon = artifactIcon(artifact.kind);
  const status = artifactStatusIcon(artifact.status);
  const titleRoom = Math.max(4, width - 9);
  const title = truncateCells(artifact.title, titleRoom);
  const rows = [fit(`${status} ${kindIcon} ${title} ⋮`, width)];
  if (artifact.error) {
    rows.push(fit(`  ${artifact.error}`, width));
  }
  return [...rows, ""];
}

function artifactIcon(kind: ArtifactKind): string {
  return STUDIO_ARTIFACT_ACTIONS.find((action) => action.kind === kind)?.icon ?? "◌";
}

function artifactStatusIcon(status: Artifact["status"]): string {
  if (status === "ready") return "✓";
  if (status === "failed") return "✕";
  if (status === "running") return "…";
  if (status === "queued") return "◷";
  return "○";
}


function cardWidths(width: number): { leftWidth: number; rightWidth: number } {
  const leftWidth = Math.floor((width - 1) / 2);
  return { leftWidth, rightWidth: width - 1 - leftWidth };
}

function separator(width: number): string {
  return "─".repeat(Math.max(0, width));
}

function fit(value: string, width: number): string {
  const truncated = truncateCells(value, width);
  return `${truncated}${" ".repeat(Math.max(0, width - displayWidth(truncated)))}`;
}

function padRows(rows: string[], width: number, height: number): string[] {
  const normalized = rows.slice(0, height).map((row) => fit(row, width));
  while (normalized.length < height) {
    normalized.push(" ".repeat(width));
  }
  return normalized;
}
