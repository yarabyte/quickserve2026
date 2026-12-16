import React from "react";
import { act, create } from "react-test-renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockDisk = new Map<string, unknown>();
const mockAuth: { value: { session: { accountId: string } | null; bootstrapping: boolean } } = {
  value: { session: { accountId: "A" }, bootstrapping: false },
};

jest.mock("@/context/AuthContext", () => ({ useAuth: () => mockAuth.value }));
jest.mock("@/lib/restaurantMetaCache", () => ({ getRestaurantMeta: () => null }));
jest.mock("@/lib/cartStorage", () => ({
  loadCart: async (scope: string | null) => mockDisk.get(String(scope)) ?? null,
  saveCart: async (scope: string | null, cart: { items: unknown[] }) => {
    if (cart.items.length === 0) mockDisk.delete(String(scope));
    else mockDisk.set(String(scope), cart);
  },
  clearStoredCart: async (scope: string | null) => {
    mockDisk.delete(String(scope));
  },
  clearLegacyCart: async () => {},
}));

import { CartProvider, useCart } from "@/context/CartContext";

let cart!: ReturnType<typeof useCart>;
function Probe() {
  cart = useCart();
  return null;
}
const tree = () => (
  <CartProvider>
    <Probe />
  </CartProvider>
);
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const dish = { id: "d1", restaurantId: "R1", name: "Plat", image: "", price: 1500 } as never;

describe("CartProvider account scoping", () => {
  beforeEach(() => {
    mockDisk.clear();
    mockAuth.value = { session: { accountId: "A" }, bootstrapping: false };
  });

  it("empties the cart and deletes A's stored cart on logout; B starts empty", async () => {
    let r: ReturnType<typeof create>;
    await act(async () => { r = create(tree()); });
    await flush();
    await act(async () => { cart.addItem(dish, 2); });
    await flush();
    expect(cart.items).toHaveLength(1);
    expect(mockDisk.has("A")).toBe(true);

    mockAuth.value = { session: null, bootstrapping: false };
    await act(async () => { r!.update(tree()); });
    await flush();
    expect(cart.items).toHaveLength(0);
    expect(mockDisk.has("A")).toBe(false);

    mockAuth.value = { session: { accountId: "B" }, bootstrapping: false };
    await act(async () => { r!.update(tree()); });
    await flush();
    expect(cart.items).toHaveLength(0);
  });

  it("restores the account's own cart after an app restart", async () => {
    mockDisk.set("A", {
      restaurantId: "R1",
      restaurantName: "Resto",
      items: [{ cartItemId: "x", dishId: "d1", restaurantId: "R1", name: "P", image: "", price: 1, quantity: 3 }],
    });
    await act(async () => { create(tree()); });
    await flush();
    expect(cart.itemCount).toBe(3);
  });

  it("does not show A's stored cart to B", async () => {
    mockDisk.set("A", {
      restaurantId: "R1",
      restaurantName: "Resto",
      items: [{ cartItemId: "x", dishId: "d1", restaurantId: "R1", name: "P", image: "", price: 1, quantity: 3 }],
    });
    mockAuth.value = { session: { accountId: "B" }, bootstrapping: false };
    await act(async () => { create(tree()); });
    await flush();
    expect(cart.items).toHaveLength(0);
  });

  it("keeps a guest cart for the account that logs in next", async () => {
    mockAuth.value = { session: null, bootstrapping: false };
    let r: ReturnType<typeof create>;
    await act(async () => { r = create(tree()); });
    await flush();
    await act(async () => { cart.addItem(dish, 1); });
    await flush();
    mockAuth.value = { session: { accountId: "B" }, bootstrapping: false };
    await act(async () => { r!.update(tree()); });
    await flush();
    expect(cart.items).toHaveLength(1);
    expect(mockDisk.has("B")).toBe(true);
    expect(mockDisk.has("null")).toBe(false);
  });

  it("reorder drops lines without dishId and reports them; empty result keeps the cart", async () => {
    await act(async () => { create(tree()); });
    await flush();
    await act(async () => { cart.addItem(dish, 1); });
    let res!: { added: number; dropped: number };
    await act(async () => {
      res = cart.reorder({
        restaurantId: "R2",
        restaurantName: "Autre",
        items: [{ dishId: "", restaurantId: "R2", name: "x", image: "", price: 900, quantity: 1 }],
      });
    });
    expect(res).toEqual({ added: 0, dropped: 1 });
    expect(cart.restaurantId).toBe("R1");
  });
});
