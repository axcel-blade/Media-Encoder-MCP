import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scriptText, toAscii } from "../../src/media-encoder/script-adapter.js";

// Runs the script for Media Encoder with stand-ins for ExtendScript's files and Media Encoder's objects. What Media Encoder
// itself does is tested by tests/e2e/live.mjs.

let root: string;
let task: string;
let context: vm.Context;
let app: ReturnType<typeof fakeApp>;

class Folder {
  path: string;
  constructor(path: string) {
    this.path = decodeURIComponent(path);
  }
  get exists() {
    return existsSync(this.path) && statSync(this.path).isDirectory();
  }
  get fsName() {
    return this.path;
  }
  create() {
    mkdirSync(this.path, { recursive: true });
    return true;
  }
  getFiles(mask: string) {
    return readdirSync(this.path).filter((n) => n.endsWith(mask.slice(1))).map((n) => new File(join(this.path, n).replaceAll("%", "%25")));
  }
}
class File {
  path: string;
  private text = "";
  private mode = "";
  constructor(path: string) {
    this.path = decodeURIComponent(path);
  }
  get exists() {
    return existsSync(this.path);
  }
  get name() {
    return basename(this.path);
  }
  open(mode: string) {
    this.mode = mode;
    this.text = "";
    return true;
  }
  read() {
    return readFileSync(this.path, "utf8");
  }
  write(text: string) {
    this.text += text;
  }
  close() {
    if (this.mode === "w") writeFileSync(this.path, this.text);
  }
  remove() {
    if (!existsSync(this.path)) return false;
    rmSync(this.path);
    return true;
  }
  rename(name: string) {
    renameSync(this.path, join(dirname(this.path), name));
    return true;
  }
}


function events() {
  const listeners: Record<string, (event: object) => void> = {};
  return { addEventListener: (name: string, run: (event: object) => void) => void (listeners[name] = run), fire: (name: string, event: object) => listeners[name]!(event) };
}

function fakeApp() {
  const state = { queue: "stopped", log: "", refuse: false, info: {} as object | undefined, added: [] as unknown[][], ranges: [] as unknown[][], runs: 0 };
  const wrapper = { setWorkArea: (...range: unknown[]) => state.ranges.push(range) > 0, getLogOutput: () => state.log };
  const add = (...args: unknown[]) => (state.refuse ? null : (state.added.push(args), wrapper));
  const host = { ...events(), getBatchEncoderStatus: () => state.queue, isBatchRunning: () => state.queue === "running", runBatch: () => ++state.runs > 0, pauseBatch: () => true, stopBatch: () => true, getSourceInfo: () => state.info };
  const frontend = { ...events(), addFileToBatch: add, stitchFiles: add, addFileSequenceToBatch: (...args: unknown[]) => add(...args) !== null };
  return {
    state, host, frontend,
    getEncoderHost: () => host, getFrontend: () => frontend, getExporter: () => ({ removeAllBatchItems: () => true }),
    scheduleTask: (code: string, _ms: number, repeat: boolean) => {
      expect(repeat).toBe(true);
      task = code;
    },
  };
}

