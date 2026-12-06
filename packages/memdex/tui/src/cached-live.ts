import { resolve } from "node:path";
import { loadNotebookInput, loadNotebookList, useNotebookInput } from "./live";
import type { NotebookListItem } from "./notebook-picker";
import type { NotebookLmCliAdapter } from "./notebooklm";
import type { NotebookTuiInput } from "./state";
import { TuiPersistence, type TuiCacheHit, type TuiCacheKey } from "./persistence";

export type NotebookCacheScope = {
  repo?: string;
};

export type NotebookCacheOptions = NotebookCacheScope & {
  persistence?: TuiPersistence;
  profile?: string;
  ttlSeconds?: number;
};

const DEFAULT_CACHE_TTL_SECONDS = 120;

export function readCachedNotebookInput(
  persistence: TuiPersistence,
  notebookId: string,
  profile: string | undefined,
  scope: NotebookCacheScope = {},
): TuiCacheHit<NotebookTuiInput> | undefined {
  const hit = persistence.readCache<NotebookTuiInput>(notebookInputCacheKey(notebookId, profile, scope));
  if (!hit) {
    return undefined;
  }
  return {
    ...hit,
    data: withCacheDiagnostics(hit.data, hit),
  };
}

export function readCachedNotebookList(
  persistence: TuiPersistence,
  profile: string | undefined,
  scope: NotebookCacheScope = {},
): TuiCacheHit<NotebookListItem[]> | undefined {
  return persistence.readCache<NotebookListItem[]>(notebookListCacheKey(profile, scope));
}

export async function loadNotebookInputCached(
  adapter: NotebookLmCliAdapter,
  notebookId: string,
  profile: string | undefined,
  options: NotebookCacheOptions = {},
): Promise<NotebookTuiInput> {
  const input = await useNotebookInput(adapter, notebookId, profile);
  if (!options.persistence) {
    return input;
  }
  const clean = withoutCacheDiagnostics(input);
  writeNotebookInputCache(options.persistence, clean, notebookId, profile, options);
  const cached = readCachedNotebookInput(options.persistence, notebookId, profile, options);
  return cached?.data ?? clean;
}

export async function loadNotebookListCached(
  adapter: NotebookLmCliAdapter,
  options: NotebookCacheOptions = {},
): Promise<NotebookListItem[]> {
  const notebooks = await loadNotebookList(adapter);
  if (options.persistence) {
    options.persistence.writeCache(
      notebookListCacheKey(options.profile, options),
      notebooks,
      options.ttlSeconds ?? DEFAULT_CACHE_TTL_SECONDS,
    );
  }
  return notebooks;
}

export function writeNotebookInputCache(
  persistence: TuiPersistence,
  input: NotebookTuiInput,
  notebookId: string,
  profile: string | undefined,
  options: NotebookCacheScope & { ttlSeconds?: number } = {},
): void {
  persistence.writeCache(
    notebookInputCacheKey(notebookId, profile, options),
    withoutCacheDiagnostics(input),
    options.ttlSeconds ?? DEFAULT_CACHE_TTL_SECONDS,
  );
}

function notebookInputCacheKey(
  notebookId: string,
  profile: string | undefined,
  scope: NotebookCacheScope,
): TuiCacheKey {
  return {
    kind: "notebook-input",
    parts: [repoPart(scope.repo), profilePart(profile), `notebook:${notebookId}`],
  };
}

function notebookListCacheKey(profile: string | undefined, scope: NotebookCacheScope): TuiCacheKey {
  return {
    kind: "notebook-list",
    parts: [repoPart(scope.repo), profilePart(profile)],
  };
}

function repoPart(repo: string | undefined): string {
  return repo ? `repo:${resolve(repo)}` : "repo:<none>";
}

function profilePart(profile: string | undefined): string {
  return `profile:${profile || "default"}`;
}

function withCacheDiagnostics(input: NotebookTuiInput, hit: TuiCacheHit<unknown>): NotebookTuiInput {
  return {
    ...input,
    diagnostics: {
      ...input.diagnostics,
      cacheStatus: hit.status,
      cacheAgeSeconds: hit.ageSeconds,
      cacheUpdatedAt: hit.createdAt,
    },
  };
}

function withoutCacheDiagnostics(input: NotebookTuiInput): NotebookTuiInput {
  const diagnostics = { ...input.diagnostics };
  delete diagnostics.cacheStatus;
  delete diagnostics.cacheAgeSeconds;
  delete diagnostics.cacheUpdatedAt;
  return {
    ...input,
    diagnostics,
  };
}
