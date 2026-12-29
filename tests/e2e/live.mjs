// Tests the built server in the real Media Encoder. Build first, close Media Encoder, then run:
//   node tests/e2e/live.mjs <empty test folder> <video>
// The video must be at least 25 seconds long and have sound. The test empties the queue in Media Encoder at the end.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [folder, sample] = process.argv.slice(2);
if (!folder || !sample) {
  console.error("Usage: node tests/e2e/live.mjs <empty test folder> <video>");
  process.exit(2);
}
if (existsSync(folder) && readdirSync(folder).length) {
  console.error(`Not empty: ${folder}`);
  process.exit(2);
}
// Names that break easily: a space, a letter outside ASCII, and % signs, which ExtendScript decodes.
const work = join(folder, "Müller test");
const out = join(work, "out");
mkdirSync(out, { recursive: true });
const video = join(work, "clip 100%25 é.mp4");
copyFileSync(sample, video);
const broken = join(work, "broken.mp4");
writeFileSync(broken, "not a video");

const client = new Client({ name: "live-test", version: "0" });
const root = join(import.meta.dirname, "..", "..");
await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, "dist", "index.js")], env: { ...process.env, ALLOWED_PATHS: folder }, stderr: "ignore" }));

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
  const body = JSON.parse(result.content[0].text);
  if (!body.ok) throw Object.assign(new Error(`${body.error.code}: ${body.error.message}`), { code: body.error.code });
  if (body.source !== "media-encoder") throw new Error("The mock answered, not Media Encoder");
  return body.data;
}

