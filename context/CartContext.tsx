import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert, Platform } from "react-native";
import {
  clearLegacyCart,
  clearStoredCart,
  loadCart,
  saveCart,
} from "@/lib/cartStorage";
import type { Dish } from "@/data/mock";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";
import { useAuth } from "@/context/AuthContext";
import { confirmAction } from "@/lib/ui/confirm";

function resolveRestaurant(id: string) {
  const cached = getRestaurantMeta(id);
  if (!cached) return null;
  return {
    id,
    name: cached.name,
    deliveryFee: cached.deliveryFee ?? 0,
  };
}

export type CartItem = {
  cartItemId: string;
  dishId: string;
  restaurantId: string;
  name: string;
  image: string;
  price: number;
  quantity: number;
  note?: string;
};

export type CartState = {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
};

export type ReorderLine = Omit<CartItem, "cartItemId">;
export type ReorderResult = { added: number; dropped: number };

/** The server rejects carts above this size with `cart_too_large`. */
export const MAX_QUANTITY = 50;

export const EMPTY_CART: CartState = {
  items: [],
  restaurantId: null,
  restaurantName: null,
};

export function clampQuantity(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.floor(n)));
}

function totalQuantity(items: CartItem[]) {
  return items.reduce((sum, it) => sum + it.quantity, 0);
}

/**
 * Pure: adds a dish. A dish of another restaurant replaces the cart (callers
 * confirm first); the decision uses the lines themselves, never the meta
 * cache, so two restaurants can never share a cart. Quantities stay in
 * 1..MAX_QUANTITY per line and for the whole cart.
 */
export function addToCart(
  state: CartState,
  dish: Pick<Dish, "id" | "restaurantId" | "name" | "image" | "price">,
  quantity: number,
  note: string | undefined,
  restaurantName: string | null,
  newId: () => string
): CartState {
  const foreign =
    state.items.some((it) => it.restaurantId !== dish.restaurantId) ||
    (state.items.length > 0 &&
      state.restaurantId !== null &&
      state.restaurantId !== dish.restaurantId);
  const base = foreign ? [] : state.items;
  const sameRestaurant = !foreign;
  const name =
    restaurantName ?? (sameRestaurant && state.restaurantId === dish.restaurantId
      ? state.restaurantName
      : null);
  const room = Math.max(0, MAX_QUANTITY - totalQuantity(base));
  const wanted = Math.min(clampQuantity(quantity), room);
  const existing = base.find((it) => it.dishId === dish.id && it.note === note);
  let items: CartItem[];
  if (wanted === 0) {
    items = base;
  } else if (existing) {
    items = base.map((it) =>
      it.cartItemId === existing.cartItemId
        ? { ...it, quantity: Math.min(MAX_QUANTITY, it.quantity + wanted) }
        : it
    );
  } else {
    items = [
      ...base,
      {
        cartItemId: newId(),
        dishId: dish.id,
        restaurantId: dish.restaurantId,
        name: dish.name,
        image: dish.image,
        price: dish.price,
        quantity: wanted,
        note,
      },
    ];
  }
  return { items, restaurantId: dish.restaurantId, restaurantName: name };
}

/**
 * Pure: keeps only lines that can be ordered for real (a dishId, a positive
 * price, a quantity) and caps quantities. `dropped` counts every unit-line
 * that could not be re-added.
 */
export function sanitizeReorderLines(lines: ReorderLine[]): {
  lines: CartItem[];
  dropped: number;
} {
  const out: CartItem[] = [];
  let dropped = 0;
  let total = 0;
  lines.forEach((it, i) => {
    const validPrice = typeof it.price === "number" && Number.isFinite(it.price) && it.price > 0;
    const validId = typeof it.dishId === "string" && it.dishId.trim() !== "";
    if (!validId || !validPrice || !(it.quantity >= 1)) {
      dropped += 1;
      return;
    }
    const room = MAX_QUANTITY - total;
    if (room <= 0) {
      dropped += 1;
      return;
    }
    const quantity = Math.min(clampQuantity(it.quantity), room);
    total += quantity;
    out.push({ ...it, quantity, cartItemId: `${it.dishId}-reorder-${i}` });
  });
  return { lines: out, dropped };
}

export function confirmCartReplacement(currentRestaurantName: string | null) {
  return confirmAction({
    title: "Remplacer le panier ?",
    message: `Votre panier contient des plats de ${currentRestaurantName ?? "un autre restaurant"}. Une commande ne peut venir que d’un seul restaurant.`,
    confirmLabel: "Remplacer",
    cancelLabel: "Garder mon panier",
    destructive: true,
  });
}

