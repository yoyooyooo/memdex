import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { NotebookPaneRatios } from "./layout";

export type TuiPreferencesV1 = {
  version: 1;
  updatedAt?: string;
  layout?: {
    notebookThreePane?: NotebookPaneRatios;
  };
  recent?: {
    profile?: string;
    notebookIds?: string[];
  };
};

export type TuiCacheKey = {
  kind: string;
  parts: readonly string[];
};

export type TuiCacheStatus = "fresh" | "stale";

export type TuiCacheHit<T> = {
  status: TuiCacheStatus;
  data: T;
  createdAt: string;
  expiresAt: string;
  ageSeconds: number;
};

export type TuiPersistenceOptions = {
  memdexHome?: string;
  now?: () => Date;
};

type CacheEnvelope<T> = {
  version: 1;
  kind: string;
  key: string;
  createdAt: string;
  expiresAt: string;
  data: T;
};

const VERSION = 1;

export function resolveMemdexHome(
  env: Record<string, string | undefined> = process.env,
  home = homedir(),
): string {
  const configured = env.MEMDEX_HOME?.trim();
  return configured ? configured : join(home, ".memdex");
}

export class TuiPersistence {
  readonly root: string;
  readonly preferencesPath: string;
  readonly cacheRoot: string;
  private readonly now: () => Date;

  constructor(options: TuiPersistenceOptions = {}) {
    this.root = options.memdexHome ?? resolveMemdexHome();
    this.preferencesPath = join(this.root, "tui", "preferences.json");
    this.cacheRoot = join(this.root, "tui", "cache", "v1");
    this.now = options.now ?? (() => new Date());
  }

  readPreferences(): TuiPreferencesV1 {
    const parsed = objectFrom(readJsonIfPresent(this.preferencesPath));
    if (!parsed || parsed.version !== VERSION) {
      return { version: VERSION };
    }
    return parsed as TuiPreferencesV1;
  }

  writePreferences(preferences: TuiPreferencesV1): void {
    writePrivateJson(this.preferencesPath, {
      ...preferences,
      version: VERSION,
      updatedAt: this.now().toISOString().replace(/\.\d{3}Z$/, "Z"),
    });
  }

  readPaneRatios(): NotebookPaneRatios {
    const ratios = this.readPreferences().layout?.notebookThreePane;
    if (!ratios) {
      return {};
    }
    const next: NotebookPaneRatios = {};
    if (isRatio(ratios.sourcesRatio)) {
      next.sourcesRatio = ratios.sourcesRatio;
    }
    if (isRatio(ratios.studioRatio)) {
      next.studioRatio = ratios.studioRatio;
    }
    return next;
  }

  savePaneRatios(ratios: NotebookPaneRatios): void {
    const preferences = this.readPreferences();
    const next: NotebookPaneRatios = {};
    if (isRatio(ratios.sourcesRatio)) {
      next.sourcesRatio = ratios.sourcesRatio;
    }
    if (isRatio(ratios.studioRatio)) {
      next.studioRatio = ratios.studioRatio;
    }
    this.writePreferences({
      ...preferences,
      layout: {
        ...preferences.layout,
        notebookThreePane: next,
      },
    });
  }

  writeCache<T>(key: TuiCacheKey, data: T, ttlSeconds: number): void {
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + Math.max(0, ttlSeconds) * 1000);
    const envelope: CacheEnvelope<T> = {
      version: VERSION,
      kind: key.kind,
      key: serializedCacheKey(key),
      createdAt: createdAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
      expiresAt: expiresAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
      data,
    };
    writePrivateJson(this.cachePath(key), envelope);
  }

  readCache<T>(key: TuiCacheKey): TuiCacheHit<T> | undefined {
    const parsed = objectFrom(readJsonIfPresent(this.cachePath(key)));
    if (!parsed || parsed.version !== VERSION || parsed.kind !== key.kind || parsed.key !== serializedCacheKey(key)) {
      return undefined;
    }
    const createdAt = Date.parse(String(parsed.createdAt || ""));
    const expiresAt = Date.parse(String(parsed.expiresAt || ""));
    if (!Number.isFinite(createdAt) || !Number.isFinite(expiresAt)) {
      return undefined;
    }
    const now = this.now().getTime();
    return {
      status: now <= expiresAt ? "fresh" : "stale",
      data: parsed.data as T,
      createdAt: String(parsed.createdAt),
      expiresAt: String(parsed.expiresAt),
      ageSeconds: Math.max(0, Math.floor((now - createdAt) / 1000)),
    };
  }

  cachePath(key: TuiCacheKey): string {
    const kind = key.kind.replace(/[^a-zA-Z0-9._-]/g, "_");
    const digest = createHash("sha256").update(serializedCacheKey(key)).digest("hex");
    return join(this.cacheRoot, kind, `${digest}.json`);
  }
}

function serializedCacheKey(key: TuiCacheKey): string {
  return `${key.kind}\0${key.parts.join("\0")}`;
}

function readJsonIfPresent(path: string): unknown | undefined {
  if (!existsSync(path)) {
    return undefined;
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function objectFrom(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function writePrivateJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmpPath = `${path}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmpPath, path);
  chmodSync(path, 0o600);
}

function isRatio(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}
