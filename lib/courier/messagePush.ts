import type { Mission } from "@/lib/api/courier";
import { hasActiveMission } from "@/lib/courier/resolveCourierRoute";

/**
 * Faut-il ouvrir la messagerie ? Seulement au toucher d'une notification de
 * message, tant qu'une course est en cours et que le message concerne sa
 * commande. Une notification qui arrive pendant que l'app est ouverte ne
 * déplace jamais l'écran : le badge du bouton « Message » suffit.
 */
export function shouldOpenChat(
  push: { kind: string; orderId?: string },
  tapped: boolean,
  mission: Mission | null | undefined
): boolean {
  if (!tapped || push.kind !== "message") return false;
  if (!hasActiveMission(mission)) return false;
  if (!push.orderId) return true;
  return mission?.order_ids?.includes(push.orderId) ?? false;
}
