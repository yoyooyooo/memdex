import { describe, expect, test } from "bun:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, readConfiguredNotebookId } from "./cli";


describe("notebooklm-tui cli options", () => {
  test("parses repo-scoped cache controls", () => {
    expect(parseArgs([
      "--repo",
      "/work/project",
      "--notebook",
      "nb-1",
      "--profile",
      "work",
      "--cache-ttl-seconds",
      "45",
      "--repo-refresh-seconds",
      "10",
      "--no-cache",
    ])).toMatchObject({
      repo: "/work/project",
      notebookId: "nb-1",
      profile: "work",
      cache: false,
      cacheTtlSeconds: 45,
      repoRefreshSeconds: 10,
    });
  });

  test("reads the configured notebook id from a memdex repo before opening the TUI", () => {
    const repo = join(tmpdir(), `memdex-tui-cli-${crypto.randomUUID()}`);
    try {
      mkdirSync(join(repo, ".memdex"), { recursive: true });
      writeFileSync(join(repo, ".memdex/config.json"), JSON.stringify({ notebooklm: { notebook_id: "nb-config" } }));

      expect(readConfiguredNotebookId(repo)).toBe("nb-config");
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
