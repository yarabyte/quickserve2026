import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ClosuresPanel } from "@/components/restaurant/ClosuresPanel";
import { OperationSettingsPanel } from "@/components/restaurant/OperationSettingsPanel";
import { PerformancePanel } from "@/components/restaurant/PerformancePanel";
import { PromotionsPanel } from "@/components/restaurant/PromotionsPanel";
import { TeamPanel } from "@/components/restaurant/TeamPanel";

export type ManageSectionKey = "closures" | "promotions" | "performance" | "settings" | "team";

export const MANAGE_SECTIONS: { key: ManageSectionKey; title: string; subtitle: string }[] = [
  { key: "closures", title: "Fermetures", subtitle: "Congés, travaux, jours fériés" },
  { key: "promotions", title: "Promotions", subtitle: "Vos codes promo" },
  { key: "performance", title: "Performance", subtitle: "Vues, commandes, ponctualité" },
  { key: "settings", title: "Réglages", subtitle: "Délai d’acceptation des commandes" },
  { key: "team", title: "Équipe", subtitle: "Membres et invitations" },
];

/**
 * Onglet « Gestion » : cinq sections repliables, une seule ouverte à la fois
 * (la première au départ). Seule la section ouverte est montée, donc seule elle
 * interroge le serveur.
 */
export function RestaurantManagementTab({
  restaurantId,
  currentAccountId,
  initialOpen = "closures",
}: {
  restaurantId: string;
  currentAccountId?: string | null;
  initialOpen?: ManageSectionKey;
}) {
  const [open, setOpen] = useState<ManageSectionKey | null>(initialOpen);

  return (
    <View className="gap-3">
      {MANAGE_SECTIONS.map((section) => {
        const expanded = open === section.key;
        return (
          <View
            key={section.key}
            className="overflow-hidden rounded-[22px] border border-cream-border bg-cream-card"
          >
            <Pressable
              onPress={() => setOpen(expanded ? null : section.key)}
              accessibilityRole="button"
              accessibilityLabel={section.title}
              accessibilityHint={expanded ? "Replier la section" : "Déplier la section"}
              accessibilityState={{ expanded }}
              style={{ minHeight: 56 }}
              className="flex-row items-center justify-between gap-3 px-4 py-3 active:opacity-80"
            >
              <View className="min-w-0 flex-1">
                <Text className="text-[17px] font-extrabold text-ink">{section.title}</Text>
                <Text className="text-[14px] font-medium text-ink-muted">{section.subtitle}</Text>
              </View>
              <Text
                importantForAccessibility="no"
                accessibilityElementsHidden
                className="text-[18px] font-bold text-ink-muted"
              >
                {expanded ? "−" : "+"}
              </Text>
            </Pressable>
            {expanded ? (
              <View className="px-3 pb-3">
                {section.key === "closures" ? <ClosuresPanel restaurantId={restaurantId} /> : null}
                {section.key === "promotions" ? (
                  <PromotionsPanel restaurantId={restaurantId} />
                ) : null}
                {section.key === "performance" ? (
                  <PerformancePanel restaurantId={restaurantId} />
                ) : null}
                {section.key === "settings" ? (
                  <OperationSettingsPanel restaurantId={restaurantId} />
                ) : null}
                {section.key === "team" ? (
                  <TeamPanel restaurantId={restaurantId} currentAccountId={currentAccountId} />
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
