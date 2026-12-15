export type IncomingOffer = {
  id: string;
  event?: string;
  missionId?: string;
  expiresAt?: string;
  fare?: number;
  currency?: string;
  pickupName?: string;
  pickupAddress?: string;
  pickupDistanceM?: number;
  dropoffAddress?: string;
  dropoffDistanceM?: number;
  etaMinutes?: number;
  totalDistanceM?: number;
  orderIds?: string[];
  tip?: number;
  deliveryFee?: number;
  paymentMethod?: string;
  premiumXaf?: number;
  estEarningsXaf?: number;
  pickupLat?: number;
  pickupLng?: number;
  dropoffLat?: number;
  dropoffLng?: number;
  wave?: number;
  /** Driver-first terms from push/poll — display only, never echo back. */
  terms?: Record<string, unknown>;
};

export type LocalTrip = {
  id: string;
  missionId: string;
  orderIds: string[];
  restaurantName: string;
  address: string;
  fare?: number;
  tip?: number;
  collected?: number;
  paymentMethod?: string;
  status: "completed" | "failed" | "cancelled" | "active";
  endedAt: string;
  /** Server order status when hydrated from GET /v1/orders. */
  orderStatus?: string;
};
