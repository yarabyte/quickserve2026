import { MAX_MESSAGE_LENGTH, type ChatMessage } from "@/lib/api/chat";

/** Un message en cours d'envoi, ou dont l'envoi a échoué, avant que le serveur ne le confirme. */
export type PendingMessage = {
  /** Clé d'idempotence : la même à chaque nouvel essai du même message. */
  key: string;
  body: string;
  /** Identifiants des messages déjà là au départ de l'envoi : seuls les nouveaux peuvent en être l'écho. */
  knownIds: string[];
  state: "sending" | "failed";
  error?: string;
};

export type ThreadRow =
  | { kind: "message"; message: ChatMessage; showTime: boolean; seen: boolean }
  | { kind: "pending"; pending: PendingMessage };

/** Deux messages du même auteur à moins de 3 minutes forment un groupe : une seule heure. */
const GROUP_GAP_MS = 3 * 60_000;

/** Ajoute ou remplace par `id`, puis remet dans l'ordre d'arrivée. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => {
    const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return delta !== 0 ? delta : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Messages reçus qu'on n'a pas encore lus. */
export function unreadCount(items: ChatMessage[]): number {
  let n = 0;
  for (const m of items) if (!m.mine && !m.readAt) n += 1;
  return n;
}

/** Identifiant du dernier message reçu non lu : sert à n'appeler « lu » qu'une fois par arrivée. */
export function lastUnreadId(items: ChatMessage[]): string | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const m = items[i];
    if (!m.mine && !m.readAt) return m.id;
  }
  return null;
}

export function messageDraft(body: string): { text: string; ok: boolean; remaining: number } {
  const text = body.trim();
  const length = [...text].length;
  return { text, ok: length > 0 && length <= MAX_MESSAGE_LENGTH, remaining: MAX_MESSAGE_LENGTH - length };
}

function sameWords(a: string, b: string) {
  return a.trim() === b.trim();
}

/**
 * Lignes à afficher. Un message en cours d'envoi que le serveur a déjà
 * enregistré (la relève arrive avant la réponse de l'envoi) n'est montré
 * qu'une fois : on masque l'exemplaire du serveur jusqu'à la confirmation.
 * Aucune comparaison d'heures : seuls les messages apparus depuis le départ de
 * l'envoi peuvent en être l'écho, donc un « OK » envoyé plus tôt reste affiché.
 */
export function buildRows(items: ChatMessage[], pending: PendingMessage[]): ThreadRow[] {
  const shadowed = new Set<string>();
  for (const p of pending) {
    if (p.state !== "sending") continue;
    const known = new Set(p.knownIds);
    const twin = items.find(
      (m) => m.mine && !known.has(m.id) && !shadowed.has(m.id) && sameWords(m.body, p.body)
    );
    if (twin) shadowed.add(twin.id);
  }
  const shown = items.filter((m) => !shadowed.has(m.id));

  const lastMineRead = (() => {
    for (let i = shown.length - 1; i >= 0; i -= 1) {
      if (shown[i].mine) return shown[i].readAt ? shown[i].id : null;
    }
    return null;
  })();

  const rows: ThreadRow[] = shown.map((message, i) => {
    const next = shown[i + 1];
    const grouped =
      next != null &&
      next.mine === message.mine &&
      Date.parse(next.createdAt) - Date.parse(message.createdAt) < GROUP_GAP_MS;
    return { kind: "message", message, showTime: !grouped, seen: message.id === lastMineRead };
  });
  for (const p of pending) rows.push({ kind: "pending", pending: p });
  return rows;
}

/** « 14:32 » en heure locale. */
export function messageTime(createdAt: string): string {
  const at = new Date(createdAt);
  if (Number.isNaN(at.getTime())) return "";
  return `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
}
