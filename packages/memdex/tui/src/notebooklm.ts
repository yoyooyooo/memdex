import { spawn } from "node:child_process";
import type { Readable } from "node:stream";

export type NotebookLmCommand = {
  bin: string;
  argv: string[];
  commandPreview: string;
  expectsJson: boolean;
};

export type NotebookLmCliAdapterOptions = {
  command?: string[];
  executable?: string;
  profile?: string;
};

export type SourceKind = "file" | "url" | "youtube" | "text";
export type ResearchOrigin = "web" | "drive";
export type ResearchMode = "fast" | "deep";
export type ResearchImportMode = "import-all" | "cited-only";
export type ChatMode = "default" | "learning-guide" | "custom";
export type ResponseLength = "default" | "longer" | "shorter";
export type ArtifactKind =
  | "report"
  | "audio"
  | "video"
  | "mind-map"
  | "data-table"
  | "slide-deck"
  | "quiz"
  | "flashcards"
  | "infographic";
export type ArtifactFormat = "markdown" | "pdf" | "json" | "txt" | "html";
export type ShareVisibility = "private" | "public";
export type ShareRole = "viewer" | "editor";
export type ShareViewLevel = "chat-only" | "full-notebook";

export type AddSourceInput = {
  notebookId: string;
  kind: SourceKind;
  content: string;
};

export type AddDriveSourceInput = {
  notebookId: string;
  url: string;
};

export type AddResearchSourceInput = {
  notebookId: string;
  query: string;
  origin: ResearchOrigin;
  mode: ResearchMode;
  importMode: ResearchImportMode;
  wait?: boolean;
};

export type AskInput = {
  notebookId: string;
  question: string;
  sourceIds?: string[];
  saveAsNote?: boolean;
  noteTitle?: string;
  timeoutSeconds?: number;
};

export type ConfigureChatInput = {
  notebookId: string;
  mode: ChatMode;
  responseLength: ResponseLength;
  persona?: string;
};

export type NoteContentInput = {
  notebookId: string;
  content: string;
  title?: string;
};

export type ArtifactReportFormat = "briefing-doc" | "study-guide" | "blog-post" | "custom";
export type ArtifactAudioFormat = "deep-dive" | "brief" | "critique" | "debate";
export type ArtifactVideoFormat = "explainer" | "brief" | "cinematic";
export type ArtifactSlideDeckFormat = "detailed" | "presenter";
export type ArtifactLength = "short" | "default" | "long";
export type ArtifactQuantity = "fewer" | "standard" | "more";
export type ArtifactDifficulty = "easy" | "medium" | "hard";
export type ArtifactOrientation = "landscape" | "portrait" | "square";
export type ArtifactDetail = "concise" | "standard" | "detailed";
export type ArtifactInfographicStyle = "auto" | "sketch-note" | "professional" | "bento-grid" | "editorial" | "instructional" | "bricks" | "clay" | "anime" | "kawaii" | "scientific";
export type ArtifactVideoStyle = "auto" | "custom" | "classic" | "whiteboard" | "kawaii" | "anime" | "watercolor" | "retro-print" | "heritage" | "paper-craft";

export type GenerateArtifactInput = {
  notebookId: string;
  kind: ArtifactKind;
  prompt?: string;
  sourceIds?: string[];
  sourceScope?: "selected" | "all";
  language?: string;
  format?: ArtifactReportFormat | ArtifactAudioFormat | ArtifactVideoFormat | ArtifactSlideDeckFormat;
  length?: ArtifactLength;
  quantity?: ArtifactQuantity;
  difficulty?: ArtifactDifficulty;
  orientation?: ArtifactOrientation;
  detail?: ArtifactDetail;
  style?: ArtifactInfographicStyle | ArtifactVideoStyle;
  stylePrompt?: string;
  instructions?: string;
  append?: string;
};

export type ArtifactRefInput = {
  notebookId: string;
  artifactId: string;
  kind: ArtifactKind;
};

export type ArtifactPathInput = ArtifactRefInput & {
  path: string;
};

export type ExportArtifactInput = ArtifactPathInput & {
  format: ArtifactFormat;
};

export type ShareSettingsInput = {
  notebookId: string;
  visibility: ShareVisibility;
  viewLevel: ShareViewLevel;
};

