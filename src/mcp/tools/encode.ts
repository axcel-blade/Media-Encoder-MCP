import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { NewItem } from "../../media-encoder/adapter.js";
import type { Format } from "../../media-encoder/formats.js";
import { writeJobPreset, type VideoChanges } from "../../media-encoder/presets.js";
import { encoding, file, range, start } from "../../schemas/common.js";
import { ToolError, toToolError } from "../../utils/errors.js";
import { defineTool, existingFile, WRITE, type ToolContext } from "./registry.js";

type Encoding = { [K in keyof typeof encoding]?: z.infer<(typeof encoding)[K]> };
const IMAGES = [".png", ".jpg", ".jpeg", ".tif", ".tiff", ".tga", ".bmp", ".dpx", ".exr", ".gif", ".psd"];

/** A file name split into its text and the number at its end. */
const numbered = (stem: string) => /^([^]*?)(\d+)$/.exec(stem);

/** Where Media Encoder will write. Its own way with a name that is taken would be to add a number. */
async function newOutput(ctx: ToolContext, wanted: string, format: Format): Promise<string> {
  const extension = extname(wanted).toLowerCase();
  const path = extension === `.${format.extension}` ? wanted : `${wanted}.${format.extension}`;
  const full = ctx.paths.resolve(path);
  const stem = basename(full, extname(full));
  // Media Encoder numbers the files of an image sequence: name00.png, name01.png.
  const taken =
    format.kind === "images"
      ? existsSync(dirname(full)) && readdirSync(dirname(full)).some((name) => extname(name).toLowerCase() === extname(full).toLowerCase() && name.startsWith(stem) && /^\d*$/.test(basename(name, extname(name)).slice(stem.length)))
      : existsSync(full);
  if (taken) throw new ToolError("FILE_EXISTS", `File already exists: ${full}. Choose another name or folder.`);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if ((await ctx.bridge.run("jobs", {})).some((job) => (job.state === "queued" || job.state === "encoding") && same(job.output, full))) {
    throw new ToolError("FILE_EXISTS", `A waiting job already writes this file: ${full}. Choose another name or folder.`);
  }
  return ctx.paths.resolveOutput(full);
}

async function videoChanges(ctx: ToolContext, args: Encoding, source: string): Promise<VideoChanges> {
  const changes: VideoChanges = { width: args.width, height: args.height, frameRate: args.frame_rate, bitrate: args.bitrate_mbps };
  if (!changes.width === !changes.height) return changes;
  const info = await ctx.bridge.run("media_info", { path: source });
  const shape = (Number(info.width) * Number(info.parX ?? 1)) / (Number(info.height) * Number(info.parY ?? 1));
  if (!(shape > 0 && Number.isFinite(shape))) throw new ToolError("VALIDATION_ERROR", `The size of the source is unknown, so give both width and height: ${source}`);
  const even = (value: number) => Math.max(16, Math.round(value / 2) * 2);
  changes.width ??= even(changes.height! * shape);
  changes.height ??= even(changes.width / shape);
  return changes;
}

async function customRange(ctx: ToolContext, source: string, from: number | undefined, to: number | undefined): Promise<{ start?: number; end?: number }> {
  if (from === undefined && to === undefined) return {};
  const duration = Number((await ctx.bridge.run("media_info", { path: source })).duration);
  if (!(duration > 0)) throw new ToolError("VALIDATION_ERROR", `The length of the source is unknown, so it cannot be trimmed: ${source}`);
  const begin = from ?? 0;
  const end = to ?? duration;
  if (begin >= end || end > duration + 0.05) throw new ToolError("VALIDATION_ERROR", `The range ${begin} to ${end} s does not fit the source, which is ${duration} s long`);
  return { start: begin, end: Math.min(end, duration) };
}

/** Adds one job. `send` passes it to Media Encoder. */
async function addJob(
  ctx: ToolContext,
  args: Encoding,
  source: string,
  output: string,
  send: (item: NewItem) => Promise<{ id: string | null }>,
): Promise<{ id: string; output: string; format: string; preset: string }> {
  const { preset, format } = ctx.presets.find(args.format, args.preset);
  const path = await newOutput(ctx, output, format);
  const id = randomUUID();
  const file = writeJobPreset(ctx.presetFolder, id, preset, await videoChanges(ctx, args, source));
  const added = await send({ id, preset: file, output: path });
  if (added.id === null) {
    const reasons = await ctx.bridge.run("add_errors", {});
    throw new ToolError("APP_ERROR", `Media Encoder did not accept ${source}: ${reasons.at(-1)?.message ?? "it gave no reason"}`);
  }
  return { id, output: path, format: format.name, preset: preset.name };
}

