/**
 * Everything the server may ask Media Encoder to do. `media-encoder-scripts/media-encoder-mcp.jsx` runs these and
 * nothing else. Never add an operation that runs code sent by the client.
 */
export interface Operations {
  status: { args: Empty; result: { version: string; queue: QueueState; openJobs: number } };
  media_info: { args: { path: string }; result: MediaInfo };
  /** `id` is null when Media Encoder refused the item. `add_errors` then says why. */
  add: { args: NewItem & { source: string }; result: { id: string | null } };
  join: { args: NewItem & { sources: string[] }; result: { id: string | null } };
  sequence: { args: Omit<NewItem, "start" | "end"> & { folder: string; first: string }; result: { id: string | null } };
  add_errors: { args: Empty; result: { source: string; message: string }[] };
  start: { args: Empty; result: { started: boolean } };
  pause: { args: Empty; result: { paused: boolean } };
  stop: { args: Empty; result: { stopped: boolean } };
  clear: { args: Empty; result: { removedJobs: number } };
  jobs: { args: Empty; result: Job[] };
}

type Empty = Record<string, never>;

export type Operation = keyof Operations;
export type QueueState = "invalid" | "paused" | "running" | "stopped" | "stopping";

export interface NewItem {
  id: string;
  /** Path of a preset file. */
  preset: string;
  output: string;
  /** Seconds from the start of the source. Both or neither. */
  start?: number;
  end?: number;
}

export interface Job {
  id: string;
  sources: string[];
  output: string;
  state: "queued" | "encoding" | "done" | "failed" | "stopped";
  /** 0 to 1. */
  progress: number;
  error: string | null;
  /** Milliseconds since 1970. */
  started: number | null;
  finished: number | null;
}

/** What Media Encoder says about a file. Numbers can come as text, and what does not apply is missing. */
export type MediaInfo = Partial<
  Record<"width" | "height" | "frameRate" | "duration" | "parX" | "parY" | "numChannels" | "sampleRate" | "audioDuration", string | number> & {
    fieldType: string;
    dropFrameTimeCode: boolean;
    description: string;
  }
>;

/** One way to reach Media Encoder. */
export interface AppAdapter {
  readonly source: "media-encoder" | "mock";
  run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]>;
  /** Whether the script in Media Encoder answers, without waiting for it. */
  connected(): Promise<boolean>;
  /** Starts Media Encoder with the script, and waits until it answers. */
  start(app: string, timeoutMs: number): Promise<void>;
  appRunning(): Promise<boolean>;
}

