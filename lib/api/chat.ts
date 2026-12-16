import { ApiError, authedRequest } from "@/lib/api/client";

/** Longueur maximale d'un message, la même que la contrainte SQL du serveur. */
export const MAX_MESSAGE_LENGTH = 500;

export type ChatRole = "client" | "courier";

export type ChatMessage = {
  id: string;
  orderId: string;
  senderRole: ChatRole;
  body: string;
  createdAt: string;
  readAt?: string;
  /** Écrit par la personne qui regarde l'écran. */
  mine: boolean;
};

export type ChatThreadResponse = {
  items: ChatMessage[];
  /** La messagerie est ouverte (livreur assigné, livraison pas terminée). */
  canSend: boolean;
  /** Rôle de la personne qui regarde l'écran, d'après le serveur. */
  role: ChatRole | null;
};

export type ChatContact = {
  role: ChatRole | null;
  displayName: string;
  /** Absent quand l'autre partie n'a pas de numéro. */
  phone?: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asRole(value: unknown): ChatRole | null {
  return value === "client" || value === "courier" ? value : null;
}

/** Lecture d'un message du serveur ; `null` si l'essentiel manque. */
export function parseChatMessage(raw: unknown, viewerRole?: ChatRole | null): ChatMessage | null {
  const o = asRecord(raw);
  if (!o) return null;
  const id = asString(o.id);
  const body = typeof o.body === "string" ? o.body : undefined;
  const senderRole = asRole(o.sender_role ?? o.senderRole);
  const createdAt = asString(o.created_at ?? o.createdAt);
  if (!id || body == null || !senderRole || !createdAt) return null;
  const mine =
    typeof o.mine === "boolean" ? o.mine : viewerRole != null && senderRole === viewerRole;
  return {
    id,
    orderId: asString(o.order_id ?? o.orderId) ?? "",
    senderRole,
    body,
    createdAt,
    readAt: asString(o.read_at ?? o.readAt),
    mine,
  };
}

export function parseChatThread(raw: unknown): ChatThreadResponse {
  const root = asRecord(raw);
  const role = asRole(root?.role);
  const list = Array.isArray(raw) ? raw : Array.isArray(root?.items) ? root.items : [];
  const items: ChatMessage[] = [];
  for (const entry of list) {
    const message = parseChatMessage(entry, role);
    if (message) items.push(message);
  }
  // Le serveur les rend dans l'ordre ; ce tri protège d'un ordre inattendu sans mélanger les égalités.
  items.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return { items, canSend: root?.can_send === true, role };
}

export function parseChatContact(raw: unknown): ChatContact | null {
  const o = asRecord(raw);
  if (!o) return null;
  const displayName = asString(o.display_name ?? o.displayName ?? o.name);
  if (!displayName) return null;
  return {
    role: asRole(o.role),
    displayName,
    phone: asString(o.phone),
  };
}

const orderPath = (orderId: string) => `/orders/${encodeURIComponent(orderId)}`;

export async function listOrderMessages(
  orderId: string,
  signal?: AbortSignal
): Promise<ChatThreadResponse> {
  const raw = await authedRequest<unknown>(`${orderPath(orderId)}/messages`, { signal });
  return parseChatThread(raw);
}

/**
 * Envoie un message. `idempotencyKey` identifie l'action de l'utilisateur : un
 * nouvel essai après un délai dépassé la réutilise, et le serveur n'enregistre
 * le message qu'une fois.
 */
export async function sendOrderMessage(
  orderId: string,
  body: string,
  idempotencyKey: string,
  viewerRole?: ChatRole | null
): Promise<ChatMessage> {
  const raw = await authedRequest<unknown>(`${orderPath(orderId)}/messages`, {
    method: "POST",
    body: { body },
    idempotencyKey,
  });
  const message = parseChatMessage(raw, viewerRole ?? null);
  if (!message) throw new Error("Réponse de messagerie illisible");
  return { ...message, mine: true };
}

export function markOrderMessagesRead(orderId: string) {
  return authedRequest<unknown>(`${orderPath(orderId)}/messages/read`, { method: "POST" });
}

export async function getOrderContact(
  orderId: string,
  signal?: AbortSignal
): Promise<ChatContact | null> {
  const raw = await authedRequest<unknown>(`${orderPath(orderId)}/contact`, { signal });
  return parseChatContact(raw);
}

/** Le serveur ne propose pas (encore) la messagerie : 404 ou 405 sur l'ancien backend. */
export function isChatUnavailable(err: unknown): boolean {
  return err instanceof ApiError && (err.problem.status === 404 || err.problem.status === 405);
}

/** La messagerie est fermée pour cette commande (livraison terminée ou sans livreur). */
export function isChatClosed(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.problem.status === 409 &&
    (err.problem.code === "chat_closed" || err.problem.code === "contact_closed")
  );
}

/** Message texte à montrer à la personne pour une erreur de messagerie. */
export function chatErrorMessage(err: unknown): string {
  if (isChatClosed(err)) return "La messagerie est fermée : la livraison est terminée.";
  if (err instanceof ApiError && err.problem.status === 422) {
    return err.problem.userMessage || "Écrivez un message de 500 caractères au plus.";
  }
  if (isChatUnavailable(err)) return "La messagerie n’est pas disponible pour cette commande.";
  if (err instanceof ApiError && err.problem.userMessage) return err.problem.userMessage;
  return "Impossible d’envoyer le message. Vérifiez votre connexion et réessayez.";
}
