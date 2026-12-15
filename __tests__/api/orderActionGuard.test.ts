import { ApiError } from "@/lib/api/client";
import { createLatestGate, createOrderActionGuard } from "@/lib/api/restaurantPartner";

const apiErr = (status: number) =>
  new ApiError({ status, code: "x", userMessage: "x", raw: {} });

describe("createLatestGate", () => {
  it("only the latest started load is applied", () => {
    const g = createLatestGate();
    const a = g.start()!;
    const b = g.start()!;
    expect(g.isLatest(a)).toBe(false);
    expect(g.isLatest(b)).toBe(true);
  });

  it("silent polls are skipped while a load is in flight", () => {
    const g = createLatestGate();
    const a = g.start(true);
    expect(a).not.toBeNull();
    expect(g.start(true)).toBeNull();
    // an explicit (non-silent) load still starts and supersedes
    const b = g.start()!;
    expect(g.isLatest(a!)).toBe(false);
    g.end();
    g.end();
    expect(g.start(true)).not.toBeNull();
  });
});

describe("createOrderActionGuard", () => {
  it("locks per order, independently", () => {
    const g = createOrderActionGuard();
    expect(g.tryAcquire("A")).toBe(true);
    expect(g.tryAcquire("A")).toBe(false);
    expect(g.tryAcquire("B")).toBe(true);
    g.release("B");
    expect(g.isBusy("A")).toBe(true); // B finishing does not free A
    g.release("A");
    expect(g.tryAcquire("A")).toBe(true);
  });

  it("reuses the key until success, scoped per order and action", () => {
    const g = createOrderActionGuard();
    const k = g.keyFor("A", "accept");
    expect(g.keyFor("A", "accept")).toBe(k);
    expect(g.keyFor("A", "reject")).not.toBe(k);
    expect(g.keyFor("B", "accept")).not.toBe(k);
    g.settle("A", "accept");
    expect(g.keyFor("A", "accept")).not.toBe(k);
  });

  it("keeps the key after network/5xx errors, drops it after 4xx", () => {
    const g = createOrderActionGuard();
    const k = g.keyFor("A", "accept");
    g.settle("A", "accept", new Error("network"));
    expect(g.keyFor("A", "accept")).toBe(k);
    g.settle("A", "accept", apiErr(503));
    expect(g.keyFor("A", "accept")).toBe(k);
    g.settle("A", "accept", apiErr(409));
    expect(g.keyFor("A", "accept")).not.toBe(k);
  });

  it("keeps the key after a timeout or dropped connection (ApiError status 0)", () => {
    const g = createOrderActionGuard();
    const k = g.keyFor("A", "accept");
    for (const code of ["network_error", "timeout"]) {
      g.settle(
        "A",
        "accept",
        new ApiError({ status: 0, code, userMessage: "x", raw: {} })
      );
      expect(g.keyFor("A", "accept")).toBe(k);
    }
  });

  it("clears every wave key of an action on success", () => {
    const g = createOrderActionGuard();
    const w1 = g.keyFor("A", "ready", "wave1");
    const w2 = g.keyFor("A", "ready", "wave2");
    expect(w1).not.toBe(w2);
    g.settle("A", "ready");
    expect(g.keyFor("A", "ready", "wave1")).not.toBe(w1);
  });
});