/** Runs what Media Encoder's repeating task runs. */
const turn = () => vm.runInContext(task, context);
const id = (n: number) => `00${n}-abc`;
const send = (n: number, body: unknown) => writeFileSync(join(root, "requests", `${id(n)}.json`), typeof body === "string" ? body : toAscii(JSON.stringify(body)));
const answer = (n: number) => {
  const file = join(root, "responses", `${id(n)}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { ok: boolean; result?: any; error?: { code: string; message: string } }) : undefined;
};
const later = () => Date.now() + 60_000;
const ask = (op: string, args: object = {}) => {
  send(9, { op, args, expiresAt: later() });
  turn();
  const given = answer(9)!;
  if (!given.ok) throw new Error(`${given.error!.code}: ${given.error!.message}`);
  return given.result;
};

describe("the script in Media Encoder", () => {
  let source: string;
  const out = (name: string) => join(root, name);
  const add = (job: string, output = out(`${job}.mp4`), more: object = {}) => ask("add", { id: job, source, preset: "p.epr", output, ...more });
  const states = () => Object.fromEntries((ask("jobs") as { id: string; state: string }[]).map((j) => [j.id, j.state]));
  const complete = (output: string, result: string) => app.host.fire("onItemEncodeComplete", { outputFilePath: output.replaceAll("\\", "/"), result });

  beforeEach(() => {
    root = join(mkdtempSync(join(tmpdir(), "jsx-")), "Müller 100%20");
    mkdirSync(root);
    source = join(root, "Zoë %41 \u2028.mp4");
    writeFileSync(source, "");
    app = fakeApp();
    context = vm.createContext({ app, File, Folder, $: {}, BridgeTalk: { appVersion: "27.0" } });
    (context.$ as { global: unknown }).global = context;
    vm.runInContext(scriptText(root), context);
    turn();
  });
  afterEach(() => rmSync(join(root, ".."), { recursive: true, force: true }));

  it("reports that it is alive", () => {
    expect(JSON.parse(readFileSync(join(root, "status.json"), "utf8"))).toMatchObject({ protocol: 1, version: "27.0" });
  });

  it("runs requests and removes them", () => {
    send(1, { op: "status", args: {}, expiresAt: later() });
    send(2, { op: "add", args: { id: "a", source, preset: "p", output: out("a.mp4") }, expiresAt: later() });
    turn();
    expect(answer(1)).toEqual({ ok: true, result: { version: "27.0", queue: "stopped", openJobs: 0 } });
    expect(answer(2)).toEqual({ ok: true, result: { id: "a" } });
    expect(app.state.added).toEqual([[source, "", "p", out("a.mp4")]]);
    expect(readdirSync(join(root, "requests"))).toEqual([]);
  });

  it("does not run expired requests, unknown operations or code", () => {
    send(1, { op: "start", args: {}, expiresAt: Date.now() - 1 });
    send(2, { op: "eval", args: {}, expiresAt: later() });
    send(3, { op: "toString", args: {}, expiresAt: later() });
    send(4, `(app.state.queue = "changed", {"op":"status","args":{},"expiresAt":${later()}})`);
    turn();
    expect(answer(1)).toBeUndefined();
    expect(app.state.runs).toBe(0);
    for (const n of [2, 3, 4]) expect(answer(n)?.error?.code).toBe("VALIDATION_ERROR");
    expect(app.state.queue).toBe("stopped");
  });

  it("goes on after an error", () => {
    rmSync(join(root, "requests"), { recursive: true });
    turn();
    mkdirSync(join(root, "requests"));
    expect(ask("status").queue).toBe("stopped");
  });

  it("always sets the range, because a new item takes over the last one", () => {
    add("a", undefined, { start: 1, end: 2.5 });
    add("b");
    expect(app.state.ranges).toEqual([[3, 1, 2.5], [0, 0, 0]]);
  });

  it("follows a job from start to end", () => {
    add("a");
    app.host.fire("onItemEncodingStarted", { outputFilePath: out("a.mp4").toUpperCase() });
    app.host.fire("onEncodingItemProgressUpdate", { progress: "0.5" });
    app.host.fire("onEncodingItemProgressUpdate", { progress: "0.2" });
    expect(ask("jobs")).toEqual([expect.objectContaining({ id: "a", sources: [source], state: "encoding", progress: 0.5, finished: null })]);
    complete(out("a.mp4"), "True");
    expect(ask("jobs")[0]).toMatchObject({ state: "done", progress: 1, error: null });
    expect(ask("status").openJobs).toBe(0);
  });

  it("tells failed jobs from stopped ones", () => {
    add("a");
    add("b");
    add("c");
    app.state.log = JSON.stringify({ time: "x", error: "Source was deleted", summary: [] });
    complete(out("a.mp4"), "False");
    app.state.log = JSON.stringify({ time: "x", error: "", summary: ["The Operation was interrupted by user"] });
    complete(out("b.mp4"), "False");
    app.state.queue = "running";
    complete(out("c.mp4"), "False");
    expect(states()).toEqual({ a: "failed", b: "stopped", c: "failed" });
    expect((ask("jobs") as { error: string }[]).map((j) => j.error)).toEqual(["Source was deleted", "", expect.stringContaining("could not encode")]);
  });

  it("recognizes a job by its name when Media Encoder writes another extension", () => {
    add("a", out("a.wmv"));
    complete(out("a.wma"), "True");
    expect(ask("jobs")[0]).toMatchObject({ state: "done", output: expect.stringMatching(/a\.wma$/) });
  });

  it("does not take the second report of a stopped item for another job", () => {
    add("a", out("same.mp4"));
    add("b", out("same.mov"));
    complete(out("same.mp4"), "False");
    complete(out("same.mp4"), "False");
    expect(states()).toEqual({ a: "stopped", b: "queued" });
  });

  it("ignores items of the user", () => {
    add("a");
    app.host.fire("onItemEncodingStarted", { outputFilePath: out("theirs.mp4") });
    app.host.fire("onEncodingItemProgressUpdate", { progress: 0.5 });
    complete(out("theirs.mp4"), "True");
    expect(ask("jobs")[0]).toMatchObject({ state: "queued", progress: 0 });
  });

  it("gives the reasons for refused items once", () => {
    app.state.refuse = true;
    expect(add("a")).toEqual({ id: null });
    app.frontend.fire("onBatchItemCreationFailed", { srcFilePath: source, error: "bad" });
    expect(ask("add_errors")).toEqual([{ source, message: "bad" }]);
    expect(ask("add_errors")).toEqual([]);
    expect(ask("sequence", { id: "s", folder: root, first: source, preset: "p", output: out("s.mp4") })).toEqual({ id: null });
    expect(ask("jobs")).toEqual([]);
    expect(() => ask("add", { id: "a", source: out("none.mp4"), preset: "p", output: "x" })).toThrow("FILE_NOT_FOUND");
  });

  it("joins files and adds image sequences", () => {
    ask("join", { id: "j", sources: [source, source], preset: "p", output: out("j.mp4") });
    ask("sequence", { id: "s", folder: root, first: source, preset: "p", output: out("s.mp4") });
    expect(app.state.added).toEqual([[`${source};${source}`, "", "p", out("j.mp4")], [root, source, "p", out("s.mp4")]]);
    expect(states()).toEqual({ j: "queued", s: "queued" });
  });

  it("does not start a queue that is running", () => {
    app.state.queue = "running";
    expect(ask("start")).toEqual({ started: true });
    expect(app.state.runs).toBe(0);
    app.state.queue = "paused";
    expect(ask("start")).toEqual({ started: true });
    expect(app.state.runs).toBe(1);
  });

  it("clears only a stopped queue, and keeps finished jobs in the list", () => {
    add("a");
    add("b");
    complete(out("a.mp4"), "True");
    app.state.queue = "running";
    expect(() => ask("clear")).toThrow("The queue is running");
    app.state.queue = "stopped";
    expect(ask("clear")).toEqual({ removedJobs: 1 });
    expect(states()).toEqual({ a: "done" });
  });

  it("does not repeat what Media Encoder makes up about a file", () => {
    const made = { width: 720, height: 480, frameRate: "29.970", duration: 2, sampleRate: 48000, numChannels: 2 };
    app.state.info = { ...made, description: `File Path: ${source}\nType: MPEG Movie\nImage Size: 720 x 480` };
    expect(ask("media_info", { path: source })).toMatchObject({ width: 720, duration: 2 });
    app.state.info = { ...made, description: "File Path: /x\nType: Waveform Audio" };
    expect(ask("media_info", { path: source })).toEqual({ duration: 2, sampleRate: 48000, numChannels: 2, description: expect.any(String) });
    app.state.info = { ...made, description: "" };
    expect(ask("media_info", { path: source })).toEqual({});
  });
});

it("offers exactly the operations that the server knows", () => {
  const known = [...readFileSync(join(import.meta.dirname, "../../src/media-encoder/adapter.ts"), "utf8").split("interface Operations {")[1]!.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
  const offered = [...scriptText("x").split("var operations = {")[1]!.split("\n};")[0]!.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
  expect(known).toHaveLength(11);
  expect(offered.sort()).toEqual(known.sort());
});
