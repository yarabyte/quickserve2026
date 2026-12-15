import { ApiError } from "@/lib/api/client";
import { createIntentStore, isOutcomeUnknown, runIntent } from "@/lib/api/intent";

const apiErr = (status: number, code = "x") =>
  new ApiError({ status, code, userMessage: "x", raw: {} });

describe("isOutcomeUnknown", () => {
  it("is true for timeouts, dropped connections, 5xx and non-API errors", () => {
    expect(isOutcomeUnknown(apiErr(0, "timeout"))).toBe(true);
    expect(isOutcomeUnknown(apiErr(0, "network_error"))).toBe(true);
    expect(isOutcomeUnknown(apiErr(502))).toBe(true);
    expect(isOutcomeUnknown(new Error("boom"))).toBe(true);
  });

  it("is false for definite answers", () => {
    expect(isOutcomeUnknown(apiErr(409, "offer_taken"))).toBe(false);
    expect(isOutcomeUnknown(apiErr(422))).toBe(false);
    expect(isOutcomeUnknown(apiErr(0, "config_missing"))).toBe(false);
  });
});

describe("createIntentStore", () => {
  it("replays the same key and the same body while the outcome is unknown", () => {
    const store = createIntentStore();
    const first = store.begin("status:M1:at_client", { lat: 1, lng: 2 });
    store.settle("status:M1:at_client", apiErr(0, "timeout"));
    const retry = store.begin("status:M1:at_client", { lat: 9, lng: 9 });
    expect(retry.key).toBe(first.key);
    // The body of the first attempt is resent, never the new coordinates:
    // the backend answers 409 to a known key with a different body.
    expect(retry.body).toEqual({ lat: 1, lng: 2 });
  });

  it("starts a new action after success or a 4xx", () => {
    const store = createIntentStore();
    const a = store.begin("accept:O1", {});
    store.settle("accept:O1");
    const b = store.begin("accept:O1", {});
    expect(b.key).not.toBe(a.key);
    store.settle("accept:O1", apiErr(409));
    expect(store.has("accept:O1")).toBe(false);
  });

  it("keeps different actions apart", () => {
    const store = createIntentStore();
    expect(store.begin("remit:1000", {}).key).not.toBe(
      store.begin("remit:2000", {}).key
    );
  });
});

describe("runIntent", () => {
  it("settles on success and keeps the intent on an unknown failure", async () => {
    const store = createIntentStore();
    const keys: string[] = [];
    await expect(
      runIntent(store, "proof:A", { code: "X" }, async ({ key }) => {
        keys.push(key);
        throw apiErr(503);
      })
    ).rejects.toThrow();
    await runIntent(store, "proof:A", { code: "X" }, async ({ key }) => {
      keys.push(key);
    });
    expect(keys[0]).toBe(keys[1]);
    expect(store.has("proof:A")).toBe(false);
  });
});
