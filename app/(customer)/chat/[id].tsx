import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Pressable } from "react-native";
import { ChatThread } from "@/components/chat/ChatThread";
import { Phone } from "@/components/icons";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { usePeerCall } from "@/lib/chat/usePeerCall";
import { useOrderChat } from "@/lib/chat/useOrderChat";
import { colors } from "@/lib/design/tokens";

/** Messagerie du client avec son livreur. */
export default function CustomerChat() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const chat = useOrderChat(id);
  const { call, busy } = usePeerCall(id);

  return (
    <ChatThread
      tone="light"
      chat={chat}
      peerLabel="Votre livreur"
      header={
        <ScreenHeader
          title="Votre livreur"
          right={
            chat.canSend ? (
              <Pressable
                onPress={() => void call()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Appeler votre livreur"
                hitSlop={8}
                className="h-11 w-11 items-center justify-center rounded-full bg-brand-tint active:opacity-70"
              >
                {busy ? (
                  <ActivityIndicator color={colors.brand} />
                ) : (
                  <Phone size={20} color={colors.brand} />
                )}
              </Pressable>
            ) : undefined
          }
        />
      }
    />
  );
}