let passed = 0;
const failures = [];
async function test(name, work) {
  const from = Date.now();
  try {
    const note = await work();
    passed++;
    console.log(`ok    ${name}${note ? ` (${note})` : ""} ${Date.now() - from} ms`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL  ${name}: ${err.message}`);
  }
}
function equal(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${what}: ${JSON.stringify(actual)} instead of ${JSON.stringify(expected)}`);
}
function near(actual, expected, tolerance, what) {
  if (!(Math.abs(Number(actual) - expected) <= tolerance)) throw new Error(`${what}: ${actual} instead of ${expected}`);
}
async function rejects(code, work) {
  try {
    await work();
  } catch (err) {
    if (err.code === code) return err.message;
    throw err;
  }
  throw new Error(`Expected ${code}`);
}
/** Waits for jobs and checks that they are done. */
async function finish(ids, state = "done") {
  for (let i = 0; i < 6; i++) {
    const result = await call("wait_for_jobs", { ids, timeout_seconds: 20 });
    if (!result.finished) continue;
    for (const job of result.jobs) if (job.state !== state) throw new Error(`${job.output} is ${job.state}: ${job.error}`);
    return result.jobs;
  }
  throw new Error("The jobs did not finish");
}
/** Checks a finished file with ffprobe, which knows nothing of Media Encoder. */
function probe(file) {
  const json = execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8" });
  const { streams, format } = JSON.parse(json);
  const picture = streams.find((s) => s.codec_type === "video");
  const [n, d] = (picture?.r_frame_rate ?? "0/1").split("/").map(Number);
  return { codec: picture?.codec_name, width: picture?.width, height: picture?.height, rate: n / d, duration: Number(format.duration), bitrate: Number(format.bit_rate) / 1e6, sound: streams.some((s) => s.codec_type === "audio") };
}
async function encode(args) {
  const { jobs } = await call("encode_files", { files: [video], output_folder: out, ...args });
  await finish(jobs.map((j) => j.id));
  return probe(jobs[0].output);
}
const PART = { start_seconds: 20, end_seconds: 21 };

await test("status before the start", async () => {
  const status = await call("media_encoder_status");
  if (!status.connected && !status.next.includes("start_media_encoder")) throw new Error("No hint how to start");
  return `connected: ${status.connected}, installed: ${status.installed}`;
});
await test("start Media Encoder", async () => (await call("start_media_encoder")).version);
if (failures.length) process.exit(1);
await test("starting again does nothing", async () => void equal((await call("start_media_encoder")).connected, true, "connected"));

await test("list_presets", async () => {
  const { total, presets } = await call("list_presets", { format: "H.264", search: "youtube 1080" });
  equal(presets[0].format, "H.264", "format");
  return `${total}: ${presets[0].name}`;
});
let source;
await test("get_media_info", async () => {
  source = await call("get_media_info", { path: video });
  near(source.duration, probe(video).duration, 0.1, "duration");
  return `${source.width}x${source.height}, ${source.frameRate} fps, ${source.duration} s`;
});
await test("get_media_info of sound and an image", async () => {
  const [sound, image] = [join(work, "tone.wav"), join(work, "still é 50%20.png")];
  execFileSync("ffmpeg", ["-v", "error", "-i", video, "-t", "2", sound]);
  execFileSync("ffmpeg", ["-v", "error", "-i", video, "-frames:v", "1", image]);
  const info = await call("get_media_info", { path: sound });
  near(info.duration, 2, 0.1, "duration");
  equal(info.width, undefined, "width of sound");
  equal(Number((await call("get_media_info", { path: image })).width), Number(source.width), "width");
});
await test("get_media_info of a file that is not media", () => rejects("NOT_SUPPORTED", () => call("get_media_info", { path: broken })));
const width = Number(source?.width);
const height = Number(source?.height);
const rate = Number(source?.frameRate);

await test("trim with the default preset", async () => {
  const file = await encode({ output_name: "trim", format: "mp4", ...PART });
  equal([file.codec, file.width, file.height, file.rate, file.sound], ["h264", width, height, rate, true], "file");
  near(file.duration, 1, 0.1, "duration");
});
await test("without a range, the whole file is encoded after a trimmed one", async () => {
  const file = await encode({ output_name: "whole", format: "mp3" });
  near(file.duration, Number(source.duration), 0.3, "duration");
});
await test("size, frame rate and bitrate", async () => {
  const file = await encode({ output_name: "custom", format: "H.264", width: 320, height: 240, frame_rate: 30, bitrate_mbps: 0.5, ...PART });
  equal([file.width, file.height, file.rate], [320, 240, 30], "file");
  if (file.bitrate > 1.2) throw new Error(`bitrate ${file.bitrate}`);
  return `${file.bitrate.toFixed(2)} Mbps`;
});
await test("only the frame rate, 23.976", async () => {
  const file = await encode({ output_name: "rate", format: "H.264", frame_rate: 23.976, ...PART });
  equal([file.width, file.height], [width, height], "size");
  near(file.rate, 24000 / 1001, 0.001, "rate");
});
await test("only the width keeps the shape", async () => {
  const file = await encode({ output_name: "width", format: "H.264", width: 426, ...PART });
  equal([file.width, file.height, file.rate], [426, Math.round((426 * height) / width / 2) * 2, rate], "file");
});
await test("different settings side by side do not mix", async () => {
  const jobs = [];
  for (const [name, args] of [["a", { width: 200, height: 200, start_seconds: 1, end_seconds: 2 }], ["b", { start_seconds: 3, end_seconds: 5 }], ["c", { width: 400, height: 100, frame_rate: 12, start_seconds: 0, end_seconds: 1.5 }]]) {
    jobs.push(...(await call("encode_files", { files: [video], output_folder: out, output_name: `side ${name}`, format: "H.264", start: false, ...args })).jobs);
  }
  equal((await call("list_jobs")).jobs.slice(-3).map((j) => j.state), ["queued", "queued", "queued"], "states");
  equal((await call("start_queue")).started, true, "started");
  await finish(jobs.map((j) => j.id));
  const files = jobs.map((j) => probe(j.output));
  equal(files.map((f) => [f.width, f.height, f.rate]), [[200, 200, rate], [width, height, rate], [400, 100, 12]], "files");
  files.forEach((f, i) => near(f.duration, [1, 2, 1.5][i], 0.15, "duration"));
});
await test("preset by name", async () => {
  const file = await encode({ output_name: "preset", preset: "YouTube 720p HD", ...PART });
  equal([file.width, file.height], [1280, 720], "size");
});
await test("ProRes", async () => {
  const file = await encode({ output_name: "prores", preset: "Apple ProRes 422 LT", format: "QuickTime", width: 640, height: 360, ...PART });
  equal([file.codec, file.width, file.height], ["prores", 640, 360], "file");
});
await test("animated GIF", async () => {
  const file = await encode({ output_name: "anim", format: "gif", width: 160, frame_rate: 10, ...PART });
  equal([file.codec, file.width, file.rate], ["gif", 160, 10], "file");
});
let images = [];
await test("image sequence out", async () => {
  await call("encode_files", { files: [video], output_folder: join(work, "png"), output_name: "shot_", format: "PNG", ...PART }).then(({ jobs }) => finish(jobs.map((j) => j.id)));
  images = readdirSync(join(work, "png")).filter((n) => n.endsWith(".png")).sort();
  equal(images.length, Math.round(rate), "images");
  await rejects("FILE_EXISTS", () => call("encode_files", { files: [video], output_folder: join(work, "png"), output_name: "shot_", format: "PNG" }));
  return `${images[0]} to ${images.at(-1)}`;
});
await test("encode_image_sequence", async () => {
  const { job } = await call("encode_image_sequence", { first_image: join(work, "png", images[0]), output: join(out, "sequence.mp4"), format: "H.264" });
  equal(job.images, images.length, "images");
  await finish([job.id]);
  const file = probe(job.output);
  equal([file.width, file.height], [width, height], "size");
  near(file.duration * file.rate, images.length, 1, "frames");
  return `${file.rate.toFixed(2)} fps`;
});
await test("join_files", async () => {
  const { job } = await call("join_files", { files: [join(out, "trim.mp4"), join(out, "side b.mp4")], output: join(out, "joined"), format: "H.264" });
  await finish([job.id]);
  near(probe(job.output).duration, 3, 0.2, "duration");
});
await test("several files, one of them broken", async () => {
  const result = await call("encode_files", { files: [broken, join(out, "trim.mp4")], output_folder: join(work, "audio"), format: "wav" });
  equal([result.jobs.length, result.failed.length], [1, 1], "jobs and failures");
  await finish(result.jobs.map((j) => j.id));
  return result.failed[0].message;
});
await test("every format", async () => {
  const formats = await call("list_formats");
  const jobs = [];
  for (const { name } of formats) {
    jobs.push(...(await call("encode_files", { files: [video], output_folder: join(work, "formats"), output_name: name.replace(/[^\w.]+/g, "-"), format: name, start: false, start_seconds: 20, end_seconds: 20.5 })).jobs);
  }
  await call("start_queue");
  await finish(jobs.map((j) => j.id));
  const written = readdirSync(join(work, "formats"));
  const missing = jobs.filter((j) => !existsSync(j.output) && !written.some((name) => name.startsWith(basename(j.output, extname(j.output))) && name.endsWith(extname(j.output))));
  equal(missing.map((j) => j.format), [], "formats without a file");
  return `${formats.length} formats`;
});
await test("jobs resource", async () => {
  const { contents } = await client.readResource({ uri: "media-encoder://jobs" });
  equal(JSON.parse(contents[0].text).jobs, (await call("list_jobs")).jobs, "jobs");
});
await test("an existing file is not replaced", () => rejects("FILE_EXISTS", () => encode({ output_name: "trim", format: "mp4" })));
await test("HEVC is refused", () => rejects("NOT_SUPPORTED", () => encode({ output_name: "hevc", format: "HEVC (H.265)" })));
await test("a range outside the file is refused", () => rejects("VALIDATION_ERROR", () => encode({ output_name: "late", format: "mp4", start_seconds: 9999 })));
await test("a size for sound is refused", () => rejects("NOT_SUPPORTED", () => encode({ output_name: "sound", format: "mp3", width: 100, height: 100 })));

await test("add while the queue runs, pause, continue and stop", async () => {
  const slow = { files: [video], output_folder: out, format: "H.264", width: 7680, height: 4320, frame_rate: 60 };
  const first = (await call("encode_files", { ...slow, output_name: "slow 1" })).jobs[0];
  for (let i = 0; i < 40 && (await call("list_jobs")).jobs.at(-1).state !== "encoding"; i++) await new Promise((r) => setTimeout(r, 250));
  const second = (await call("encode_files", { files: [video], output_folder: out, output_name: "after", format: "H.264", ...PART })).jobs[0];
  equal((await call("pause_queue")).paused, true, "paused");
  const paused = await call("wait_for_jobs", { timeout_seconds: 5 });
  equal([paused.queue, paused.finished, paused.jobs.length], ["paused", false, 2], "while paused");
  const percent = paused.jobs.find((j) => j.id === first.id).percent;
  equal((await call("start_queue")).started, true, "continued");
  await new Promise((r) => setTimeout(r, 1500));
  await rejects("CONFIRMATION_REQUIRED", () => call("stop_queue"));
  await call("stop_queue", { confirm: true });
  await finish([first.id], "stopped");
  await call("start_queue");
  await finish([second.id]);
  equal(probe(second.output).height, height, "height of the next job");
  return `paused at ${percent} %`;
});
await test("a source that disappears fails", async () => {
  const gone = join(work, "gone.mp4");
  copyFileSync(join(out, "trim.mp4"), gone);
  const { jobs } = await call("encode_files", { files: [gone], output_folder: out, output_name: "from gone", format: "mp4", start: false });
  rmSync(gone);
  await call("start_queue");
  const [job] = await finish([jobs[0].id], "failed");
  return job.error;
});
await test("clear_queue", async () => {
  await call("encode_files", { files: [video], output_folder: out, output_name: "never", format: "mp4", start: false });
  await rejects("CONFIRMATION_REQUIRED", () => call("clear_queue"));
  equal((await call("clear_queue", { confirm: true })).removedJobs, 1, "removed");
});

await client.close();
console.log(`\n${passed} passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
