import { setTimeout as sleep } from "node:timers/promises";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Job } from "../../media-encoder/adapter.js";
import { confirm } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { defineTool, DESTRUCTIVE, READ_ONLY, requireConfirm, WRITE, type ToolContext } from "./registry.js";

const POLL_MS = 500;

export function describeJob(job: Job): Record<string, unknown> {
  return {
    id: job.id,
    state: job.state,
    percent: Math.round(job.progress * 100),
    sources: job.sources,
    output: job.output,
    error: job.error || undefined,
    seconds: job.started && job.finished ? Math.round((job.finished - job.started) / 100) / 10 : undefined,
  };
}

const isOpen = (job: Job) => job.state === "queued" || job.state === "encoding";

export function registerQueueTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "list_jobs",
    title: "List jobs",
    description:
      "List the jobs added by this server since Media Encoder was started, with their state: queued, encoding, done, failed or stopped. Media Encoder does not report items the user added.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => ({ queue: (await ctx.bridge.run("status", {})).queue, jobs: (await ctx.bridge.run("jobs", {})).map(describeJob) }),
  });

  defineTool(server, ctx, {
    name: "wait_for_jobs",
    title: "Wait for jobs",
    description: "Wait until jobs are finished, and return their state. Returns early when all are finished or the queue stands still. The output of a stopped or failed job can be an unfinished file. For long jobs, call it again.",
    input: {
      ids: z.array(z.string().max(100)).max(500).optional().describe("Jobs to wait for. Default: all that are not finished"),
      timeout_seconds: z.number().int().min(1).max(50).default(30).describe("Longest wait"),
    },
    annotations: READ_ONLY,
    handler: async ({ ids, timeout_seconds }) => {
      const until = Date.now() + timeout_seconds * 1000;
      let wanted = ids;
      for (let first = true; ; first = false) {
        const { queue } = await ctx.bridge.run("status", {});
        const all = await ctx.bridge.run("jobs", {});
        wanted ??= all.filter(isOpen).map((job) => job.id);
        const unknown = wanted.find((id) => !all.some((job) => job.id === id));
        if (unknown) throw new ToolError("NOT_FOUND", `No job ${unknown}. Media Encoder forgets jobs when it is closed. See list_jobs.`);
        const jobs = all.filter((job) => wanted!.includes(job.id));
        const finished = !jobs.some(isOpen);
        // The queue can still be stopped in the moment after it was started.
        const idle = !first && (queue === "stopped" || queue === "paused");
        if (finished || idle || Date.now() + POLL_MS > until) return { finished, queue, jobs: jobs.map(describeJob) };
        await sleep(first ? 1000 : POLL_MS);
      }
    },
  });

  defineTool(server, ctx, {
    name: "start_queue",
    title: "Start queue",
    description: "Start the queue, or continue it after a pause. Encodes everything that is waiting, also items the user added in Media Encoder.",
    input: {},
    annotations: WRITE,
    handler: () => ctx.bridge.run("start", {}),
  });

  defineTool(server, ctx, {
    name: "pause_queue",
    title: "Pause queue",
    description: "Pause encoding. start_queue continues it.",
    input: {},
    annotations: WRITE,
    handler: () => ctx.bridge.run("pause", {}),
  });

  defineTool(server, ctx, {
    name: "stop_queue",
    title: "Stop queue",
    description: "Stop encoding. The item that is being encoded is given up, and can leave an unfinished file. Items that have not started stay in the queue.",
    input: { confirm },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      requireConfirm(args.confirm, "This gives up the item that is being encoded, also if the user added it.");
      return ctx.bridge.run("stop", {});
    },
  });

  defineTool(server, ctx, {
    name: "clear_queue",
    title: "Clear queue",
    description: "Remove all items from the queue in Media Encoder, finished or not. Files on disk are not deleted. The queue must be stopped.",
    input: { confirm },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      requireConfirm(args.confirm, "This empties the whole queue in Media Encoder, including items the user added.");
      return ctx.bridge.run("clear", {});
    },
  });
}
