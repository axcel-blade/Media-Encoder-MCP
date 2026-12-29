import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "deliver_video",
    {
      title: "Prepare a video for delivery",
      description: "Pick a preset, encode a video and check the result",
      argsSchema: { video: z.string().describe("Path of the video"), purpose: z.string().describe('Where it goes, such as "YouTube 1080p" or "editing in Premiere"') },
    },
    ({ video, purpose }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Check media_encoder_status, and call start_media_encoder if needed. Read this video with get_media_info: ${video}\n` +
              `It is for: ${purpose}. Find a fitting preset with list_presets and tell me which one you picked and why. Wait for my OK, then encode it with encode_files. ` +
              "Follow it with wait_for_jobs, and read the new file with get_media_info to check its size, frame rate and length.",
          },
        },
      ],
    }),
  );
}
