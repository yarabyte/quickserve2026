import type { OrderStatus } from "@/lib/api/orders";

export const TERMINAL_STATUSES: OrderStatus[] = [
  "DELIVERED",
  "DELIVERY_FAILED",
  "CANCELLED",
];

export const LIVE_TRACKING_STATUSES: OrderStatus[] = [
  "PICKED_UP",
  "DELIVERING",
  "AT_CLIENT",
];

/** Commande payée mais pas encore en route : on attend le restaurant ou un livreur. */
export const WAITING_STATUSES: OrderStatus[] = [
  "PAYMENT_PENDING",
  "PAID",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "COURIER_ASSIGNED",
  "AT_RESTAURANT",
];

export const DELIVERY_CODE_STATUSES: OrderStatus[] = [
  "PICKED_UP",
  "DELIVERING",
  "AT_CLIENT",
];

const LABELS: Record<OrderStatus, string> = {
  DRAFT: "Brouillon",
  PAYMENT_PENDING: "Paiement en cours",
  PAID: "Payée",
  ACCEPTED: "Acceptée",
  PREPARING: "En préparation",
  COURIER_ASSIGNED: "Livreur assigné",
  AT_RESTAURANT: "Au restaurant",
  READY: "Prête",
  PICKED_UP: "Récupérée",
  DELIVERING: "En livraison",
  AT_CLIENT: "Livreur arrivé",
  DELIVERED: "Livrée",
  DELIVERY_FAILED: "Livraison échouée",
  CANCELLED: "Annulée",
};

const RANK: Record<OrderStatus, number> = {
  DRAFT: 0,
  CANCELLED: 0,
  PAYMENT_PENDING: 1,
  PAID: 2,
  ACCEPTED: 3,
  PREPARING: 4,
  READY: 5,
  COURIER_ASSIGNED: 6,
  AT_RESTAURANT: 7,
  PICKED_UP: 8,
  DELIVERING: 9,
  AT_CLIENT: 10,
  DELIVERED: 11,
  DELIVERY_FAILED: 11,
};

const PROGRESS: Record<OrderStatus, number> = {
  DRAFT: 0,
  PAYMENT_PENDING: 0,
  PAID: 1,
  ACCEPTED: 1,
  PREPARING: 2,
  COURIER_ASSIGNED: 3,
  AT_RESTAURANT: 3,
  READY: 3,
  PICKED_UP: 4,
  DELIVERING: 4,
  AT_CLIENT: 5,
  DELIVERED: 6,
  DELIVERY_FAILED: 6,
  CANCELLED: 0,
};

const ETA_MINUTES: Record<OrderStatus, number> = {
  DRAFT: 30,
  PAYMENT_PENDING: 30,
  PAID: 28,
  ACCEPTED: 25,
  PREPARING: 20,
  COURIER_ASSIGNED: 18,
  AT_RESTAURANT: 14,
  READY: 12,
  PICKED_UP: 10,
  DELIVERING: 8,
  AT_CLIENT: 2,
  DELIVERED: 0,
  DELIVERY_FAILED: 0,
  CANCELLED: 0,
};

export const ORDER_PROGRESS_STEPS = 6;

export function orderStatusLabel(status: OrderStatus | string): string {
  return LABELS[status as OrderStatus] ?? status;
}

export function orderProgressStep(status: OrderStatus | string): number {
  return PROGRESS[status as OrderStatus] ?? 0;
}

export function orderStatusRank(status: OrderStatus | string): number {
  return RANK[status as OrderStatus] ?? 0;
}

export function orderEtaMinutes(status: OrderStatus | string): number {
  return ETA_MINUTES[status as OrderStatus] ?? 20;
}

export function isTerminalStatus(status: OrderStatus | string): boolean {
  return TERMINAL_STATUSES.includes(status as OrderStatus);
}

export function isLiveTrackingStatus(status: OrderStatus | string): boolean {
  return LIVE_TRACKING_STATUSES.includes(status as OrderStatus);
}

export function isWaitingStatus(status: OrderStatus | string): boolean {
  return WAITING_STATUSES.includes(status as OrderStatus);
}

