import type { NotebookTuiInput } from "./state";

const demoFixture: NotebookTuiInput = {
  notebook: {
    id: "nb-demo",
    title: "memdex:fermi",
    profile: "default",
  },
  sources: [
    {
      id: "src-001",
      title: "Goal Proof System.md",
      kind: "file",
      status: "ready",
      selected: true,
      detail: "Local Goal Pack notes",
      guide: "Use as authority for evidence claims.",
      fulltext: "Goal Proof uses append-only evidence records.",
    },
    {
      id: "src-002",
      title: "NotebookLM CLI notes",
      kind: "text",
      status: "ready",
      selected: true,
      detail: "CLI command map",
      guide: "Prefer --json and explicit notebook ids.",
      fulltext: "notebooklm-tui wraps the notebooklm CLI.",
    },
    {
      id: "src-003",
      title: "Deep research: terminal UX",
      kind: "research",
      status: "indexing",
      selected: false,
      detail: "Research query still indexing",
    },
  ],
  chat: {
    question: "What can the TUI safely claim?",
    answer: "## Claim boundary\n\nThe TUI can claim CLI-backed source, chat, note, and Studio control. It cannot claim NotebookLM web parity or Google auth handling inside the terminal app.\n\n- Sources use explicit notebook ids.\n- Answers preserve citation labels.\n- Long tasks go through jobs.",
    citations: [
      {
        label: "1",
        sourceId: "src-001",
        title: "Goal Proof System.md",
      },
      {
        label: "2",
        sourceId: "src-002",
        title: "NotebookLM CLI notes",
      },
    ],
  },
  notes: [
    {
      id: "note-001",
      title: "Claim boundary",
      content: "Do not claim full web parity.",
    },
  ],
  artifacts: [
    {
      id: "art-report",
      kind: "report",
      title: "Research report",
      status: "ready",
      downloadPath: "out/report.md",
    },
    {
      id: "art-audio",
      kind: "audio",
      title: "Audio overview",
      status: "running",
    },
    {
      id: "art-table",
      kind: "data-table",
      title: "Evidence matrix",
      status: "queued",
    },
  ],
  jobs: [
    {
      id: "job-001",
      kind: "ask",
      status: "ready",
      commandPreview: "notebooklm ask ... -n nb-demo -s src-001 -s src-002 --json",
      targetNotebookId: "nb-demo",
    },
    {
      id: "job-002",
      kind: "artifact-generate",
      status: "running",
      commandPreview: "notebooklm generate audio ... -n nb-demo -s src-001 --json",
      targetNotebookId: "nb-demo",
      targetArtifactId: "art-audio",
    },
  ],
  diagnostics: {
    authStatus: "unknown",
    profile: "default",
    shareStatus: "private",
    repairCommand: "notebooklm auth check --test",
  },
};

export default demoFixture;
