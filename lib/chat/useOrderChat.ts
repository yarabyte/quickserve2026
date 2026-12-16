import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import {
  chatErrorMessage,
  isChatClosed,
  isChatUnavailable,
  listOrderMessages,
  markOrderMessagesRead,
  sendOrderMessage,
  type ChatMessage,
  type ChatRole,
  type ChatThreadResponse,
} from "@/lib/api/chat";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import { logDev } from "@/lib/logDev";
import {
  buildRows,
  lastUnreadId,
  mergeMessages,
  messageDraft,
  type PendingMessage,
  type ThreadRow,
} from "@/lib/chat/thread";

export type ChatApi = {
  list: (orderId: string, signal?: AbortSignal) => Promise<ChatThreadResponse>;
  send: (
    orderId: string,
    body: string,
    key: string,
    role?: ChatRole | null
  ) => Promise<ChatMessage>;
  markRead: (orderId: string) => Promise<unknown>;
};

export const defaultChatApi: ChatApi = {
  list: listOrderMessages,
  send: sendOrderMessage,
  markRead: markOrderMessagesRead,
};

/** Relève rapide quand on peut écrire, lente tant que la messagerie n'est pas ouverte. */
export const CHAT_POLL_OPEN_MS = 4000;
export const CHAT_POLL_IDLE_MS = 15000;

export type OrderChat = {
  rows: ThreadRow[];
  items: ChatMessage[];
  canSend: boolean;
  role: ChatRole | null;
  /** Premier chargement en cours. */
  loading: boolean;
  /** La messagerie n'existe pas sur ce serveur ou pour cette commande. */
  unavailable: boolean;
  /** Message d'erreur de la relève, sans effacer ce qui est déjà affiché. */
  error: string | null;
  refresh: () => Promise<void>;
  /** `false` si le texte est vide, trop long ou la messagerie fermée. */
  send: (body: string) => boolean;
  retry: (key: string) => void;
  discard: (key: string) => void;
};

/**
 * Fil de messages d'une commande, entre le client et son livreur : relève
 * régulière, envoi qui se rejoue sans doublon, « lu » marqué une fois par
 * arrivée de messages.
 */
