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
  status: "completed" | "failed" | "cancelled";
  endedAt: string;
};
