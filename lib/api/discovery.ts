import { authedRequest } from "@/lib/api/client";
import { isCourierApp } from "@/lib/appVariant";
import { newIdempotencyKey } from "@/lib/auth/uuid";

export type DiscoveryKind = "impression" | "menu_view" | "add_to_cart" | "quote";

/** Funnel beacon. Client role only; duplicates of the same event_id are ignored. */
export function trackDiscovery(input: {
  restaurantId: string;
  kind: DiscoveryKind;
  eventId?: string;
}) {
  if (isCourierApp || !input.restaurantId) return;
  const eventId = input.eventId ?? newIdempotencyKey();
  void authedRequest<void>("/discovery/events", {
    method: "POST",
    body: {
      event_id: eventId,
      restaurant_id: input.restaurantId,
      kind: input.kind,
    },
    idempotencyKey: newIdempotencyKey(),
  }).catch(() => {
    // Guests and other roles are not part of this funnel.
  });
}