export function notifyDroppedLines(dropped: number) {
  if (dropped <= 0) return;
  const title = "Articles non ajoutés";
  const message =
    dropped === 1
      ? "1 article n’a pas pu être ajouté au panier (plat ou prix indisponible)."
      : `${dropped} articles n’ont pas pu être ajoutés au panier (plat ou prix indisponible).`;
  if (Platform.OS === "web") {
    const g = globalThis as { alert?: (text: string) => void };
    g.alert?.(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

type CartContextValue = {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
  /** True when adding a dish of `restaurantId` would empty a non-empty cart of another restaurant. */
  wouldReplaceCart: (restaurantId: string) => boolean;
  addItem: (dish: Dish, quantity: number, note?: string) => void;
  incrementItem: (cartItemId: string) => void;
  decrementItem: (cartItemId: string) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  /**
   * Replaces the cart. Lines without a dishId or a positive price are dropped
   * (`dropped`); when nothing valid remains the cart is left untouched.
   * Callers confirm with `wouldReplaceCart` first.
   */
  reorder: (order: {
    restaurantId: string;
    restaurantName: string;
    items: ReorderLine[];
  }) => ReorderResult;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  total: number;
};

const CartContext = createContext<CartContextValue | null>(null);

const guestKey = (accountId: string | null) => accountId;

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session, bootstrapping } = useAuth();
  const accountId = session?.accountId ?? null;

  const [cartState, setCartState] = useState<CartState>(EMPTY_CART);
  const [epoch, setEpoch] = useState(0);
  const { items, restaurantId, restaurantName } = cartState;
  const stateRef = useRef(cartState);
  stateRef.current = cartState;

  // Account the in-memory cart belongs to; undefined until auth has bootstrapped.
  const scopeRef = useRef<string | null | undefined>(undefined);
  const hydratedRef = useRef(false);
  const loadToken = useRef(0);

  // Scope the cart to the account: restore after a kill / payment-app return,
  // wipe it (memory and storage) when the account changes or the session ends.
  useEffect(() => {
    if (bootstrapping) return;
    const prev = scopeRef.current;
    if (prev === accountId) return;
    scopeRef.current = accountId;
    hydratedRef.current = false;
    const token = ++loadToken.current;

    if (prev === undefined) void clearLegacyCart();

    const leavingAccount = prev !== undefined && prev !== null;
    if (leavingAccount) {
      void clearStoredCart(prev);
      setCartState(EMPTY_CART);
    }

    // A cart built while signed out follows the customer who logs in next.
    if (prev === null && accountId !== null && stateRef.current.items.length > 0) {
      void clearStoredCart(null);
      hydratedRef.current = true;
      setEpoch((e) => e + 1);
      return;
    }

    void loadCart<CartItem>(guestKey(accountId)).then((stored) => {
      if (token !== loadToken.current) return;
      hydratedRef.current = true;
      if (stored) {
        setCartState((prevState) =>
          prevState.items.length > 0
            ? prevState
            : {
                items: stored.items,
                restaurantId: stored.restaurantId,
                restaurantName: stored.restaurantName,
              }
        );
      }
      setEpoch((e) => e + 1);
    });
  }, [bootstrapping, accountId]);

  useEffect(() => {
    if (!hydratedRef.current || scopeRef.current === undefined) return;
    void saveCart(guestKey(scopeRef.current), cartState);
  }, [cartState, epoch]);

  const wouldReplaceCart = useCallback(
    (id: string) =>
      items.length > 0 &&
      (items.some((it) => it.restaurantId !== id) ||
        (restaurantId !== null && id !== restaurantId)),
    [items, restaurantId]
  );

  const addItem = useCallback((dish: Dish, quantity: number, note?: string) => {
    const name = resolveRestaurant(dish.restaurantId)?.name ?? null;
    setCartState((prev) =>
      addToCart(
        prev,
        dish,
        quantity,
        note,
        name,
        () => `${dish.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      )
    );
  }, []);

  const incrementItem = useCallback((cartItemId: string) => {
    setCartState((prev) => {
      if (totalQuantity(prev.items) >= MAX_QUANTITY) return prev;
      return {
        ...prev,
        items: prev.items.map((it) =>
          it.cartItemId === cartItemId && it.quantity < MAX_QUANTITY
            ? { ...it, quantity: it.quantity + 1 }
            : it
        ),
      };
    });
  }, []);

  const decrementItem = useCallback((cartItemId: string) => {
    setCartState((prev) => ({
      ...prev,
      items: prev.items
        .map((it) =>
          it.cartItemId === cartItemId ? { ...it, quantity: it.quantity - 1 } : it
        )
        .filter((it) => it.quantity > 0),
    }));
  }, []);

  const removeItem = useCallback((cartItemId: string) => {
    setCartState((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.cartItemId !== cartItemId),
    }));
  }, []);

  const clearCart = useCallback(() => {
    setCartState(EMPTY_CART);
  }, []);

  const reorder = useCallback(
    (order: {
      restaurantId: string;
      restaurantName: string;
      items: ReorderLine[];
    }): ReorderResult => {
      const { lines, dropped } = sanitizeReorderLines(order.items);
      if (lines.length === 0) return { added: 0, dropped };
      setCartState({
        items: lines,
        restaurantId: order.restaurantId,
        restaurantName: order.restaurantName,
      });
      return { added: lines.length, dropped };
    },
    []
  );

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.price * it.quantity, 0),
    [items]
  );
  const itemCount = useMemo(() => totalQuantity(items), [items]);
  const deliveryFee = useMemo(() => {
    if (!items.length || !restaurantId) return 0;
    const restaurant = resolveRestaurant(restaurantId);
    return restaurant?.deliveryFee ?? 0;
  }, [items.length, restaurantId]);
  const serviceFee = 0;
  const total = subtotal + deliveryFee + serviceFee;

  const value: CartContextValue = {
    items,
    restaurantId,
    restaurantName,
    wouldReplaceCart,
    addItem,
    incrementItem,
    decrementItem,
    removeItem,
    clearCart,
    reorder,
    itemCount,
    subtotal,
    deliveryFee,
    serviceFee,
    total,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within a CartProvider");
  return ctx;
}
