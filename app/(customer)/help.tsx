import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { HelpCircle } from "@/components/icons";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SectionLabel } from "@/components/ui/SectionLabel";
const FAQ_ITEMS = [
  {
    id: "track",
    question: "Comment suivre ma commande ?",
    answer:
      "Après le paiement, l’écran Suivi affiche le statut renvoyé par le serveur, puis la position du livreur une fois la commande récupérée.",
  },
  {
    id: "cancel",
    question: "Puis-je annuler ?",
    answer:
      "Ouvrez la commande et consultez l’aperçu des frais avant d’annuler. Le serveur indique si c’est encore possible.",
  },
  {
    id: "promo",
    question: "Comment utiliser un code promo ?",
    answer:
      "Dans le panier, ajoute un code. La réduction n’est confirmée qu’au devis, au moment du paiement.",
  },
  {
    id: "fees",
    question: "Quels sont les frais de livraison ?",
    answer:
      "Ils sont calculés par le serveur au devis, avec la fourchette d’arrivée, et figés pour la commande.",
  },
];

export default function Help() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Aide & support" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32 }}
          showsVerticalScrollIndicator={false}
        >
          <SectionLabel>QUESTIONS FRÉQUENTES</SectionLabel>
          <View className="mb-5 overflow-hidden rounded-[22px] border border-cream-border bg-white">
            {FAQ_ITEMS.map((item, i) => {
              const open = openId === item.id;
              return (
                <View
                  key={item.id}
                  className={i < FAQ_ITEMS.length - 1 ? "border-b border-cream-border" : ""}
                >
                  <Pressable
                    onPress={() => setOpenId(open ? null : item.id)}
                    className="flex-row items-center gap-3 px-4 py-3.5 active:bg-cream-card"
                  >
                    <HelpCircle size={18} color="#EE5A24" />
                    <Text className="flex-1 text-[16px] font-bold text-ink">
                      {item.question}
                    </Text>
                    <Text className="text-[17px] font-bold text-ink-muted">
                      {open ? "−" : "+"}
                    </Text>
                  </Pressable>
                  {open ? (
                    <Text className="px-4 pb-3.5 text-[15px] leading-[1.45] font-medium text-ink-muted">
                      {item.answer}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          <Text className="text-[15px] font-medium leading-5 text-ink-muted">
            Le code de livraison et le suivi restent dans la commande. Il n’y a pas de ticket d’aide dans l’application.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
