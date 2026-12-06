import { describe, expect, test } from "bun:test";
import { repoIndexChecking, repoIndexProjectionFromFreshness, repoRefreshIntervalMs, shouldOfferRepoUpload } from "./repo-index";

describe("repo index projection", () => {
  test("projects stale changed paths into an uploadable TUI status", () => {
    const projection = repoIndexProjectionFromFreshness({
      status: "reuse-index-stale",
      relevant_changed_paths: ["README.md", "src/index.ts"],
      uploaded_age_seconds: 42,
    });

    expect(projection).toMatchObject({
      status: "stale",
      changedPathCount: 2,
      changedPathPreview: ["README.md", "src/index.ts"],
      uploadedAgeSeconds: 42,
      message: "2 changed paths not uploaded",
      uploadable: true,
    });
    expect(shouldOfferRepoUpload(projection)).toBe(true);
  });

  test("keeps fresh and first-upload approval distinct", () => {
    expect(repoIndexProjectionFromFreshness({ status: "fresh-fingerprint" })).toMatchObject({
      status: "fresh",
      uploadable: false,
    });
    expect(repoIndexProjectionFromFreshness({ status: "needs-first-upload-approval" })).toMatchObject({
      status: "needs-first-upload-approval",
      uploadable: true,
    });
  });

  test("marks manual and timed checks as non-uploading projections", () => {
    expect(repoIndexChecking({
      status: "stale",
      changedPathCount: 3,
      changedPathPreview: ["a.ts"],
      message: "3 changed paths not uploaded",
      uploadable: true,
    })).toMatchObject({
      status: "checking",
      changedPathCount: 3,
      changedPathPreview: ["a.ts"],
      uploadable: false,
    });
  });

  test("normalizes repo refresh intervals and allows disabling polling", () => {
    expect(repoRefreshIntervalMs(undefined)).toBe(30000);
    expect(repoRefreshIntervalMs(5)).toBe(5000);
    expect(repoRefreshIntervalMs(0)).toBeUndefined();
  });
});
