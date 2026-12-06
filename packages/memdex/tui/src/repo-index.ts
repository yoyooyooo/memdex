import { ensureIndex } from "../../src/ensure";
import type { JsonObject } from "../../src/common";

export type RepoIndexStatus =
  | "unknown"
  | "fresh"
  | "stale"
  | "checking"
  | "uploading"
  | "uploaded"
  | "needs-first-upload-approval"
  | "auto-refresh-disabled"
  | "not-initialized"
  | "failed";

export type RepoIndexProjection = {
  status: RepoIndexStatus;
  changedPathCount: number;
  changedPathPreview: string[];
  uploadedAgeSeconds?: number;
  message: string;
  uploadable: boolean;
  rawStatus?: string;
  error?: string;
};

export type RepoIndexAdapter = {
  check(repo: string): Promise<RepoIndexProjection>;
  upload(repo: string): Promise<RepoIndexProjection>;
};

const FRESH_STATUSES: Record<string, true> = {
  "fresh-ttl": true,
  "fresh-fingerprint": true,
  "fresh-bundle-hash": true,
};
const STALE_STATUSES: Record<string, true> = {
  "reuse-index-stale": true,
  "stale-throttled": true,
};

export function createRepoIndexAdapter(): RepoIndexAdapter {
  return {
    async check(repo) {
      const freshness = await ensureIndex(repo, {
        command: "tui",
        returnUninitialized: true,
        reuseOnly: true,
      });
      return repoIndexProjectionFromFreshness(freshness);
    },
    async upload(repo) {
      const freshness = await ensureIndex(repo, {
        command: "tui",
        force: true,
        yes: true,
        returnUninitialized: true,
      });
      return repoIndexProjectionFromFreshness(freshness);
    },
  };
}

export function repoIndexProjectionFromFreshness(freshness: JsonObject): RepoIndexProjection {
  const rawStatus = String(freshness.status || "unknown");
  const changedPathPreview = Array.isArray(freshness.relevant_changed_paths)
    ? freshness.relevant_changed_paths.slice(0, 5).map(String)
    : [];
  const changedPathCount = Array.isArray(freshness.relevant_changed_paths)
    ? freshness.relevant_changed_paths.length
    : 0;
  const uploadedAgeSeconds = typeof freshness.uploaded_age_seconds === "number"
    ? freshness.uploaded_age_seconds
    : undefined;

  if (FRESH_STATUSES[rawStatus]) {
    return {
      status: "fresh",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: "repo index fresh",
      uploadable: false,
      rawStatus,
    };
  }
  if (STALE_STATUSES[rawStatus]) {
    return {
      status: "stale",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: `${changedPathCount} changed paths not uploaded`,
      uploadable: true,
      rawStatus,
    };
  }
  if (rawStatus === "uploaded") {
    return {
      status: "uploaded",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: "repo index uploaded",
      uploadable: false,
      rawStatus,
    };
  }
  if (rawStatus === "needs-first-upload-approval") {
    return {
      status: "needs-first-upload-approval",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: "first upload needs approval",
      uploadable: true,
      rawStatus,
    };
  }
  if (rawStatus === "auto-refresh-disabled") {
    return {
      status: "auto-refresh-disabled",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: "auto refresh disabled",
      uploadable: true,
      rawStatus,
    };
  }
  if (rawStatus === "not-initialized") {
    return {
      status: "not-initialized",
      changedPathCount,
      changedPathPreview,
      uploadedAgeSeconds,
      message: "repo not initialized",
      uploadable: false,
      rawStatus,
    };
  }
  return {
    status: "unknown",
    changedPathCount,
    changedPathPreview,
    uploadedAgeSeconds,
    message: rawStatus,
    uploadable: false,
    rawStatus,
  };
}

export function repoIndexFailure(error: unknown): RepoIndexProjection {
  const message = error instanceof Error ? error.message : String(error);
  return {
    status: "failed",
    changedPathCount: 0,
    changedPathPreview: [],
    message,
    uploadable: false,
    error: message,
  };
}

export function repoIndexChecking(previous?: RepoIndexProjection): RepoIndexProjection {
  return {
    status: "checking",
    changedPathCount: previous?.changedPathCount ?? 0,
    changedPathPreview: previous?.changedPathPreview ?? [],
    uploadedAgeSeconds: previous?.uploadedAgeSeconds,
    message: "checking repo index",
    uploadable: false,
  };
}

export function repoRefreshIntervalMs(seconds: number | undefined): number | undefined {
  const value = seconds ?? 30;
  if (!Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.max(1, Math.floor(value)) * 1000;
}

export function repoIndexUploading(previous?: RepoIndexProjection): RepoIndexProjection {
  return {
    status: "uploading",
    changedPathCount: previous?.changedPathCount ?? 0,
    changedPathPreview: previous?.changedPathPreview ?? [],
    uploadedAgeSeconds: previous?.uploadedAgeSeconds,
    message: "uploading repo index",
    uploadable: false,
  };
}

export function shouldOfferRepoUpload(projection?: RepoIndexProjection): boolean {
  return Boolean(projection?.uploadable);
}
