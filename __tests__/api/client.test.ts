import { ApiError, apiRequest } from "@/lib/api/client";

const json = (status: number, body: unknown) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => JSON.stringify(body),
  }) as unknown as Response;

/** A fetch that never answers but honours the abort signal. */
const hangingFetch = () =>
  jest.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new Error("aborted")));
      })
  );

describe("apiRequest", () => {
  const realFetch = global.fetch;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.test/v1";
    jest.useFakeTimers();
  });

  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it("returns the parsed body on success", async () => {
    global.fetch = jest.fn(async () => json(200, { ok: 1 })) as never;
    await expect(apiRequest("/ping")).resolves.toEqual({ ok: 1 });
  });

  it("fails with a typed timeout instead of hanging forever", async () => {
    const f = hangingFetch();
    global.fetch = f as never;
    const pending = apiRequest("/orders", { method: "POST", body: {}, timeoutMs: 1000 });
    const assertion = expect(pending).rejects.toMatchObject({
      problem: { code: "timeout" },
    });
    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(f).toHaveBeenCalledTimes(1); // a write is never replayed on its own
  });

  it("replays a GET once after a 503, then succeeds", async () => {
    const f = jest
      .fn()
      .mockResolvedValueOnce(json(503, { code: "unavailable" }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    global.fetch = f as never;
    const pending = apiRequest("/restaurants");
    await jest.advanceTimersByTimeAsync(700);
    await expect(pending).resolves.toEqual({ items: [] });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("replays a GET only once when the server keeps failing", async () => {
    const f = jest.fn(async () => json(503, { code: "unavailable" }));
    global.fetch = f as never;
    const pending = apiRequest("/restaurants");
    const assertion = expect(pending).rejects.toBeInstanceOf(ApiError);
    await jest.advanceTimersByTimeAsync(700);
    await assertion;
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("never replays a POST, even on a 503", async () => {
    const f = jest.fn(async () => json(503, { code: "unavailable" }));
    global.fetch = f as never;
    await expect(
      apiRequest("/orders", { method: "POST", body: {}, idempotencyKey: "k1" })
    ).rejects.toMatchObject({ problem: { status: 503 } });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("does not replay a GET the caller already cancelled", async () => {
    const f = jest.fn(async () => {
      throw new Error("network down");
    });
    global.fetch = f as never;
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(apiRequest("/x", { signal: ctrl.signal })).rejects.toMatchObject({
      problem: { code: "network_error" },
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("sends the same Idempotency-Key it was given", async () => {
    const f = jest.fn(async (_u: string, _i?: RequestInit) => json(200, {}));
    global.fetch = f as never;
    await apiRequest("/orders", { method: "POST", body: {}, idempotencyKey: "abc" });
    const headers = f.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("abc");
  });
});

describe("apiUpload", () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_BASE_URL = "https://api.test/v1";
    jest.useFakeTimers();
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it("aborts a stalled upload with the typed timeout error", async () => {
    const { apiUpload, UPLOAD_TIMEOUT_MS } = require("@/lib/api/client");
    global.fetch = hangingFetch() as never;
    const p = apiUpload("/kyc", { fileUri: "file:///x.jpg", mimeType: "image/jpeg" });
    const assertion = expect(p).rejects.toMatchObject({
      problem: { code: "timeout" },
    });
    await jest.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS + 1);
    await assertion;
  });

  it("returns the parsed body when the upload succeeds", async () => {
    const { apiUpload } = require("@/lib/api/client");
    global.fetch = jest.fn(async () => json(200, { id: "d1" })) as never;
    await expect(
      apiUpload("/kyc", { fileUri: "file:///x.jpg", mimeType: "image/jpeg" })
    ).resolves.toEqual({ id: "d1" });
  });
});
