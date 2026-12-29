import type { AppAdapter, Operation, Operations } from "./adapter.js";

/** Runs operations one at a time. */
export class AppBridge {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly adapter: AppAdapter,
    private readonly timeoutMs: number,
  ) {}

  get source(): AppAdapter["source"] {
    return this.adapter.source;
  }

  run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    const result = this.queue.then(() => this.adapter.run(op, args, this.timeoutMs));
    this.queue = result.catch(() => undefined);
    return result;
  }
}
