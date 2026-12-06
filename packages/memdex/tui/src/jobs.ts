export type JobKind =
  | "source-add"
  | "source-wait"
  | "source-detail"
  | "ask"
  | "chat-config"
  | "history"
  | "note"
  | "artifact-generate"
  | "artifact-wait"
  | "download"
  | "export"
  | "research"
  | "share"
  | "auth-check"
  | "repo-check"
  | "repo-upload";

export type JobStatus = "queued" | "running" | "ready" | "failed" | "canceled";

export type Job = {
  id: string;
  kind: JobKind;
  status: JobStatus;
  commandPreview: string;
  targetNotebookId: string;
  targetSourceId?: string;
  targetArtifactId?: string;
  createdAt: string;
  updatedAt: string;
  error?: string;
};

export type JobInput = {
  id?: string;
  kind: JobKind;
  commandPreview: string;
  targetNotebookId: string;
  targetSourceId?: string;
  targetArtifactId?: string;
  now?: string;
};

export type JobQueue = {
  jobs: Job[];
};

let nextJobId = 1;

export function createJob(input: JobInput): Job {
  const now = input.now ?? new Date(0).toISOString();
  return {
    id: input.id ?? `job-${nextJobId++}`,
    kind: input.kind,
    status: "queued",
    commandPreview: input.commandPreview,
    targetNotebookId: input.targetNotebookId,
    targetSourceId: input.targetSourceId,
    targetArtifactId: input.targetArtifactId,
    createdAt: now,
    updatedAt: now,
  };
}

export function createJobQueue(jobs: Job[] = []): JobQueue {
  return {
    jobs: jobs.map((job) => ({ ...job })),
  };
}

export function enqueueJob(queue: JobQueue, job: Job): void {
  queue.jobs.push({ ...job });
}

export function startJob(queue: JobQueue, id: string, now = new Date(0).toISOString()): boolean {
  return updateJob(queue, id, { status: "running", updatedAt: now, error: undefined });
}

export function finishJob(queue: JobQueue, id: string, now = new Date(0).toISOString()): boolean {
  return updateJob(queue, id, { status: "ready", updatedAt: now, error: undefined });
}

export function failJob(
  queue: JobQueue,
  id: string,
  error: string,
  now = new Date(0).toISOString(),
): boolean {
  return updateJob(queue, id, { status: "failed", updatedAt: now, error });
}

export function cancelJob(queue: JobQueue, id: string, now = new Date(0).toISOString()): boolean {
  return updateJob(queue, id, { status: "canceled", updatedAt: now });
}

export function activeJobs(queue: JobQueue): Job[] {
  return queue.jobs.filter((job) => job.status === "queued" || job.status === "running");
}

export function latestError(queue: JobQueue): string | undefined {
  return [...queue.jobs].reverse().find((job) => job.error)?.error;
}

export function jobStatusCounts(queue: JobQueue): Record<JobStatus, number> {
  return queue.jobs.reduce<Record<JobStatus, number>>(
    (counts, job) => {
      counts[job.status] += 1;
      return counts;
    },
    { queued: 0, running: 0, ready: 0, failed: 0, canceled: 0 },
  );
}

function updateJob(queue: JobQueue, id: string, patch: Partial<Job>): boolean {
  const index = queue.jobs.findIndex((job) => job.id === id);
  if (index === -1) {
    return false;
  }
  queue.jobs[index] = {
    ...queue.jobs[index],
    ...patch,
  };
  return true;
}