export function canShowDeliveryCode(status: OrderStatus | string): boolean {
  return DELIVERY_CODE_STATUSES.includes(status as OrderStatus);
}

export function isActiveOrderStatus(status: OrderStatus | string): boolean {
  return !isTerminalStatus(status) && status !== "DRAFT";
}

/** Visible for couriers only after the kitchen marked the ticket ready. */
export function isAwaitingCourier(status: OrderStatus | string): boolean {
  return status === "READY";
}

export function shortOrderNumber(orderId: string): string {
  const compact = orderId.replace(/^ORD-/i, "");
  return `#${compact.slice(0, 8).toUpperCase()}`;
}

/** Why no courier is on the map yet — restaurant accept + shift must happen first. */
export function courierAssignmentHint(status: OrderStatus | string): string {
  switch (status) {
    case "PAYMENT_PENDING":
      return "Paiement en cours. Le restaurant et le livreur n’interviennent qu’après.";
    case "PAID":
      return "Le restaurant n’a pas encore accepté. Aucun livreur ne peut être assigné avant ça.";
    case "ACCEPTED":
    case "PREPARING":
      return "Le restaurant prépare. Il doit marquer la commande « prête » pour que le livreur puisse récupérer.";
    case "READY":
      return "Commande prête. En attente d’un livreur en ligne (KYC validé, shift ouvert).";
    case "COURIER_ASSIGNED":
    case "AT_RESTAURANT":
      return "Un livreur a été assigné et se dirige vers le restaurant.";
    case "PICKED_UP":
    case "DELIVERING":
      return "Votre livreur est en route.";
    case "AT_CLIENT":
      return "Votre livreur est arrivé.";
    case "DELIVERED":
      return "Commande livrée. Merci et bon appétit !";
    case "DELIVERY_FAILED":
      return "La livraison n’a pas pu aboutir.";
    default:
      return "Assigné dès que la commande est prête";
  }
}

export type TrackingChip = { label: string; tone: "info" | "success" | "danger" };

/**
 * Short line shown over the live map. It only says what is true: an unpaid
 * order is not "en préparation", and neither is one the restaurant has not
 * accepted yet.
 */
export function trackingChip(status: OrderStatus | string): TrackingChip | null {
  switch (status) {
    case "DRAFT":
      return { label: "Commande non payée", tone: "info" };
    case "PAYMENT_PENDING":
      return { label: "Paiement en attente", tone: "info" };
    case "PAID":
      return { label: "En attente du restaurant", tone: "info" };
    case "ACCEPTED":
    case "PREPARING":
    case "READY":
      return { label: "En préparation", tone: "info" };
    case "COURIER_ASSIGNED":
    case "AT_RESTAURANT":
      return { label: "Livreur en route vers le restaurant", tone: "info" };
    case "PICKED_UP":
    case "DELIVERING":
      return { label: "Livreur en route vers vous", tone: "info" };
    case "AT_CLIENT":
      return { label: "Votre livreur est arrivé", tone: "success" };
    case "DELIVERED":
      return { label: "Livrée", tone: "success" };
    case "DELIVERY_FAILED":
      return { label: "Livraison non aboutie", tone: "danger" };
    case "CANCELLED":
      return { label: "Commande annulée", tone: "danger" };
    default:
      return null;
  }
}

const UNPAID_STATUSES = ["DRAFT", "PAYMENT_PENDING", "CANCELLED"];
const ENDED_STATUSES = ["DELIVERED", "DELIVERY_FAILED", "CANCELLED"];

/**
 * Label of the grand total on the confirmation screen. "Total payé" is only
 * true once money moved: an order paid in cash is settled at the door, so it
 * must not read "payé" while the courier is still on the way.
 */
export function orderTotalLabel(
  paymentMethod: string | null | undefined,
  status: OrderStatus | string
): string {
  if (UNPAID_STATUSES.includes(status)) return "Total";
  if (paymentMethod === "cash") {
    return status === "DELIVERED" ? "Total payé" : "Total à payer à la livraison";
  }
  return ENDED_STATUSES.includes(status) && status !== "DELIVERED"
    ? "Total"
    : "Total payé";
}