async function startQueue(ctx: ToolContext, wanted: boolean): Promise<{ queueStarted: boolean }> {
  return { queueStarted: wanted && (await ctx.bridge.run("start", {})).started };
}

export function registerEncodeTools(server: McpServer, ctx: ToolContext): void {
  defineTool(server, ctx, {
    name: "encode_files",
    title: "Encode files",
    description:
      "Convert video or audio files, with the same settings for each: other format, size, frame rate or bitrate, or only a part of it. Existing files are never replaced. " +
      "Returns one job per file at once; encoding goes on in the background, so follow it with wait_for_jobs.",
    input: {
      files: z.array(file).min(1).max(100).describe("Files to convert"),
      output_folder: file.optional().describe("Folder for the new files. Default: the folder of each source"),
      output_name: z.string().min(1).max(200).regex(/^[^\\/:*?"<>|\p{Cc}]+$/u, "Not a usable file name").optional().describe("Name of the new file without folder, for a single source. Default: the name of the source"),
      ...encoding,
      ...range,
      start,
    },
    annotations: WRITE,
    handler: async (args) => {
      if (args.output_name !== undefined && args.files.length > 1) throw new ToolError("VALIDATION_ERROR", "output_name works for a single file only");
      // A wrong format or preset is the same mistake for every file.
      ctx.presets.find(args.format, args.preset);
      const jobs = [];
      const failed = [];
      for (const path of args.files) {
        try {
          const source = existingFile(ctx, path);
          const output = join(args.output_folder ?? dirname(source), args.output_name ?? basename(source, extname(source)));
          const part = await customRange(ctx, source, args.start_seconds, args.end_seconds);
          jobs.push({ source, ...(await addJob(ctx, args, source, output, (item) => ctx.bridge.run("add", { ...item, ...part, source }))) });
        } catch (err) {
          const { code, message } = toToolError(err);
          // Without a connection, every other file fails the same way.
          if (["APP_NOT_RUNNING", "APP_UNAVAILABLE", "APP_TIMEOUT", "OUTCOME_UNKNOWN"].includes(code) || args.files.length === 1) throw err;
          failed.push({ path, code, message });
        }
      }
      if (!jobs.length) throw new ToolError(failed[0]!.code, failed[0]!.message, { failed });
      return { jobs, ...(failed.length ? { failed } : {}), ...(await startQueue(ctx, args.start)) };
    },
  });

  defineTool(server, ctx, {
    name: "join_files",
    title: "Join files",
    description: "Join video or audio files into one file, in the given order. An existing file is never replaced. Encoding goes on in the background, so follow it with wait_for_jobs.",
    input: { files: z.array(file).min(2).max(100).describe("Files to join, in order"), output: file.describe("Path of the new file"), ...encoding, start },
    annotations: WRITE,
    handler: async (args) => {
      const sources = args.files.map((path) => existingFile(ctx, path));
      const separator = sources.find((path) => path.includes(";"));
      if (separator) throw new ToolError("NOT_SUPPORTED", `Media Encoder cannot join files with a semicolon in their path: ${separator}`);
      const job = await addJob(ctx, args, sources[0]!, args.output, (item) => ctx.bridge.run("join", { ...item, sources }));
      return { job: { sources, ...job }, ...(await startQueue(ctx, args.start)) };
    },
  });

  defineTool(server, ctx, {
    name: "encode_image_sequence",
    title: "Encode image sequence",
    description:
      "Make a video from numbered images such as shot_001.png, shot_002.png. Media Encoder decides how many images make a second (its default for image sequences). " +
      "An existing file is never replaced. Encoding goes on in the background, so follow it with wait_for_jobs.",
    input: { first_image: file.describe("The first image. All images with the same name and the following numbers are used"), output: file.describe("Path of the new file"), ...encoding, start },
    annotations: WRITE,
    handler: async (args) => {
      const first = existingFile(ctx, args.first_image);
      const extension = extname(first);
      if (!IMAGES.includes(extension.toLowerCase())) throw new ToolError("VALIDATION_ERROR", `Not an image: ${first}`);
      const parts = numbered(basename(first, extension));
      if (!parts) throw new ToolError("VALIDATION_ERROR", `The name must end with a number, such as shot_001.png: ${first}`);
      const folder = dirname(first);
      const images = readdirSync(folder).filter((name) => {
        const other = extname(name).toLowerCase() === extension.toLowerCase() ? numbered(basename(name, extname(name))) : null;
        return other?.[1] === parts[1] && Number(other![2]) >= Number(parts[2]) && statSync(join(folder, name)).isFile();
      }).length;
      const job = await addJob(ctx, args, first, args.output, (item) => ctx.bridge.run("sequence", { ...item, folder, first }));
      return { job: { firstImage: first, images, ...job }, ...(await startQueue(ctx, args.start)) };
    },
  });
}
