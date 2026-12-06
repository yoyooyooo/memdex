import type { ArtifactKind, GenerateArtifactInput } from "./notebooklm";

export type StudioArtifactAction = {
  kind: ArtifactKind;
  icon: string;
  label: string;
  tone: string;
};

export type StudioGenerateDraft = {
  kind: ArtifactKind;
  prompt: string;
  language: string;
  sourceScope: "selected" | "all";
  format?: string;
  length?: string;
  quantity?: string;
  difficulty?: string;
  orientation?: string;
  detail?: string;
  style?: string;
};

export type GenerateModalOptionKey =
  | "format"
  | "length"
  | "quantity"
  | "difficulty"
  | "orientation"
  | "detail"
  | "style"
  | "sourceScope";

export type GenerateModalMouseAction =
  | { type: "consume" }
  | { type: "close" }
  | { type: "submit" }
  | { type: "option"; key: GenerateModalOptionKey; value: string }
  | { type: "prompt-preset"; prompt: string };

export const STUDIO_ARTIFACT_ACTIONS: StudioArtifactAction[] = [
  { kind: "audio", icon: "▥", label: "音频概览", tone: "blue" },
  { kind: "slide-deck", icon: "▭", label: "演示文稿", tone: "olive" },
  { kind: "video", icon: "▣", label: "视频概览", tone: "green" },
  { kind: "mind-map", icon: "⌘", label: "思维导图", tone: "magenta" },
  { kind: "report", icon: "◰", label: "报告", tone: "gold" },
  { kind: "flashcards", icon: "▧", label: "闪卡", tone: "red" },
  { kind: "quiz", icon: "?", label: "测验", tone: "cyan" },
  { kind: "infographic", icon: "▮", label: "信息图", tone: "purple" },
  { kind: "data-table", icon: "▦", label: "数据表格", tone: "indigo" },
];

export function studioActionForKind(kind: string | undefined): StudioArtifactAction {
  return STUDIO_ARTIFACT_ACTIONS.find((action) => action.kind === kind) ?? STUDIO_ARTIFACT_ACTIONS[0];
}

export function defaultGenerateDraft(kind: ArtifactKind): StudioGenerateDraft {
  const base: StudioGenerateDraft = {
    kind,
    prompt: "",
    language: "zh_Hans",
    sourceScope: "selected",
  };
  if (kind === "report") {
    return { ...base, format: "briefing-doc" };
  }
  if (kind === "slide-deck") {
    return { ...base, format: "detailed", length: "default" };
  }
  if (kind === "flashcards" || kind === "quiz") {
    return { ...base, quantity: "standard", difficulty: "medium" };
  }
  if (kind === "infographic") {
    return { ...base, orientation: "landscape", detail: "standard", style: "auto" };
  }
  if (kind === "audio") {
    return { ...base, format: "deep-dive", length: "default" };
  }
  if (kind === "video") {
    return { ...base, format: "explainer", style: "auto" };
  }
  return base;
}

export function draftFromPayload(payload: Record<string, string> | undefined): StudioGenerateDraft {
  const kind = studioActionForKind(payload?.kind).kind;
  return {
    ...defaultGenerateDraft(kind),
    ...payload,
    kind,
    sourceScope: payload?.sourceScope === "all" ? "all" : "selected",
  };
}

export function payloadFromDraft(draft: StudioGenerateDraft): Record<string, string> {
  const payload: Record<string, string> = {
    kind: draft.kind,
    prompt: draft.prompt,
    language: draft.language,
    sourceScope: draft.sourceScope,
  };
  for (const key of ["format", "length", "quantity", "difficulty", "orientation", "detail", "style"] as const) {
    const value = draft[key];
    if (value) {
      payload[key] = value;
    }
  }
  return payload;
}

