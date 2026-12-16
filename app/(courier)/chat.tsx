import { router } from "expo-router";
import { ActivityIndicator, Pressable } from "react-native";
import { ChatThread } from "@/components/chat/ChatThread";
import { BackHeader } from "@/components/courier/BackHeader";
import { Phone } from "@/components/icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCourierSession } from "@/context/CourierSessionContext";
import { usePeerCall } from "@/lib/chat/usePeerCall";
import { useOrderChat } from "@/lib/chat/useOrderChat";
import { colors } from "@/lib/design/tokens";
import { resolveCourierRoute } from "@/lib/courier/resolveCourierRoute";

/** Messagerie du coursier avec le client de la course en cours. */
export default function CourierChat() {
  const { mission, navigation } = useCourierSession();
  const orderId = navigation?.order_id ?? mission?.order_ids?.[0];
  const chat = useOrderChat(orderId);
  const { call, busy } = usePeerCall(orderId);

  // Ouvert depuis une notification, l'écran n'a pas d'historique : on revient
  // à la course, pas à l'accueil.
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(resolveCourierRoute(mission));
  };

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-night-bg">
      <ChatThread
        tone="dark"
        chat={chat}
        peerLabel="Le client"
        header={
          <BackHeader
            title="Le client"
            onBack={back}
            right={
              chat.canSend ? (
                <Pressable
                  onPress={() => void call()}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Appeler le client"
                  hitSlop={8}
                  className="h-11 w-11 items-center justify-center rounded-full bg-night-card active:opacity-70"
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
    </SafeAreaView>
  );
}
