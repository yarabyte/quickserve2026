import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { Dish } from "@/data/mock";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";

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

type CartContextValue = {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
  addItem: (dish: Dish, quantity: number, note?: string) => void;
  incrementItem: (cartItemId: string) => void;
  decrementItem: (cartItemId: string) => void;
  removeItem: (cartItemId: string) => void;
  clearCart: () => void;
  reorder: (order: { restaurantId: string; restaurantName: string; items: Omit<CartItem, "cartItemId">[] }) => void;
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  total: number;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string | null>(null);

  const addItem = useCallback(
    (dish: Dish, quantity: number, note?: string) => {
      setItems((prev) => {
        const restaurant = resolveRestaurant(dish.restaurantId);
        const isNewRestaurant = restaurant && restaurant.id !== restaurantId;
        const base = isNewRestaurant ? [] : prev;
        const existing = base.find(
          (it) => it.dishId === dish.id && it.note === note
        );
        if (existing) {
          return base.map((it) =>
            it.cartItemId === existing.cartItemId
              ? { ...it, quantity: it.quantity + quantity }
              : it
          );
        }
        return [
          ...base,
          {
            cartItemId: `${dish.id}-${Date.now()}-${Math.random()
              .toString(36)
              .slice(2, 7)}`,
            dishId: dish.id,
            restaurantId: dish.restaurantId,
            name: dish.name,
            image: dish.image,
            price: dish.price,
            quantity,
            note,
          },
        ];
      });
      const restaurant = resolveRestaurant(dish.restaurantId);
      if (restaurant) {
        setRestaurantId(restaurant.id);
        setRestaurantName(restaurant.name);
      }
    },
    [restaurantId]
  );

  const incrementItem = useCallback((cartItemId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.cartItemId === cartItemId
          ? { ...it, quantity: it.quantity + 1 }
          : it
      )
    );
  }, []);

  const decrementItem = useCallback((cartItemId: string) => {
    setItems((prev) =>
      prev
        .map((it) =>
          it.cartItemId === cartItemId
            ? { ...it, quantity: it.quantity - 1 }
            : it
        )
        .filter((it) => it.quantity > 0)
    );
  }, []);

  const removeItem = useCallback((cartItemId: string) => {
    setItems((prev) => prev.filter((it) => it.cartItemId !== cartItemId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setRestaurantId(null);
    setRestaurantName(null);
  }, []);

  const reorder = useCallback(
    (order: {
      restaurantId: string;
      restaurantName: string;
      items: Omit<CartItem, "cartItemId">[];
    }) => {
      setRestaurantId(order.restaurantId);
      setRestaurantName(order.restaurantName);
      setItems(
        order.items.map((it, i) => ({
          ...it,
          cartItemId: `${it.dishId}-reorder-${i}`,
        }))
      );
    },
    []
  );

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.price * it.quantity, 0),
    [items]
  );
  const itemCount = useMemo(
    () => items.reduce((sum, it) => sum + it.quantity, 0),
    [items]
  );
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
