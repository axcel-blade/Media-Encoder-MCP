import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PROJECT_ROOT, type AppConfig } from "./config/index.js";
import { registerPrompts } from "./mcp/prompts/index.js";
import { registerResources } from "./mcp/resources/index.js";
import { registerTools } from "./mcp/tools/index.js";
import type { ToolContext } from "./mcp/tools/registry.js";
import type { AppAdapter } from "./media-encoder/adapter.js";
import { installedApps, NOT_INSTALLED, systemPresets } from "./media-encoder/app.js";
import { AppBridge } from "./media-encoder/bridge.js";
import { MockAdapter } from "./media-encoder/mock-adapter.js";
import { PresetLibrary } from "./media-encoder/presets.js";
import { JOB_PRESETS, ScriptAdapter } from "./media-encoder/script-adapter.js";
import { ToolError } from "./utils/errors.js";
import { PathPolicy } from "./utils/paths.js";

/** The version comes from package.json, so a release changes only one file. */
const pkg = JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf8")) as { name: string; version: string };
export const SERVER_INFO = { name: pkg.name, version: pkg.version };

export function createServer(config: AppConfig, adapter: AppAdapter = config.adapter === "mock" ? new MockAdapter() : new ScriptAdapter(), overrides: Partial<ToolContext> = {}): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      "Controls Adobe Media Encoder: converts, trims, resizes and joins video and audio. Start with media_encoder_status, and start_media_encoder if it is not connected. " +
      "Encoding runs in the background: follow it with wait_for_jobs, and report a file as finished only when its job is done. Every result states its source (media-encoder or mock). " +
      "The queue is shared with the user, so starting it also encodes items they added. stop_queue and clear_queue need confirm: true after asking the user.",
  });
  const app = () => installedApps(config.appPath)[0];
  const presets = new PresetLibrary(() => {
    const found = app();
    if (!found) throw new ToolError("NOT_FOUND", NOT_INSTALLED);
    return systemPresets(found);
  });
  const ctx: ToolContext = { bridge: new AppBridge(adapter, config.timeoutMs), config, paths: new PathPolicy(config.allowedPaths), app, presets, presetFolder: JOB_PRESETS, ...overrides };
  registerTools(server, ctx);
  registerResources(server, ctx);
  registerPrompts(server);
  return server;
}
