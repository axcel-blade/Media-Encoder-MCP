import { z } from "zod";

export const confirm = z.boolean().default(false).describe("Must be true. Ask the user first");
export const file = z.string().min(1).max(1000).describe("File path. Relative paths start at the first allowed folder");
const seconds = z.number().min(0).max(1_000_000);
const pixels = z.number().int().min(16).max(16384).multipleOf(2);

/** How to encode. Shared by the tools that add jobs. */
export const encoding = {
  format: z.string().max(100).optional().describe('Format such as "H.264", "QuickTime" or "MP3", or an extension such as "mp4". See list_formats'),
  preset: z.string().max(300).optional().describe("Name or ID of a preset. See list_presets. Without it, the default preset of the format is used"),
  width: pixels.optional().describe("Width in pixels, even. With only a width or a height, the other follows from the shape of the source"),
  height: pixels.optional().describe("Height in pixels, even. A shape that differs from the source gets black bars"),
  frame_rate: z.number().min(1).max(120).optional().describe("Frames per second, such as 25 or 29.97"),
  bitrate_mbps: z.number().min(0.1).max(1000).optional().describe("Video bitrate in megabits per second"),
};
export const start = z.boolean().default(true).describe("Start the queue right away. This also encodes items the user has waiting in Media Encoder. With false, the items wait for start_queue");
export const range = {
  start_seconds: seconds.optional().describe("Start this many seconds into the source"),
  end_seconds: seconds.optional().describe("End this many seconds into the source"),
};
