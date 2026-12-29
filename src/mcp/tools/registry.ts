import { statSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { z, ZodRawShape } from "zod";
import type { AppConfig } from "../../config/index.js";
import type { InstalledApp } from "../../media-encoder/app.js";
import type { AppBridge } from "../../media-encoder/bridge.js";
import type { PresetLibrary } from "../../media-encoder/presets.js";
import { ToolError, toToolError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import type { PathPolicy } from "../../utils/paths.js";

export interface ToolContext {
  bridge: AppBridge;
  config: AppConfig;
  paths: PathPolicy;
  /** The newest installed Media Encoder. */
  app: () => InstalledApp | undefined;
  presets: PresetLibrary;
  /** Where the presets of single jobs go. */
  presetFolder: string;
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
export const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const text = (body: unknown) => ({ type: "text" as const, text: JSON.stringify(body, null, 2) });

/** Register a tool. Results always name their source, and failures come back as typed errors. */
export function defineTool<S extends ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  def: {
    name: string;
    title: string;
    description: string;
    input: S;
    annotations: ToolAnnotations;
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>;
  },
): void {
  const { name, title, description, annotations } = def;
  const run = async (args: z.objectOutputType<S, z.ZodTypeAny>): Promise<CallToolResult> => {
    try {
      const result = await def.handler(args);
      const warnings = ctx.bridge.source === "mock" ? ["MOCK: Media Encoder was not used. This result is simulated."] : [];
      const body = text({ ok: true, tool: name, source: ctx.bridge.source, data: result, warnings });
      return { content: [body] };
    } catch (err) {
      const error = toToolError(err);
      logger.warn("tool error", { tool: name, code: error.code, message: error.message });
      return { isError: true, content: [text({ ok: false, tool: name, error: error.toJSON() })] };
    }
  };
  server.registerTool(name, { title, description, inputSchema: def.input, annotations }, run as never);
}

export function requireConfirm(confirmed: boolean, what: string): void {
  if (!confirmed) throw new ToolError("CONFIRMATION_REQUIRED", `${what} Ask the user, then call again with confirm: true.`);
}

export function existingFile(ctx: ToolContext, path: string): string {
  const full = ctx.paths.resolve(path, { mustExist: true });
  if (!statSync(full).isFile()) throw new ToolError("VALIDATION_ERROR", `This is a folder, not a file: ${full}`);
  return full;
}
