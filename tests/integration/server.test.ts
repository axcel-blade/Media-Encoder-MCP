import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { call, connect } from "../helpers/client.js";

describe("server", () => {
  let client: Client;
  let root: string;
  let dir: string;

  beforeEach(async () => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), "media-encoder-mcp-")));
    dir = join(root, "Müller Videos");
    mkdirSync(dir, { recursive: true });
    for (const name of ["a.mov", "b.mov", "bad.txt", "a;b.mov", "shot_01.png", "shot_02.png", "shot_03.png", "other_01.png"]) writeFileSync(join(dir, name), name);
    writeFileSync(join(root, "secret.mov"), "");
    client = await connect(root, { ALLOWED_PATHS: dir });
  });
  afterEach(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });

  const fails = async (code: string, tool: string, args: Record<string, unknown>) => expect((await call(client, tool, args)).error?.code, tool).toBe(code);
  const jobPreset = (id: string) => readFileSync(join(root, "job presets", `${id}.epr`), "utf8");

  it("describes and annotates every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(14);
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.annotations?.readOnlyHint, tool.name).toBeTypeOf("boolean");
    }
  });

  it("reports its state", async () => {
    expect((await call(client, "media_encoder_status")).data).toMatchObject({ connected: true, installed: "2027", allowedFolders: [dir] });
    expect((await call(client, "start_media_encoder")).data).toMatchObject({ connected: true });
    expect((await call(client, "get_media_info", { path: "a.mov" })).data).toMatchObject({ width: 1920, duration: 60 });
    await fails("NOT_SUPPORTED", "get_media_info", { path: "bad.txt" });
  });

  it("lists formats and presets", async () => {
    expect((await call(client, "list_formats")).data).toContainEqual({ name: "H.264", extension: "mp4", kind: "video" });
    expect((await call(client, "list_presets", { search: "default QUICK" })).data).toMatchObject({ total: 1, presets: [{ name: "Default QuickTime", origin: "system" }] });
    expect((await call(client, "list_presets", { limit: 1 })).data).toMatchObject({ total: 4, presets: [{}] });
    await fails("NOT_FOUND", "list_presets", { format: "nope" });
  });

  it("encodes files next to their source and follows the jobs", async () => {
    const { data } = await call(client, "encode_files", { files: ["a.mov", "b.mov"], format: "mp4" });
    expect(data).toMatchObject({ queueStarted: true, jobs: [{ output: join(dir, "a.mp4"), preset: "Default H.264" }, { output: join(dir, "b.mp4") }] });
    const { data: done } = await call(client, "wait_for_jobs", { ids: data.jobs.map((j: { id: string }) => j.id) });
    expect(done).toMatchObject({ finished: true, jobs: [{ state: "done", percent: 100, seconds: 1.5 }, { state: "done" }] });
    expect((await call(client, "wait_for_jobs")).data).toMatchObject({ finished: true, jobs: [] });
    await fails("FILE_EXISTS", "encode_files", { files: ["a.mov"], format: "mp4" });
    await fails("NOT_FOUND", "wait_for_jobs", { ids: ["x"] });
  });

  it("gives each job its own preset, and works out the missing side", async () => {
    const encode = async (name: string, more: object) => (await call(client, "encode_files", { files: ["a.mov"], output_folder: "new", output_name: name, format: "mp4", start: false, ...more })).data.jobs[0].id as string;
    const small = jobPreset(await encode("small", { width: 640 }));
    expect(small).toMatch(/Width<\/ParamIdentifier><ParamValue>640</);
    expect(small).toMatch(/Height<\/ParamIdentifier><ParamValue>360</);
    expect(jobPreset(await encode("same", {}))).toMatch(/Width<\/ParamIdentifier><ParamValue>1920</);
    expect((await call(client, "list_jobs")).data.jobs).toMatchObject([{ state: "queued", percent: 0 }, { state: "queued" }]);
    await fails("FILE_EXISTS", "encode_files", { files: ["b.mov"], output_folder: "new", output_name: "SAME", format: "mp4" });
  });

  it("checks the range", async () => {
    const encode = { files: ["a.mov"], output_name: "part", format: "mp4" };
    for (const range of [{ start_seconds: 5, end_seconds: 5 }, { start_seconds: 60 }, { end_seconds: 61 }]) await fails("VALIDATION_ERROR", "encode_files", { ...encode, ...range });
    expect((await call(client, "encode_files", { ...encode, start_seconds: 5 })).ok).toBe(true);
  });

  it("goes on when one of several files fails", async () => {
    const { data } = await call(client, "encode_files", { files: ["a.mov", "bad.txt", "none.mov", "../secret.mov"], output_folder: "new", format: "mp4" });
    expect(data.jobs).toHaveLength(1);
    expect(data.failed).toMatchObject([{ code: "APP_ERROR", message: expect.stringContaining("Could not read") }, { code: "FILE_NOT_FOUND" }, { code: "PATH_NOT_ALLOWED" }]);
    await fails("APP_ERROR", "encode_files", { files: ["bad.txt"], format: "mp4", output_folder: "new" });
  });

  it("stays inside the allowed folders", async () => {
    await fails("PATH_NOT_ALLOWED", "encode_files", { files: ["../secret.mov"], format: "mp4" });
    await fails("PATH_NOT_ALLOWED", "encode_files", { files: ["a.mov"], format: "mp4", output_folder: ".." });
    await fails("PATH_NOT_ALLOWED", "join_files", { files: ["a.mov", "b.mov"], format: "mp4", output: "../c.mp4" });
    await fails("PATH_NOT_ALLOWED", "get_media_info", { path: "../secret.mov" });
    expect((await client.callTool({ name: "encode_files", arguments: { files: ["a.mov"], format: "mp4", output_name: "../x" } })).isError).toBe(true);
    expect(existsSync(join(root, "c.mp4"))).toBe(false);
  });

  it("joins files", async () => {
    expect((await call(client, "join_files", { files: ["b.mov", "a.mov"], output: "ab.v1", format: "mp4" })).data.job).toMatchObject({ sources: [join(dir, "b.mov"), join(dir, "a.mov")], output: join(dir, "ab.v1.mp4") });
    await fails("NOT_SUPPORTED", "join_files", { files: ["a.mov", "a;b.mov"], output: "c", format: "mp4" });
  });

  it("uses numbered images, and does not mix with existing ones", async () => {
    expect((await call(client, "encode_image_sequence", { first_image: "shot_02.png", output: "shot.mp4", format: "mp4" })).data.job).toMatchObject({ images: 2, output: join(dir, "shot.mp4") });
    await fails("VALIDATION_ERROR", "encode_image_sequence", { first_image: "a.mov", output: "x", format: "mp4" });
    await fails("FILE_EXISTS", "encode_files", { files: ["a.mov"], output_name: "shot_", format: "png" });
    expect((await call(client, "encode_files", { files: ["a.mov"], output_name: "sho", format: "png" })).ok).toBe(true);
  });

  it("asks before it stops or clears the queue", async () => {
    await call(client, "encode_files", { files: ["a.mov"], format: "mp4", start: false });
    await fails("CONFIRMATION_REQUIRED", "stop_queue", {});
    await fails("CONFIRMATION_REQUIRED", "clear_queue", {});
    expect((await call(client, "clear_queue", { confirm: true })).data).toEqual({ removedJobs: 1 });
    expect((await call(client, "start_queue")).data).toEqual({ started: true });
    expect((await call(client, "pause_queue")).ok).toBe(true);
    expect((await call(client, "stop_queue", { confirm: true })).ok).toBe(true);
    expect(readdirSync(dir)).not.toContain("a.mp4");
  });

  it("offers the jobs as a resource, and a prompt", async () => {
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(["media-encoder://jobs"]);
    const [content] = (await client.readResource({ uri: "media-encoder://jobs" })).contents as { text: string }[];
    expect(JSON.parse(content!.text)).toBeTruthy();
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["deliver_video"]);
  });
});
