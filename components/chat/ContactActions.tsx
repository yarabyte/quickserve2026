import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { MessageSquare, Phone } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { useChatUnread } from "@/lib/chat/useChatUnread";
import { usePeerCall } from "@/lib/chat/usePeerCall";
import { colors } from "@/lib/design/tokens";

type Props = {
  orderId: string | undefined;
  tone: "light" | "dark";
  /** Pour les lecteurs d'écran : « votre livreur », « le client ». */
  peerLabel: string;
  onOpenChat: () => void;
};

const STYLE = {
  light: { button: "border border-cream-border bg-white", text: "text-ink", icon: colors.brand },
  dark: { button: "border border-night-border bg-night-card", text: "text-cloud", icon: colors.brand },
} as const;

/** Deux boutons : écrire (avec le nombre de messages non lus) et appeler. */
export function ContactActions({ orderId, tone, peerLabel, onOpenChat }: Props) {
  const s = STYLE[tone];
  const { unread, refresh } = useChatUnread(orderId);
  const { call, busy } = usePeerCall(orderId);

  // De retour de la conversation, le badge doit déjà refléter ce qui a été lu.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  if (!orderId) return null;
  const unreadLabel = unread > 0 ? `, ${unread} message${unread > 1 ? "s" : ""} non lu${unread > 1 ? "s" : ""}` : "";

  return (
    <View className="flex-row gap-2.5">
      <Pressable
        onPress={onOpenChat}
        accessibilityRole="button"
        accessibilityLabel={`Écrire à ${peerLabel}${unreadLabel}`}
        className={`min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl px-3 active:opacity-70 ${s.button}`}
      >
        <MessageSquare size={20} color={s.icon} />
        <Text className={`text-[15px] font-extrabold ${s.text}`}>Message</Text>
        {unread > 0 ? (
          <View className="min-w-[22px] items-center rounded-full bg-brand px-1.5 py-0.5">
            <Text className="text-[12px] font-extrabold text-white">{unread > 9 ? "9+" : unread}</Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => void call()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Appeler ${peerLabel}`}
        className={`min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-2xl px-3 active:opacity-70 ${s.button}`}
      >
        {busy ? <ActivityIndicator color={s.icon} /> : <Phone size={20} color={s.icon} />}
        <Text className={`text-[15px] font-extrabold ${s.text}`}>Appeler</Text>
      </Pressable>
    </View>
  );
}
