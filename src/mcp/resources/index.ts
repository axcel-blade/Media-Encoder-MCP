import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { describeJob } from "../tools/queue.js";
import type { ToolContext } from "../tools/registry.js";

export function registerResources(server: McpServer, ctx: ToolContext): void {
  server.registerResource(
    "jobs",
    "media-encoder://jobs",
    { title: "Encoding jobs", description: "The jobs added by this server, with their state", mimeType: "application/json" },
    async (uri) => {
      const jobs = (await ctx.bridge.run("jobs", {})).map(describeJob);
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ source: ctx.bridge.source, jobs }, null, 2) }] };
    },
  );
}
