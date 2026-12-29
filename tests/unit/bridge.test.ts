import { expect, it } from "vitest";
import { AppBridge } from "../../src/media-encoder/bridge.js";
import { MockAdapter } from "../../src/media-encoder/mock-adapter.js";

it("runs one operation at a time, in order, and continues after a failure", async () => {
  let active = 0;
  const order: string[] = [];
  const adapter = new MockAdapter();
  adapter.run = (async (op: string) => {
    expect(++active).toBe(1);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    order.push(op);
    if (op === "status") throw new Error("boom");
    return [];
  }) as never;
  const bridge = new AppBridge(adapter, 1000);
  const results = await Promise.allSettled([bridge.run("status", {}), bridge.run("jobs", {})]);
  expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
  expect(order).toEqual(["status", "jobs"]);
});
