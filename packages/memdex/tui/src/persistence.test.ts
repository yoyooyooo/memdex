import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  TuiPersistence,
  resolveMemdexHome,
  type TuiCacheKey,
} from "./persistence";

function tempHome(): string {
  return join(tmpdir(), `memdex-tui-${crypto.randomUUID()}`);
}

describe("TuiPersistence", () => {
  test("stores pane ratios under the global memdex tui preferences file", () => {
    const home = tempHome();
    try {
      const store = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:00Z") });

      store.savePaneRatios({ sourcesRatio: 0.31, studioRatio: 0.22 });

      expect(store.readPaneRatios()).toEqual({ sourcesRatio: 0.31, studioRatio: 0.22 });
      const raw = JSON.parse(readFileSync(join(home, "tui/preferences.json"), "utf8"));
      expect(raw).toMatchObject({
        version: 1,
        updatedAt: "2026-06-04T10:00:00Z",
        layout: {
          notebookThreePane: {
            sourcesRatio: 0.31,
            studioRatio: 0.22,
          },
        },
      });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("ignores corrupt preferences instead of failing startup", () => {
    const home = tempHome();
    try {
      const preferencesPath = join(home, "tui/preferences.json");
      mkdirSync(dirname(preferencesPath), { recursive: true });
      writeFileSync(preferencesPath, "{not json");

      const store = new TuiPersistence({ memdexHome: home });

      expect(store.readPreferences()).toEqual({ version: 1 });
      expect(store.readPaneRatios()).toEqual({});
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  test("stores TTL cache envelopes and reports stale entries without discarding data", () => {
    const home = tempHome();
    const key: TuiCacheKey = {
      kind: "notebook-input",
      parts: ["repo:/work/memdex", "profile:default", "notebook:nb-1"],
    };
    try {
      const writer = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:00:00Z") });
      writer.writeCache(key, { notebookId: "nb-1" }, 60);

      const fresh = writer.readCache<{ notebookId: string }>(key);
      expect(fresh).toMatchObject({ status: "fresh", data: { notebookId: "nb-1" } });

      const reader = new TuiPersistence({ memdexHome: home, now: () => new Date("2026-06-04T10:01:01Z") });
      const stale = reader.readCache<{ notebookId: string }>(key);

      expect(stale).toMatchObject({ status: "stale", data: { notebookId: "nb-1" } });
      expect(stale?.ageSeconds).toBe(61);
      expect(existsSync(join(home, "tui/cache/v1/notebook-input"))).toBe(true);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("resolveMemdexHome", () => {
  test("prefers MEMDEX_HOME and otherwise uses ~/.memdex", () => {
    expect(resolveMemdexHome({ MEMDEX_HOME: "/custom/memdex" }, "/Users/alice")).toBe("/custom/memdex");
    expect(resolveMemdexHome({}, "/Users/alice")).toBe("/Users/alice/.memdex");
  });
});
