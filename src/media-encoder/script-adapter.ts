import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PROJECT_ROOT } from "../config/index.js";
import { ToolError, type ErrorCode } from "../utils/errors.js";
import type { AppAdapter, Operation, Operations } from "./adapter.js";
import { isAppRunning } from "./app.js";

export const PROTOCOL = 1;
const POLL_MS = 25;
/** The script reports every 2 seconds. Work in Media Encoder can hold it up. */
const ALIVE_MS = 15_000;
/** How often to check that Media Encoder is still open while waiting for an answer. */
const CHECK_APP_MS = 5000;
const LEFTOVER_MS = 60 * 60 * 1000;

export const SCRIPT_NAME = "media-encoder-mcp.jsx";

/** Where server and script exchange files. Not in AppData: Windows gives Store apps their own copy of it. */
export const EXCHANGE_FOLDER = join(homedir(), ".media-encoder-mcp", "app");

/** Media Encoder reads a preset when it adds the item. */
export const JOB_PRESETS = join(homedir(), ".media-encoder-mcp", "presets");

export const OPENED_BY_USER =
  "Media Encoder is open, but this server cannot reach it: only a copy that start_media_encoder opened can be controlled. Ask the user to close Media Encoder (its queue is kept), then call start_media_encoder. If start_media_encoder opened it, it is busy or shows a dialog.";

interface Answer {
  ok: boolean;
  result?: unknown;
  error?: { code: ErrorCode; message: string };
}

/** Runs operations through the script in Media Encoder (media-encoder-scripts/media-encoder-mcp.jsx), by exchanging files with it. */
export class ScriptAdapter implements AppAdapter {
  readonly source = "media-encoder";
  private readonly requests: string;
  private readonly responses: string;

  constructor(
    private readonly root = EXCHANGE_FOLDER,
    private readonly startWaitMs = 3000,
    readonly appRunning: () => Promise<boolean> = isAppRunning,
  ) {
    this.requests = join(root, "requests");
    this.responses = join(root, "responses");
  }

  async run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]> {
    this.prepare();
    const deadline = Date.now() + timeoutMs;
    await this.needScript(Math.min(deadline, Date.now() + this.startWaitMs));

    // The script runs requests in name order.
    const id = `${Date.now().toString(16).padStart(12, "0")}-${randomUUID()}`;
    const request = join(this.requests, `${id}.json`);
    const response = join(this.responses, `${id}.json`);
    // Renamed when complete, so the script never sees half a file.
    await writeFile(`${request}.tmp`, toAscii(JSON.stringify({ op, args, expiresAt: deadline })), { encoding: "utf8", mode: 0o600 });
    await rename(`${request}.tmp`, request);

    let checkApp = Date.now() + CHECK_APP_MS;
    while (Date.now() < deadline) {
      const text = await readIfReady(response);
      if (text !== undefined) {
        await rm(response, { force: true });
        const answer = JSON.parse(text) as Answer;
        if (answer.ok) return answer.result as Operations[O]["result"];
        throw new ToolError(answer.error?.code ?? "APP_ERROR", answer.error?.message ?? "Unknown error");
      }
      if (Date.now() > checkApp) {
        if (!(await this.appRunning())) {
          await rm(request, { force: true });
          throw new ToolError("APP_NOT_RUNNING", `Media Encoder was closed before it answered "${op}". Call start_media_encoder.`);
        }
        checkApp = Date.now() + CHECK_APP_MS;
      }
      await sleep(POLL_MS);
    }

    // Deleting the request withdraws it. If that fails, the script has already taken it.
    const withdrawn = await rm(request).then(() => true, () => false);
    if (withdrawn) {
      throw new ToolError("APP_TIMEOUT", `Media Encoder did not start "${op}" within ${timeoutMs / 1000} s, and nothing was changed. A dialog is probably open in Media Encoder: ask the user to close it.`);
    }
    throw new ToolError("OUTCOME_UNKNOWN", `"${op}" started but did not finish within ${timeoutMs / 1000} s. It may still finish: check list_jobs before trying again.`);
  }

  private prepare(): void {
    for (const dir of [this.requests, this.responses]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const name of readdirSync(dir)) {
        const file = join(dir, name);
        const info = statSync(file, { throwIfNoEntry: false });
        if (info && Date.now() - info.mtimeMs > LEFTOVER_MS) rmSync(file, { force: true });
      }
    }
  }

  async connected(): Promise<boolean> {
    const status = this.status();
    if (status?.protocol !== PROTOCOL || Date.now() - status.time > ALIVE_MS) return false;
    // The report can be the last one of a copy that was closed.
    return this.appRunning();
  }

  async start(app: string, timeoutMs: number): Promise<void> {
    this.prepare();
    const script = join(this.root, SCRIPT_NAME);
    writeFileSync(script, scriptText(this.root), { mode: 0o600 });
    const launched = Date.now();
    // The documented way to hand Media Encoder a script. It only works for a copy that is not open yet.
    const child = spawn(app, ["--console", "es.processFile", script], { detached: true, stdio: "ignore" });
    const failed = new Promise<never>((_, reject) => child.on("error", (err) => reject(new ToolError("APP_ERROR", `Media Encoder could not be started: ${err.message}`))));
    child.unref();
    await Promise.race([failed, this.waitForScript(launched, launched + timeoutMs)]);
  }

  private async waitForScript(since: number, until: number): Promise<void> {
    for (;;) {
      if ((this.status()?.time ?? 0) > since) return;
      if (Date.now() > until) {
        throw new ToolError("APP_TIMEOUT", "Media Encoder was started but does not answer yet. Ask the user whether it shows a dialog or a sign-in window, then check media_encoder_status.");
      }
      await sleep(200);
    }
  }

  private async needScript(until: number): Promise<void> {
    for (;;) {
      const status = this.status();
      if (status && Date.now() - status.time < ALIVE_MS) {
        if (status.protocol === PROTOCOL) return;
        throw new ToolError("APP_UNAVAILABLE", "Media Encoder was started by another version of this server. Ask the user to close it, then call start_media_encoder.");
      }
      if (Date.now() > until) {
        if (await this.appRunning()) throw new ToolError("APP_UNAVAILABLE", OPENED_BY_USER);
        throw new ToolError("APP_NOT_RUNNING", "Media Encoder is not open. Call start_media_encoder.");
      }
      await sleep(200);
    }
  }

  private status(): { protocol: number; time: number } | undefined {
    try {
      return JSON.parse(readFileSync(join(this.root, "status.json"), "utf8")) as { protocol: number; time: number };
    } catch {
      return undefined;
    }
  }
}

/** The script for Media Encoder, with the folder it exchanges files in. */
export function scriptText(exchange: string): string {
  const source = readFileSync(join(PROJECT_ROOT, "media-encoder-scripts", SCRIPT_NAME), "utf8");
  return source.replace('"@MEDIA_ENCODER_FOLDER@"', () => toAscii(JSON.stringify(exchange.replaceAll("\\", "/"))));
}

/** ExtendScript evaluates the text, and characters such as U+2028 are not allowed in its strings. */
export const toAscii = (json: string) => json.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

async function readIfReady(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (err) {
    // Windows reports EBUSY or EPERM while the script is still renaming the file.
    if (["ENOENT", "EBUSY", "EPERM", "EACCES"].includes((err as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw err;
  }
}
