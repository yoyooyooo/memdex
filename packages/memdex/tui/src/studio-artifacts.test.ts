import { describe, expect, test } from "bun:test";
import {
  appendGeneratePrompt,
  applyGenerateDraftMouseAction,
  buildGenerateArtifactInput,
  cycleGenerateDraftOption,
  defaultGenerateDraft,
  generateArtifactDraftTitle,
  draftFromPayload,
  payloadFromDraft,
  studioActionForKind,
} from "./studio-artifacts";

describe("Studio artifact UX model", () => {
  test("maps web card labels to artifact kinds", () => {
    expect(studioActionForKind("slide-deck")).toMatchObject({ label: "演示文稿" });
    expect(studioActionForKind("missing")).toMatchObject({ kind: "audio" });
  });

  test("round-trips generate modal payload and prompt editing", () => {
    const draft = appendGeneratePrompt(defaultGenerateDraft("infographic"), "蓝色主题");
    const cycled = cycleGenerateDraftOption(cycleGenerateDraftOption(draft, "o"), "d");
    const restored = draftFromPayload(payloadFromDraft(cycled));

    expect(restored).toMatchObject({
      kind: "infographic",
      prompt: "蓝色主题",
      orientation: "portrait",
      detail: "detailed",
    });
  });

  test("applies exact mouse-selected chips instead of cycling whole rows", () => {
    const draft = defaultGenerateDraft("report");
    const selected = applyGenerateDraftMouseAction(draft, { type: "option", key: "format", value: "study-guide" });
    const preset = applyGenerateDraftMouseAction(selected, { type: "prompt-preset", prompt: "企业智能体架构方案" });

    expect(selected).toMatchObject({ format: "study-guide" });
    expect(preset).toMatchObject({ format: "custom", prompt: "企业智能体架构方案" });
  });

  test("uses NotebookLM CLI language codes for Simplified Chinese", () => {
    expect(defaultGenerateDraft("report")).toMatchObject({ language: "zh_Hans" });
    expect(buildGenerateArtifactInput("nb-1", { ...defaultGenerateDraft("report"), language: "zh-CN" }, [])).toMatchObject({ language: "zh_Hans" });
  });

  test("names optimistic artifacts before NotebookLM returns an id", () => {
    expect(generateArtifactDraftTitle({ ...defaultGenerateDraft("report"), prompt: "企业智能体架构方案" })).toBe("企业智能体架构方案");
    expect(generateArtifactDraftTitle(defaultGenerateDraft("report"))).toBe("报告");
  });
  test("builds NotebookLM generate input from selected-source UX state", () => {
    const input = buildGenerateArtifactInput("nb-1", {
      ...defaultGenerateDraft("flashcards"),
      prompt: "牛顿第二定律",
      quantity: "more",
      difficulty: "hard",
    }, ["src-1", "src-2"]);

    expect(input).toMatchObject({
      notebookId: "nb-1",
      kind: "flashcards",
      prompt: "牛顿第二定律",
      sourceScope: "selected",
      sourceIds: ["src-1", "src-2"],
      quantity: "more",
      difficulty: "hard",
    });
  });
});
