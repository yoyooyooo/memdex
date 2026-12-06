import { describe, expect, test } from "bun:test";
import { renderMarkdownPreview } from "./markdown";

describe("renderMarkdownPreview", () => {
  test("renders assistant markdown without exposing common markdown tokens", () => {
    const lines = renderMarkdownPreview([
      "## Likely Repo Paths",
      "",
      "- **Harness & Gap Tracking Definitions:**",
      "  * `docs/goal-proof/product-harness.yaml` tracks [successor gaps](https://example.test).",
      "1. ~~stale~~ command: `rg successor_gaps`",
      "> exact line numbers unavailable",
      "```yaml",
      "successor_gaps:",
      "```",
    ].join("\n"), [], { width: 64, maxLines: 20 });
    const output = lines.join("\n");

    expect(lines).toContain("LIKELY REPO PATHS");
    expect(output).toContain("- Harness & Gap Tracking Definitions:");
    expect(output).toContain("  - docs/goal-proof/product-harness.yaml tracks successor gaps.");
    expect(output).toContain("1. stale command: rg successor_gaps");
    expect(output).toContain("│ exact line numbers unavailable");
    expect(output).toContain("  successor_gaps:");
    expect(output).not.toContain("**");
    expect(output).not.toContain("```");
    expect(output).not.toContain("](https://");
  });
});