export type ShareUserInput = {
  notebookId: string;
  email: string;
  role: ShareRole;
};

export type CommandResult = {
  command: NotebookLmCommand;
  exitCode: number;
  stdout: string;
  stderr: string;
};

export type RunCommandOptions = {
  signal?: AbortSignal;
};

export class NotebookLmCliAdapter {
  readonly executable: string;
  readonly commandBase: string[];
  readonly profile?: string;

  constructor(options: NotebookLmCliAdapterOptions = {}) {
    this.commandBase = options.command?.length ? [...options.command] : [options.executable ?? "notebooklm"];
    this.executable = this.commandBase[0] ?? "notebooklm";
    this.profile = options.profile;
  }

  listNotebooks(): NotebookLmCommand {
    return this.command(["list", "--json"]);
  }

  createNotebook(title: string): NotebookLmCommand {
    return this.command(["create", title, "--json"]);
  }

  useNotebook(notebookId: string): NotebookLmCommand {
    return this.command(["use", notebookId], false);
  }

  metadata(notebookId: string): NotebookLmCommand {
    return this.command(["metadata", ...notebookScope(notebookId), "--json"]);
  }

  listSources(notebookId: string): NotebookLmCommand {
    return this.command(["source", "list", ...notebookScope(notebookId), "--json"]);
  }

  addSource(input: AddSourceInput): NotebookLmCommand {
    return this.command([
      "source",
      "add",
      input.content,
      "--type",
      input.kind,
      ...notebookScope(input.notebookId),
      "--json",
    ]);
  }

  addDriveSource(input: AddDriveSourceInput): NotebookLmCommand {
    return this.command([
      "source",
      "add-drive",
      input.url,
      ...notebookScope(input.notebookId),
      "--json",
    ]);
  }

  addResearchSource(input: AddResearchSourceInput): NotebookLmCommand {
    return this.command([
      "source",
      "add-research",
      input.query,
      "--from",
      input.origin,
      "--mode",
      input.mode,
      input.importMode === "import-all" ? "--import-all" : "--cited-only",
      ...(input.wait === false ? ["--no-wait"] : []),
      ...notebookScope(input.notebookId),
      "--json",
    ]);
  }

  waitSource(notebookId: string, sourceId: string): NotebookLmCommand {
    return this.command(["source", "wait", sourceId, ...notebookScope(notebookId)], false);
  }

  sourceGuide(notebookId: string, sourceId: string): NotebookLmCommand {
    return this.command(["source", "guide", sourceId, ...notebookScope(notebookId), "--json"]);
  }

  sourceFulltext(notebookId: string, sourceId: string): NotebookLmCommand {
    return this.command(["source", "fulltext", sourceId, ...notebookScope(notebookId), "--json"]);
  }

  deleteSource(notebookId: string, sourceId: string): NotebookLmCommand {
    return this.command([
      "source",
      "delete",
      sourceId,
      ...notebookScope(notebookId),
      "--confirm",
      "--json",
    ]);
  }

  ask(input: AskInput): NotebookLmCommand {
    return this.command([
      "ask",
      input.question,
      ...notebookScope(input.notebookId),
      ...sourceArgs(input.sourceIds),
      ...(input.saveAsNote ? ["--save-as-note"] : []),
      ...(input.noteTitle ? ["--note-title", input.noteTitle] : []),
      ...(input.timeoutSeconds ? ["--timeout", String(input.timeoutSeconds)] : []),
      "--json",
    ]);
  }

  configureChat(input: ConfigureChatInput): NotebookLmCommand {
    return this.command([
      "configure",
      ...notebookScope(input.notebookId),
      "--mode",
      input.mode,
      "--response-length",
      input.responseLength,
      ...(input.persona ? ["--persona", input.persona] : []),
      "--json",
    ]);
  }

  history(notebookId: string): NotebookLmCommand {
    return this.command(["history", ...notebookScope(notebookId), "--json"]);
  }

  clearHistory(notebookId: string): NotebookLmCommand {
    return this.command(["history", "clear", ...notebookScope(notebookId), "--confirm", "--json"]);
  }

  listNotes(notebookId: string): NotebookLmCommand {
    return this.command(["note", "list", ...notebookScope(notebookId), "--json"]);
  }