export function buildGenerateArtifactInput(
  notebookId: string,
  draft: StudioGenerateDraft,
  selectedSourceIds: string[],
): GenerateArtifactInput {
  const sourceScope = draft.sourceScope;
  return {
    notebookId,
    kind: draft.kind,
    prompt: draft.prompt.trim() || undefined,
    sourceScope,
    sourceIds: sourceScope === "selected" ? selectedSourceIds : undefined,
    language: normalizeNotebookLmLanguage(draft.language),
    format: draft.format as GenerateArtifactInput["format"],
    length: draft.length as GenerateArtifactInput["length"],
    quantity: draft.quantity as GenerateArtifactInput["quantity"],
    difficulty: draft.difficulty as GenerateArtifactInput["difficulty"],
    orientation: draft.orientation as GenerateArtifactInput["orientation"],
    detail: draft.detail as GenerateArtifactInput["detail"],
    style: draft.style as GenerateArtifactInput["style"],
  };
}

export function generateArtifactDraftTitle(draft: StudioGenerateDraft): string {
  const prompt = draft.prompt.trim();
  return prompt || studioActionForKind(draft.kind).label;
}

export function normalizeNotebookLmLanguage(language: string): string {
  if (language === "zh-CN" || language === "zh_Hans") {
    return "zh_Hans";
  }
  if (language === "zh-TW" || language === "zh-HK" || language === "zh_Hant") {
    return "zh_Hant";
  }
  return language;
}

export function appendGeneratePrompt(draft: StudioGenerateDraft, text: string): StudioGenerateDraft {
  return { ...draft, prompt: `${draft.prompt}${text}` };
}

export function deleteGeneratePromptBackward(draft: StudioGenerateDraft): StudioGenerateDraft {
  return { ...draft, prompt: draft.prompt.slice(0, -1) };
}

export function cycleGenerateDraftOption(draft: StudioGenerateDraft, key: string): StudioGenerateDraft {
  if (key === "a") {
    return { ...draft, sourceScope: draft.sourceScope === "selected" ? "all" : "selected" };
  }
  if (draft.kind === "report" && key === "f") {
    return { ...draft, format: nextValue(draft.format, ["briefing-doc", "study-guide", "blog-post", "custom"]) };
  }
  if (draft.kind === "slide-deck" && key === "f") {
    return { ...draft, format: nextValue(draft.format, ["detailed", "presenter"]) };
  }
  if ((draft.kind === "slide-deck" || draft.kind === "audio") && key === "l") {
    return { ...draft, length: nextValue(draft.length, draft.kind === "audio" ? ["short", "default", "long"] : ["short", "default"]) };
  }
  if ((draft.kind === "flashcards" || draft.kind === "quiz") && key === "q") {
    return { ...draft, quantity: nextValue(draft.quantity, ["fewer", "standard", "more"]) };
  }
  if ((draft.kind === "flashcards" || draft.kind === "quiz") && key === "d") {
    return { ...draft, difficulty: nextValue(draft.difficulty, ["easy", "medium", "hard"]) };
  }
  if (draft.kind === "infographic" && key === "o") {
    return { ...draft, orientation: nextValue(draft.orientation, ["landscape", "portrait", "square"]) };
  }
  if (draft.kind === "infographic" && key === "d") {
    return { ...draft, detail: nextValue(draft.detail, ["concise", "standard", "detailed"]) };
  }
  if ((draft.kind === "infographic" || draft.kind === "video") && key === "s") {
    return { ...draft, style: nextValue(draft.style, draft.kind === "video" ? ["auto", "classic", "whiteboard", "kawaii", "anime", "watercolor"] : ["auto", "sketch-note", "professional", "bento-grid", "editorial", "instructional", "anime", "kawaii", "scientific"]) };
  }
  return draft;
}

export function applyGenerateDraftMouseAction(
  draft: StudioGenerateDraft,
  action: GenerateModalMouseAction,
): StudioGenerateDraft {
  if (action.type === "option") {
    if (action.key === "sourceScope") {
      return { ...draft, sourceScope: action.value === "all" ? "all" : "selected" };
    }
    return { ...draft, [action.key]: action.value };
  }
  if (action.type === "prompt-preset") {
    return {
      ...draft,
      format: draft.kind === "report" ? "custom" : draft.format,
      prompt: action.prompt,
    };
  }
  return draft;
}

function nextValue(current: string | undefined, values: readonly string[]): string {
  const index = Math.max(0, values.indexOf(current ?? values[0]));
  return values[(index + 1) % values.length];
}
