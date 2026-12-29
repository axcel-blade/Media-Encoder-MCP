import { existsSync, writeFileSync } from "node:fs";
import { ToolError } from "../utils/errors.js";
import type { AppAdapter, Job, NewItem, Operation, Operations, QueueState } from "./adapter.js";

type Handlers = { [O in Operation]: (args: Operations[O]["args"]) => Operations[O]["result"] };

/** Stand-in for Media Encoder, for automated tests. Encoding a job writes a small text file. */
export class MockAdapter implements AppAdapter {
  readonly source = "mock";
  private jobs: Job[] = [];
  private queue: QueueState = "stopped";
  private errors: { source: string; message: string }[] = [];

  private readonly handlers: Handlers = {
    status: () => ({ version: "0.0.0-mock", queue: this.queue, openJobs: this.jobs.filter((j) => j.state === "queued").length }),
    media_info: ({ path }) => (path.endsWith(".txt") ? {} : { width: 1920, height: 1080, parX: 1, parY: 1, frameRate: "25.000", duration: 60 }),
    add: ({ source, ...item }) => this.add(item, [source]),
    join: ({ sources, ...item }) => this.add(item, sources),
    sequence: ({ first, ...item }) => this.add(item, [first]),
    add_errors: () => this.errors.splice(0),
    start: () => {
      for (const job of this.jobs.filter((j) => j.state === "queued")) {
        writeFileSync(job.output, "mock");
        Object.assign(job, { state: "done", progress: 1, started: 1000, finished: 2500 });
      }
      return { started: true };
    },
    pause: () => ({ paused: this.queue === "running" }),
    stop: () => ({ stopped: true }),
    clear: () => {
      const open = this.jobs.filter((j) => j.state === "queued");
      this.jobs = this.jobs.filter((j) => !open.includes(j));
      return { removedJobs: open.length };
    },
    jobs: () => this.jobs,
  };

  async connected(): Promise<boolean> {
    return true;
  }

  async appRunning(): Promise<boolean> {
    return true;
  }

  async start(): Promise<void> {}

  async run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    return (this.handlers[op] as (a: Operations[O]["args"]) => Operations[O]["result"])(args);
  }

  private add(item: NewItem, sources: string[]): { id: string | null } {
    if (!existsSync(item.preset)) throw new ToolError("FILE_NOT_FOUND", `Not found: ${item.preset}`);
    const bad = sources.find((s) => s.endsWith(".txt"));
    if (bad) {
      this.errors.push({ source: bad, message: "Could not read from source" });
      return { id: null };
    }
    this.jobs.push({ id: item.id, sources, output: item.output, state: "queued", progress: 0, error: null, started: null, finished: null });
    return { id: item.id };
  }
}