  getNote(notebookId: string, noteId: string): NotebookLmCommand {
    return this.command(["note", "get", noteId, ...notebookScope(notebookId), "--json"]);
  }

  createNote(input: NoteContentInput): NotebookLmCommand {
    return this.command([
      "note",
      "create",
      input.content,
      ...notebookScope(input.notebookId),
      ...(input.title ? ["--title", input.title] : []),
      "--json",
    ]);
  }

  saveNote(notebookId: string, noteId: string, content: string): NotebookLmCommand {
    return this.command(["note", "save", noteId, content, ...notebookScope(notebookId), "--json"]);
  }

  renameNote(notebookId: string, noteId: string, title: string): NotebookLmCommand {
    return this.command(["note", "rename", noteId, title, ...notebookScope(notebookId), "--json"]);
  }

  deleteNote(notebookId: string, noteId: string): NotebookLmCommand {
    return this.command([
      "note",
      "delete",
      noteId,
      ...notebookScope(notebookId),
      "--confirm",
      "--json",
    ]);
  }

  listArtifacts(notebookId: string): NotebookLmCommand {
    return this.command(["artifact", "list", ...notebookScope(notebookId), "--json"]);
  }

  artifactStatus(notebookId: string, artifactId: string): NotebookLmCommand {
    return this.command(["artifact", "status", artifactId, ...notebookScope(notebookId), "--json"]);
  }

  generateArtifact(input: GenerateArtifactInput): NotebookLmCommand {
    const prompt = input.kind === "mind-map" ? undefined : input.prompt;
    const instructions = input.kind === "mind-map" ? input.instructions ?? input.prompt : input.instructions;
    return this.command([
      "generate",
      input.kind,
      ...(prompt ? [prompt] : []),
      ...notebookScope(input.notebookId),
      ...sourceArgs(input.sourceScope === "all" ? [] : input.sourceIds),
      ...(input.language ? ["--language", input.language] : []),
      ...(input.format ? ["--format", input.format] : []),
      ...(input.length ? ["--length", input.length] : []),
      ...(input.quantity ? ["--quantity", input.quantity] : []),
      ...(input.difficulty ? ["--difficulty", input.difficulty] : []),
      ...(input.orientation ? ["--orientation", input.orientation] : []),
      ...(input.detail ? ["--detail", input.detail] : []),
      ...(input.style ? ["--style", input.style] : []),
      ...(input.stylePrompt ? ["--style-prompt", input.stylePrompt] : []),
      ...(instructions ? ["--instructions", instructions] : []),
      ...(input.append ? ["--append", input.append] : []),
      "--json",
    ]);
  }

  waitArtifact(input: ArtifactRefInput): NotebookLmCommand {
    return this.command(["artifact", "wait", input.artifactId, ...notebookScope(input.notebookId)], false);
  }

  downloadArtifact(input: ArtifactPathInput): NotebookLmCommand {
    return this.command([
      "download",
      input.kind,
      input.path,
      ...notebookScope(input.notebookId),
      "-a",
      input.artifactId,
    ], false);
  }

  exportArtifact(input: ExportArtifactInput): NotebookLmCommand {
    return this.command([
      "export",
      input.kind,
      input.path,
      "--format",
      input.format,
      ...notebookScope(input.notebookId),
      "-a",
      input.artifactId,
    ], false);
  }

  researchStatus(notebookId: string, researchId: string): NotebookLmCommand {
    return this.command(["research", "status", researchId, ...notebookScope(notebookId), "--json"]);
  }

  importResearch(notebookId: string, researchId: string, importMode: ResearchImportMode): NotebookLmCommand {
    return this.command([
      "research",
      "import",
      researchId,
      importMode === "import-all" ? "--import-all" : "--cited-only",
      ...notebookScope(notebookId),
      "--json",
    ]);
  }

  authCheck(): NotebookLmCommand {
    return this.command(["auth", "check", "--test"], false);
  }

  shareStatus(notebookId: string): NotebookLmCommand {
    return this.command(["share", "status", ...notebookScope(notebookId), "--json"]);
  }

  setShare(input: ShareSettingsInput): NotebookLmCommand {
    return this.command([
      "share",
      "set",
      ...notebookScope(input.notebookId),
      "--visibility",
      input.visibility,
      "--view-level",
      input.viewLevel,
      "--json",
    ]);
  }

