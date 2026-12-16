import { useCallback, useEffect, useRef, useState } from "react";
import { isChatUnavailable, listOrderMessages, type ChatThreadResponse } from "@/lib/api/chat";
import { unreadCount } from "@/lib/chat/thread";
import { foregroundInterval } from "@/lib/foregroundInterval";

/** Le badge n'a pas besoin d'être vif : l'écran de messagerie relève plus vite. */
export const CHAT_UNREAD_POLL_MS = 20_000;

/**
 * Nombre de messages reçus et non lus d'une commande, pour le badge du bouton
 * « Message ». S'arrête seul si le serveur n'a pas la messagerie (404/405).
 */
export function useChatUnread(
  orderId: string | undefined,
  options: {
    enabled?: boolean;
    list?: (orderId: string) => Promise<ChatThreadResponse>;
  } = {}
) {
  const { enabled = true, list = listOrderMessages } = options;
  const [unread, setUnread] = useState(0);
  const orderRef = useRef(orderId);
  orderRef.current = orderId;
  const listRef = useRef(list);
  listRef.current = list;
  const busy = useRef(false);
  const stopped = useRef(false);

  const refresh = useCallback(async () => {
    const id = orderRef.current;
    if (!id || stopped.current || busy.current) return;
    busy.current = true;
    try {
      const thread = await listRef.current(id);
      // La commande a pu changer pendant l'attente : on ignore la réponse.
      if (orderRef.current === id) setUnread(unreadCount(thread.items));
    } catch (err) {
      if (isChatUnavailable(err)) {
        stopped.current = true;
        setUnread(0);
      }
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    stopped.current = false;
    setUnread(0);
    if (!orderId || !enabled) return;
    void refresh();
    return foregroundInterval(() => void refresh(), CHAT_UNREAD_POLL_MS);
  }, [orderId, enabled, refresh]);

  return { unread, refresh };
}
