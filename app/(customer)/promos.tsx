import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { useBootstrap } from "@/context/BootstrapContext";
import { cardShadow } from "@/lib/shadows";

export default function Promos() {
  const { promotions } = useBootstrap();

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Promos" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32, gap: 14 }}
          showsVerticalScrollIndicator={false}
        >

          {promotions.length === 0 ? (
            <Text className="text-[14px] font-medium text-ink-muted">
              Aucune promotion active pour le moment.
            </Text>
          ) : (
            <View className="gap-3">
              <SectionLabel>PROMOS ACTIVES</SectionLabel>
              {promotions.map((promo, idx) => (
                <View
                  key={String(promo.id ?? promo.code ?? idx)}
                  className="rounded-[22px] border border-cream-border bg-white p-4"
                  style={cardShadow}
                >
                  <Text className="text-[16px] font-extrabold text-ink">
                    {String(promo.title ?? promo.code ?? "Offre Quick Serve")}
                  </Text>
                  {promo.description ? (
                    <Text className="mt-1 text-[13px] font-medium text-ink-muted">
                      {String(promo.description)}
                    </Text>
                  ) : null}
                  {promo.code ? (
                    <Text className="mt-2 text-[12px] font-bold text-brand">
                      Code {String(promo.code)}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}

        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
