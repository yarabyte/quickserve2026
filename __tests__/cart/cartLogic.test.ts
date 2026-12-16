jest.mock("@/lib/cartStorage", () => ({}));
jest.mock("@/context/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/restaurantMetaCache", () => ({ getRestaurantMeta: jest.fn() }));

import {
  EMPTY_CART,
  MAX_QUANTITY,
  addToCart,
  clampQuantity,
  sanitizeReorderLines,
  type CartState,
} from "@/context/CartContext";

const dish = (id: string, restaurantId: string) => ({
  id,
  restaurantId,
  name: id,
  image: "",
  price: 1000,
});
let n = 0;
const newId = () => `id${n++}`;

describe("clampQuantity", () => {
  it("clamps to 1..50 and handles junk", () => {
    expect(clampQuantity(0)).toBe(1);
    expect(clampQuantity(-4)).toBe(1);
    expect(clampQuantity(NaN)).toBe(1);
    expect(clampQuantity(2.9)).toBe(2);
    expect(clampQuantity(500)).toBe(MAX_QUANTITY);
  });
});

describe("addToCart", () => {
  it("clamps quantity below 1 and above the cap", () => {
    expect(addToCart(EMPTY_CART, dish("a", "R1"), 0, undefined, "R", newId).items[0].quantity).toBe(1);
    expect(addToCart(EMPTY_CART, dish("a", "R1"), 99, undefined, "R", newId).items[0].quantity).toBe(50);
  });

  it("never exceeds 50 when merging into an existing line", () => {
    let s = addToCart(EMPTY_CART, dish("a", "R1"), 40, undefined, "R", newId);
    s = addToCart(s, dish("a", "R1"), 40, undefined, "R", newId);
    expect(s.items).toHaveLength(1);
    expect(s.items[0].quantity).toBe(50);
  });

  it("replaces the cart for another restaurant even when the meta cache is empty", () => {
    const s1 = addToCart(EMPTY_CART, dish("a", "R1"), 1, undefined, "Resto 1", newId);
    const s2 = addToCart(s1, dish("b", "R2"), 1, undefined, null, newId);
    expect(s2.items.map((i) => i.dishId)).toEqual(["b"]);
    expect(s2.restaurantId).toBe("R2");
    expect(s2.restaurantName).toBeNull();
  });

  it("keeps the restaurant name for the same restaurant when meta is unresolved", () => {
    const s1: CartState = addToCart(EMPTY_CART, dish("a", "R1"), 1, undefined, "Resto 1", newId);
    const s2 = addToCart(s1, dish("b", "R1"), 1, undefined, null, newId);
    expect(s2.items).toHaveLength(2);
    expect(s2.restaurantName).toBe("Resto 1");
  });
});

describe("sanitizeReorderLines", () => {
  const line = (over: Record<string, unknown>) => ({
    dishId: "d1",
    restaurantId: "R1",
    name: "n",
    image: "",
    price: 1000,
    quantity: 1,
    ...over,
  });

  it("drops lines without dishId or with zero/missing price and counts them", () => {
    const { lines, dropped } = sanitizeReorderLines([
      line({}),
      line({ dishId: "" }),
      line({ price: 0 }),
      line({ price: Number.NaN }),
      line({ dishId: "d2", quantity: 0 }),
    ]);
    expect(lines).toHaveLength(1);
    expect(dropped).toBe(4);
  });

  it("clamps quantities and caps the whole cart at 50", () => {
    const { lines, dropped } = sanitizeReorderLines([
      line({ quantity: 80 }),
      line({ dishId: "d2", quantity: 3 }),
    ]);
    expect(lines.map((l) => l.quantity)).toEqual([50]);
    expect(dropped).toBe(1);
  });
});
