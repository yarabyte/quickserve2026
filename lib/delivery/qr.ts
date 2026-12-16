/**
 * QR code de remise. Le serveur donne au client `qr_payload` :
 * `QS1.<order_id>.<code>`. Le livreur le scanne au lieu de se faire dicter le
 * code ; la vérification reste celle du code à 4 caractères, côté serveur.
 */

export const DELIVERY_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Garde les seuls caractères valides, en majuscules, 4 au plus. */
export function sanitizeDeliveryCode(value: string): string {
  return value
    .toUpperCase()
    .split("")
    .filter((ch) => DELIVERY_CODE_ALPHABET.includes(ch))
    .join("")
    .slice(0, 4);
}

export type ScannedDelivery =
  | { ok: true; orderId: string; code: string }
  | { ok: false; reason: "not_quick_serve" | "wrong_order" };

const QR_FORMAT = /^QS1\.([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9]{4})$/;

/**
 * Lit un QR scanné. `expectedOrderId` est la commande en cours de remise : un
 * QR d'une autre commande est refusé ici, sans coûter d'essai au serveur.
 */
export function readDeliveryQr(
  data: string,
  expectedOrderId?: string
): ScannedDelivery {
  const match = QR_FORMAT.exec((data ?? "").trim());
  if (!match) return { ok: false, reason: "not_quick_serve" };
  const [, orderId, rawCode] = match;
  const code = rawCode.toUpperCase();
  if (sanitizeDeliveryCode(code) !== code) {
    return { ok: false, reason: "not_quick_serve" };
  }
  if (expectedOrderId && orderId !== expectedOrderId) {
    return { ok: false, reason: "wrong_order" };
  }
  return { ok: true, orderId, code };
}
