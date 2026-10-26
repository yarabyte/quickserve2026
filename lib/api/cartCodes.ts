import { apiRequest } from "@/lib/api/client";

export type CartCodeLine = {
  item_id: string;
  name?: string;
  unit_price?: number;
  quantity: number;
  line_total?: number;
};

export type CartCode = {
  code: string;
  restaurant_id: string;
  items: CartCodeLine[];
  total_price?: number;
  expires_at?: string;
  expired?: boolean;
};

export function createCartCode(
  restaurantId: string,
  items: { item_id: string; quantity: number }[]
) {
  return apiRequest<CartCode>(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/cart-codes`,
    { method: "POST", body: { items } }
  );
}

export function getCartCode(code: string, signal?: AbortSignal) {
  return apiRequest<CartCode>(
    `/cart-codes/${encodeURIComponent(code.trim().toUpperCase())}`,
    { signal }
  );
}