  addShareUser(input: ShareUserInput): NotebookLmCommand {
    return this.command([
      "share",
      "add-user",
      input.email,
      "--role",
      input.role,
      ...notebookScope(input.notebookId),
      "--json",
    ]);
  }

  updateShareUser(input: ShareUserInput): NotebookLmCommand {
    return this.command([
      "share",
      "update-user",
      input.email,
      "--role",
      input.role,
      ...notebookScope(input.notebookId),
      "--json",
    ]);
  }

  removeShareUser(notebookId: string, email: string): NotebookLmCommand {
    return this.command([
      "share",
      "remove-user",
      email,
      ...notebookScope(notebookId),
      "--confirm",
      "--json",
    ]);
  }

  async run(command: NotebookLmCommand, options: RunCommandOptions = {}): Promise<CommandResult> {
    if (options.signal?.aborted) {
      return {
        command,
        exitCode: 130,
        stdout: "",
        stderr: "Command aborted",
      };
    }
    try {
      const proc = spawn(command.bin, command.argv, {
        stdio: ["ignore", "pipe", "pipe"],
      });
      const abort = () => proc.kill();
      options.signal?.addEventListener("abort", abort, { once: true });
      try {
        const [stdout, stderr, exitCode] = await Promise.all([
          readStream(proc.stdout),
          readStream(proc.stderr),
          waitForExit(proc),
        ]);
        return {
          command,
          exitCode,
          stdout,
          stderr: options.signal?.aborted && !stderr ? "Command aborted" : stderr,
        };
      } finally {
        options.signal?.removeEventListener("abort", abort);
      }
    } catch (error) {
      return {
        command,
        exitCode: 127,
        stdout: "",
        stderr: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async runJson<T>(command: NotebookLmCommand): Promise<T> {
    const result = await this.run(command);
    if (result.exitCode !== 0) {
      throw new Error(result.stderr || `Command failed: ${command.commandPreview}`);
    }
    try {
      return JSON.parse(result.stdout) as T;
    } catch (error) {
      throw new Error(
        `Failed to parse JSON from ${command.commandPreview}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private command(argv: string[], expectsJson = true): NotebookLmCommand {
    const fullArgv = [...this.commandBase.slice(1), ...profileArgs(this.profile), ...argv];
    return {
      bin: this.executable,
      argv: fullArgv,
      commandPreview: previewCommand(this.executable, fullArgv),
      expectsJson,
    };
  }
}

export const ARTIFACT_KINDS: ArtifactKind[] = [
  "report",
  "audio",
  "video",
  "mind-map",
  "data-table",
  "slide-deck",
  "quiz",
  "flashcards",
  "infographic",
];

export const STATIC_NOT_CLAIMED = {
  source: ["browser drag-and-drop parity", "label/category management unless CLI adds support"],
  studio: ["audio/video playback parity", "slide/infographic rich viewer parity", "quiz/flashcard study progress parity"],
  researchShare: ["analytics where CLI lacks support", "credential or cookie collection"],
} as const;

export function notebookScope(notebookId: string): string[] {
  if (!notebookId) {
    throw new Error("notebookId is required");
  }
  return ["-n", notebookId];
}

export function sourceArgs(sourceIds: readonly string[] | undefined): string[] {
  return (sourceIds ?? []).flatMap((sourceId) => ["-s", sourceId]);
}

function profileArgs(profile: string | undefined): string[] {
  return profile ? ["-p", profile] : [];
}

function previewCommand(bin: string, argv: string[]): string {
  return [bin, ...argv.map(quoteIfNeeded)].join(" ");
}

function quoteIfNeeded(value: string): string {
  return /^[a-zA-Z0-9_./:@=-]+$/.test(value) ? value : JSON.stringify(value);
}

function readStream(stream: Readable | null): Promise<string> {
  if (!stream) {
    return Promise.resolve("");
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on("data", (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });
}

function waitForExit(proc: ReturnType<typeof spawn>): Promise<number> {
  return new Promise((resolve, reject) => {
    proc.on("error", reject);
    proc.on("close", (code) => resolve(code ?? 0));
  });
}
