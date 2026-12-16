/**
 * Statuts où le client peut joindre son livreur : le serveur ouvre la
 * messagerie dès qu'un livreur est assigné et la ferme à la fin de la
 * livraison (`chat_closed`). Le serveur reste juge : ceci ne sert qu'à ne pas
 * montrer des boutons qui ne répondront rien.
 */
const CHAT_WINDOW = new Set([
  "COURIER_ASSIGNED",
  "AT_RESTAURANT",
  "PICKED_UP",
  "DELIVERING",
  "AT_CLIENT",
]);

export function isChatWindow(status: string | null | undefined): boolean {
  return !!status && CHAT_WINDOW.has(status);
}
