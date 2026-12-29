import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTools } from "./app.js";
import { registerEncodeTools } from "./encode.js";
import { registerQueueTools } from "./queue.js";
import type { ToolContext } from "./registry.js";

export function registerTools(server: McpServer, ctx: ToolContext): void {
  registerAppTools(server, ctx);
  registerEncodeTools(server, ctx);
  registerQueueTools(server, ctx);
}
