const mockStore = new Map<string, string>();
let mockDelay = false;
const mockTick = () => new Promise<void>((r) => setTimeout(r, mockDelay ? Math.random() * 5 : 0));

jest.mock("@/lib/auth/kvStore", () => ({
  kvGet: async (k: string) => {
    await mockTick();
    return mockStore.get(k) ?? null;
  },
  kvSet: async (k: string, v: string) => {
    await mockTick();
    mockStore.set(k, v);
  },
  kvDelete: async (k: string) => {
    await mockTick();
    mockStore.delete(k);
  },
}));

import { clearLegacyCart, clearStoredCart, loadCart, saveCart } from "@/lib/cartStorage";

const cart = (n: number, tag = "x") => ({
  restaurantId: "R1",
  restaurantName: "Resto",
  items: Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, pad: "p".repeat(200) })),
});

beforeEach(() => {
  mockStore.clear();
  mockDelay = false;
});

describe("cartStorage", () => {
  it("round-trips a multi-chunk cart", async () => {
    await saveCart("A", cart(30));
    expect((await loadCart<{ id: string }>("A"))?.items).toHaveLength(30);
  });

  it("scopes carts per account", async () => {
    await saveCart("A", cart(2, "a"));
    expect(await loadCart("B")).toBeNull();
    expect(await loadCart(null)).toBeNull();
    expect((await loadCart<{ id: string }>("A"))?.items[0].id).toBe("a0");
  });

  it("clearStoredCart deletes every chunk of that account only", async () => {
    await saveCart("A", cart(30));
    await saveCart("B", cart(3));
    await clearStoredCart("A");
    expect(await loadCart("A")).toBeNull();
    expect([...mockStore.keys()].some((k) => k.includes("_A_"))).toBe(false);
    expect(await loadCart("B")).not.toBeNull();
  });

  it("serializes overlapping saves: last write wins and the result parses", async () => {
    mockDelay = true;
    const writes = [cart(40, "a"), cart(3, "b"), cart(25, "c"), cart(1, "d"), cart(33, "e")];
    await Promise.all(writes.map((w) => saveCart("A", w)));
    mockDelay = false;
    const loaded = await loadCart<{ id: string }>("A");
    expect(loaded?.items).toHaveLength(33);
    expect(loaded?.items[0].id).toBe("e0");
  });

  it("ignores a torn write (header does not match the chunks)", async () => {
    await saveCart("A", cart(30));
    const key = [...mockStore.keys()].find((k) => k.endsWith("_1"))!;
    mockStore.set(key, "garbage");
    expect(await loadCart("A")).toBeNull();
  });

  it("clears the legacy global cart", async () => {
    mockStore.set("qs_cart_v1_n", "1");
    mockStore.set("qs_cart_v1_0", "{}");
    await clearLegacyCart();
    expect(mockStore.size).toBe(0);
  });
});
