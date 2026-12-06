#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";


import demoFixture from "./demo-fixture";
import { loadNotebookInputCached, readCachedNotebookInput } from "./cached-live";
import { useNotebookInput } from "./live";
import { NotebookLmCliAdapter } from "./notebooklm";
import { TuiPersistence } from "./persistence";
import { createRepoIndexAdapter } from "./repo-index";
import { createNotebookState, snapshot, type NotebookTuiInput } from "./state";
import { renderNotebook, runNotebookTui } from "./ui";

type CliOptions = {
  help: boolean;
  demo: boolean;
  smoke: boolean;
  cache: boolean;
  notebookId?: string;
  repo?: string;
  profile?: string;
  width: number;
  height: number;
  cacheTtlSeconds: number;
  repoRefreshSeconds?: number;
};

export type NotebookTuiCliRuntime = {
  notebooklmCommand?: string[];
};

export async function runNotebookTuiCli(
  argv = process.argv.slice(2),
  runtime: NotebookTuiCliRuntime = {},
): Promise<void> {
  const options = parseArgs(argv);
  if (options.help) {
    printHelp();
    return;
  }
  if (options.demo) {
    const state = createNotebookState(readDemoFixture());
    console.log(renderNotebook(snapshot(state), {
      width: options.width,
      height: options.height,
    }));
    return;
  }
  if (options.smoke) {
    await runSmoke(options, runtime);
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    printHelp();
    throw new Error("notebooklm-tui requires a TTY unless --demo or --smoke is used");
  }

  const notebookId = options.notebookId ?? (options.repo ? readConfiguredNotebookId(options.repo) : undefined);
  const notebooklmCommand = runtime.notebooklmCommand ?? notebooklmCommandFromEnv();
  const adapter = new NotebookLmCliAdapter({
    command: notebooklmCommand,
    profile: options.profile,
  });
  const persistence = options.cache ? new TuiPersistence() : undefined;
  const cached = persistence && notebookId
    ? readCachedNotebookInput(persistence, notebookId, options.profile, { repo: options.repo })
    : undefined;
  const initialLoad = notebookId
    ? (options.cache
      ? loadNotebookInputCached(adapter, notebookId, options.profile, {
        persistence,
        repo: options.repo,
        ttlSeconds: options.cacheTtlSeconds,
      })
      : useNotebookInput(adapter, notebookId, options.profile))
    : undefined;
  const state = createNotebookState(cached?.data ?? {
    notebook: {
      id: notebookId ?? "select-notebook",
      title: notebookId ? "Loading notebook" : "Select notebook",
      profile: options.profile,
    },
    loading: Boolean(notebookId),
    diagnostics: {
      profile: options.profile,
      authStatus: "unknown",
      cacheStatus: cached ? cached.status : undefined,
      cacheAgeSeconds: cached?.ageSeconds,
      cacheUpdatedAt: cached?.createdAt,
      repairCommand: "notebooklm auth check --test",
    },
  });
  await runNotebookTui(state, {
    initialLoad,
    askAdapter: adapter,
    notebookAdapter: adapter,
    persistence,
    repo: options.repo,
    cacheTtlSeconds: options.cacheTtlSeconds,
    repoRefreshSeconds: options.repoRefreshSeconds,
    repoIndexAdapter: options.repo ? createRepoIndexAdapter() : undefined,
  });
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    help: false,
    demo: false,
    smoke: false,
    cache: true,
    width: 110,
    height: 30,
    cacheTtlSeconds: 120,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--demo") {
      options.demo = true;
    } else if (arg === "--smoke") {
      options.smoke = true;
    } else if (arg === "--notebook" || arg === "-n") {
      options.notebookId = readValue(argv, ++index, arg);
    } else if (arg === "--repo") {
      options.repo = resolve(readValue(argv, ++index, arg));
    } else if (arg === "--profile" || arg === "-p") {
      options.profile = readValue(argv, ++index, arg);
    } else if (arg === "--no-cache") {
      options.cache = false;
    } else if (arg === "--cache-ttl-seconds") {
      options.cacheTtlSeconds = Number(readValue(argv, ++index, arg));
    } else if (arg === "--repo-refresh-seconds") {
      options.repoRefreshSeconds = Number(readValue(argv, ++index, arg));
    } else if (arg === "--width") {
      options.width = Number(readValue(argv, ++index, arg));
    } else if (arg === "--height") {
      options.height = Number(readValue(argv, ++index, arg));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function printHelp(): void {
  console.log(`notebooklm-tui

Usage:
  notebooklm-tui [--repo <path>] [--notebook <id>] [--profile <name>]
  notebooklm-tui --demo [--width <cols>] [--height <rows>]
  notebooklm-tui --notebook <id> --smoke [--profile <name>]

Bins:
  notebooklm-tui
  nlm-tui

Options:
  --repo           Memdex repo root. Reads .memdex/config.json when --notebook is omitted.
  --notebook, -n   Initial NotebookLM notebook id. Every adapter command passes -n explicitly.
  --profile, -p    Forward profile to notebooklm as -p <profile>.
  --no-cache       Disable ~/.memdex/tui preferences and TTL data cache.
  --cache-ttl-seconds  TTL for NotebookLM projection cache entries.
  --repo-refresh-seconds  Interval for repo freshness polling; 0 disables polling.
  --demo           Render fixture-backed Sources / Chat / Studio / Jobs surface and exit.
  --smoke          Run conditional real CLI smoke. Requires --notebook and valid notebooklm auth.
  --help, -h       Print this help.

Auth:
  notebooklm-tui never collects Google credentials or tokens. Run notebooklm auth check --test externally.
`);
}

async function runSmoke(options: CliOptions, runtime: NotebookTuiCliRuntime = {}): Promise<void> {
  if (!options.notebookId) {
    throw new Error("--smoke requires --notebook <id>");
  }
  const notebooklmCommand = runtime.notebooklmCommand ?? notebooklmCommandFromEnv();
  const adapter = new NotebookLmCliAdapter({
    command: notebooklmCommand,
    profile: options.profile,
  });
  const metadata = await adapter.run(adapter.metadata(options.notebookId));
  const sources = await adapter.run(adapter.listSources(options.notebookId));
  const failed = [metadata, sources].filter((result) => result.exitCode !== 0);
  if (failed.length > 0) {
    for (const result of failed) {
      console.error(result.stderr || `${result.command.commandPreview} failed`);
    }
    throw new Error("NotebookLM smoke failed");
  }
  console.log("NotebookLM smoke passed: metadata and source list commands exited 0");
}

export function readConfiguredNotebookId(repo: string): string {
  const configPath = resolve(repo, ".memdex", "config.json");
  if (!existsSync(configPath)) {
    throw new Error(`memdex repo is not initialized: ${configPath} missing. Run memdex init --repo ${repo} --create-notebook.`);
  }
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const notebookId = String(config?.notebooklm?.notebook_id || "").trim();
  if (!notebookId) {
    throw new Error(`notebooklm.notebook_id missing in ${configPath}. Run memdex init --repo ${repo} --create-notebook or pass --notebook <id>.`);
  }
  return notebookId;
}

function readDemoFixture(): NotebookTuiInput {
  return demoFixture;
}

function readValue(argv: string[], index: number, flag: string): string {
  const value = argv[index];
  if (!value) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

function notebooklmCommandFromEnv(): string[] | undefined {
  const value = process.env.NOTEBOOKLM_BIN?.trim();
  return value ? shellSplit(value) : undefined;
}

function shellSplit(value: string): string[] {
  const parts: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    parts.push(match[1] ?? match[2] ?? match[3]);
  }
  return parts;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runNotebookTuiCli().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
