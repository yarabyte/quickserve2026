const mockKv = new Map<string, string>();
jest.mock("@/lib/auth/kvStore", () => ({
  kvGet: jest.fn(async (k: string) => mockKv.get(k) ?? null),
  kvSet: jest.fn(async (k: string, v: string) => {
    mockKv.set(k, v);
  }),
  kvDelete: jest.fn(async (k: string) => {
    mockKv.delete(k);
  }),
}));

import {
  SHIFT_RESTORE_MAX_IDLE_MS,
  clearShiftOpen,
  isShiftRestorable,
  loadShiftForRestore,
  saveShiftOpen,
  touchShiftSeen,
} from "@/lib/courier/shiftStorage";

const MIN = 60_000;

beforeEach(() => mockKv.clear());

describe("isShiftRestorable", () => {
  const now = 1_700_000_000_000;

  it("resumes when the app was alive a few minutes ago", () => {
    expect(isShiftRestorable(now - 3 * 3_600_000, now - 5 * MIN, now)).toBe(true);
  });

  it("does not resume after more than the idle limit", () => {
    expect(
      isShiftRestorable(now - 9 * 3_600_000, now - SHIFT_RESTORE_MAX_IDLE_MS - 1, now)
    ).toBe(false);
  });

  it("resumes right at the limit", () => {
    expect(
      isShiftRestorable(now - 9 * 3_600_000, now - SHIFT_RESTORE_MAX_IDLE_MS, now)
    ).toBe(true);
  });

  it("uses the start of the shift when there is no heartbeat (older flag)", () => {
    expect(isShiftRestorable(now - 5 * MIN, null, now)).toBe(true);
    expect(isShiftRestorable(now - 12 * 3_600_000, null, now)).toBe(false);
  });
});

describe("loadShiftForRestore", () => {
  it("reports nothing when no shift is stored", async () => {
    expect(await loadShiftForRestore("acc")).toEqual({ kind: "none" });
  });

  it("resumes a shift whose heartbeat is recent", async () => {
    const started = Date.now() - 4 * 3_600_000;
    await saveShiftOpen("acc", started);
    await touchShiftSeen("acc", Date.now() - 2 * MIN);
    expect(await loadShiftForRestore("acc")).toEqual({
      kind: "resume",
      startedAt: started,
    });
  });

  it("marks a shift stale once the heartbeat has stopped for hours", async () => {
    const started = Date.now() - 14 * 3_600_000;
    await saveShiftOpen("acc", started);
    await touchShiftSeen("acc", Date.now() - 10 * 3_600_000);
    expect(await loadShiftForRestore("acc")).toEqual({
      kind: "stale",
      startedAt: started,
    });
  });

  it("keeps accounts apart", async () => {
    await saveShiftOpen("a", Date.now() - 5 * MIN);
    expect((await loadShiftForRestore("b")).kind).toBe("none");
  });

  it("forgets both the flag and the heartbeat when cleared", async () => {
    await saveShiftOpen("acc", Date.now());
    await clearShiftOpen("acc");
    expect(mockKv.size).toBe(0);
    expect((await loadShiftForRestore("acc")).kind).toBe("none");
  });
});
