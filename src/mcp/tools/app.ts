import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { NOT_INSTALLED } from "../../media-encoder/app.js";
import { FORMATS } from "../../media-encoder/formats.js";
import { findFormat } from "../../media-encoder/presets.js";
import { OPENED_BY_USER } from "../../media-encoder/script-adapter.js";
import { file } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { defineTool, existingFile, READ_ONLY, WRITE, type ToolContext } from "./registry.js";

const START_TIMEOUT_MS = 50_000;

export function registerAppTools(server: McpServer, ctx: ToolContext): void {
  const { adapter } = ctx.bridge;

  defineTool(server, ctx, {
    name: "media_encoder_status",
    title: "Media Encoder status",
    description: "Check whether Media Encoder is connected, and whether its queue is running. Call this first.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => {
      const base = { allowedFolders: ctx.paths.allowedRoots, installed: ctx.app()?.version ?? null };
      if (await adapter.connected()) return { connected: true, ...(await ctx.bridge.run("status", {})), ...base };
      return { connected: false, ...base, next: (await adapter.appRunning()) ? OPENED_BY_USER : "Call start_media_encoder." };
    },
  });

  defineTool(server, ctx, {
    name: "start_media_encoder",
    title: "Start Media Encoder",
    description: "Open Media Encoder and connect to it. Only a copy opened this way can be controlled. Does nothing when it is already connected.",
    input: {},
    annotations: { ...WRITE, idempotentHint: true },
    handler: async () => {
      if (!(await adapter.connected())) {
        if (await adapter.appRunning()) throw new ToolError("APP_UNAVAILABLE", OPENED_BY_USER);
        const app = ctx.app();
        if (!app) throw new ToolError("NOT_FOUND", NOT_INSTALLED);
        await adapter.start(app.path, START_TIMEOUT_MS);
      }
      return { connected: true, ...(await ctx.bridge.run("status", {})) };
    },
  });

  defineTool(server, ctx, {
    name: "list_formats",
    title: "List formats",
    description: "List the formats Media Encoder can write, with their file extension. Works while Media Encoder is closed.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => FORMATS.map(({ name, extension, kind }) => ({ name, extension, kind })),
  });

  defineTool(server, ctx, {
    name: "list_presets",
    title: "List presets",
    description: "Find presets: the user's own and those that come with Media Encoder. Works while Media Encoder is closed.",
    input: {
      format: z.string().max(100).optional().describe("Only presets for this format"),
      search: z.string().max(100).optional().describe('Words that the name or description must contain, such as "youtube 1080"'),
      limit: z.number().int().min(1).max(200).default(50),
    },
    annotations: READ_ONLY,
    handler: async ({ format, search, limit }) => {
      const wanted = format === undefined ? undefined : findFormat(format).name;
      const words = (search ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const found = ctx.presets.list().filter((p) => {
        const text = `${p.name} ${p.comment} ${p.format}`.toLowerCase();
        return (!wanted || p.format === wanted) && words.every((word) => text.includes(word));
      });
      return { total: found.length, presets: found.slice(0, limit).map(({ id, name, format, origin, comment }) => ({ id, name, format, origin, comment: comment || undefined })) };
    },
  });

  defineTool(server, ctx, {
    name: "get_media_info",
    title: "Get media info",
    description: "Read the size, frame rate, length, audio and codec of a video, audio or image file. Also useful to check a finished file.",
    input: { path: file },
    annotations: READ_ONLY,
    handler: async ({ path }) => {
      const full = existingFile(ctx, path);
      const info = await ctx.bridge.run("media_info", { path: full });
      if (!Object.keys(info).length) throw new ToolError("NOT_SUPPORTED", `Media Encoder cannot read this file: ${full}`);
      return { path: full, ...info };
    },
  });
}