export function useOrderChat(
  orderId: string | undefined,
  options: { enabled?: boolean; api?: ChatApi } = {}
): OrderChat {
  const { enabled = true, api = defaultChatApi } = options;
  const [items, setItems] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [canSend, setCanSend] = useState(false);
  const [role, setRole] = useState<ChatRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mounted = useRef(true);
  const active = useRef(AppState.currentState !== "background");
  const lastMarked = useRef<string | null>(null);
  const itemsRef = useRef<ChatMessage[]>([]);
  itemsRef.current = items;
  const roleRef = useRef<ChatRole | null>(null);
  roleRef.current = role;
  const canSendRef = useRef(false);
  canSendRef.current = canSend;
  const apiRef = useRef(api);
  apiRef.current = api;
  const orderRef = useRef(orderId);
  orderRef.current = orderId;
  // Les envois en attente vivent d'abord ici, de façon synchrone : « réessayer »
  // lit cette liste au moment du toucher, sans attendre le prochain rendu.
  const pendingRef = useRef<PendingMessage[]>([]);
  const inFlight = useRef<Set<string>>(new Set());
  const updatePending = useCallback((change: (list: PendingMessage[]) => PendingMessage[]) => {
    pendingRef.current = change(pendingRef.current);
    setPending(pendingRef.current);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Une autre commande repart de zéro.
  useEffect(() => {
    setItems([]);
    pendingRef.current = [];
    inFlight.current.clear();
    setPending([]);
    setCanSend(false);
    setRole(null);
    setLoading(true);
    setUnavailable(false);
    setError(null);
    lastMarked.current = null;
  }, [orderId]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!orderId) return;
      try {
        const thread = await apiRef.current.list(orderId, signal);
        if (!mounted.current || signal?.aborted) return;
        setItems((current) => mergeMessages(current, thread.items));
        canSendRef.current = thread.canSend;
        setCanSend(thread.canSend);
        if (thread.role) {
          roleRef.current = thread.role;
          setRole(thread.role);
        }
        setUnavailable(false);
        setError(null);

        const unread = lastUnreadId(thread.items);
        if (unread && unread !== lastMarked.current) {
          lastMarked.current = unread;
          apiRef.current
            .markRead(orderId)
            .catch((err) => {
              // Le prochain message reçu relancera le marquage.
              lastMarked.current = null;
              logDev("chat", err);
            });
        }
      } catch (err) {
        if (!mounted.current || signal?.aborted) return;
        if (isChatUnavailable(err)) setUnavailable(true);
        else setError("Messagerie injoignable. Les messages se mettront à jour dès le retour du réseau.");
        logDev("chat", err);
      } finally {
        if (mounted.current && !signal?.aborted) setLoading(false);
      }
    },
    [orderId]
  );

  useEffect(() => {
    if (!orderId || !enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;

    const tick = async () => {
      if (stopped) return;
      if (active.current) await load(controller.signal);
      if (stopped) return;
      timer = setTimeout(tick, canSendRef.current ? CHAT_POLL_OPEN_MS : CHAT_POLL_IDLE_MS);
    };
    void tick();

    const sub = AppState.addEventListener("change", (state) => {
      const wasActive = active.current;
      active.current = state === "active";
      if (!wasActive && active.current) {
        if (timer) clearTimeout(timer);
        void tick();
      }
    });

    return () => {
      stopped = true;
      controller.abort();
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [orderId, enabled, load]);

  const refresh = useCallback(() => load(), [load]);

  const deliver = useCallback(
    (entry: PendingMessage) => {
      const forOrder = orderRef.current;
      if (!forOrder || inFlight.current.has(entry.key)) return;
      inFlight.current.add(entry.key);
      // Une réponse qui arrive après un changement de commande ne doit rien toucher.
      const stale = () => !mounted.current || orderRef.current !== forOrder;
      apiRef.current
        .send(forOrder, entry.body, entry.key, roleRef.current)
        .then((message) => {
          if (stale()) return;
          setItems((current) => mergeMessages(current, [message]));
          updatePending((list) => list.filter((p) => p.key !== entry.key));
          setError(null);
        })
        .catch((err) => {
          if (stale()) return;
          if (isChatClosed(err)) {
            canSendRef.current = false;
            setCanSend(false);
          }
          updatePending((list) =>
            list.map((p) =>
              p.key === entry.key ? { ...p, state: "failed", error: chatErrorMessage(err) } : p
            )
          );
          logDev("chat", err);
        })
        .finally(() => {
          inFlight.current.delete(entry.key);
        });
    },
    [updatePending]
  );

  const send = useCallback(
    (body: string) => {
      const draft = messageDraft(body);
      if (!orderId || !draft.ok || !canSendRef.current) return false;
      const entry: PendingMessage = {
        key: newIdempotencyKey(),
        body: draft.text,
        knownIds: itemsRef.current.map((m) => m.id),
        state: "sending",
      };
      updatePending((list) => [...list, entry]);
      deliver(entry);
      return true;
    },
    [deliver, orderId, updatePending]
  );

  const retry = useCallback(
    (key: string) => {
      const failed = pendingRef.current.find((p) => p.key === key);
      if (!failed || failed.state !== "failed" || inFlight.current.has(key)) return;
      // Même clé, même texte : si le premier envoi est passé, le serveur répond avec le même message.
      const entry: PendingMessage = {
        ...failed,
        state: "sending",
        error: undefined,
        knownIds: itemsRef.current.map((m) => m.id),
      };
      updatePending((list) => list.map((p) => (p.key === key ? entry : p)));
      deliver(entry);
    },
    [deliver, updatePending]
  );

  const discard = useCallback(
    (key: string) => {
      updatePending((list) => list.filter((p) => !(p.key === key && p.state === "failed")));
    },
    [updatePending]
  );

  const rows = useMemo(() => buildRows(items, pending), [items, pending]);

  return { rows, items, canSend, role, loading, unavailable, error, refresh, send, retry, discard };
}
