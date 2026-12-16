import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { EmptyNote, ManageCard, PanelGate, Pill } from "@/components/restaurant/ManageUi";
import {
  DASH,
  PRIORITY_LABEL,
  percentOf,
  showCount,
  showPercent,
} from "@/components/restaurant/manageHelpers";
import { usePanelData } from "@/components/restaurant/usePanelData";
import { Chip } from "@/components/ui/Chip";
import {
  getRestaurantPerformance,
  type PerformancePeriod,
  type RestaurantPerformance,
} from "@/lib/api/restaurantPartner";
import { formatDurationSec } from "@/lib/format";

const PERIODS: PerformancePeriod[] = [7, 28, 90];

const COMPONENTS: { key: keyof RestaurantPerformance["breakdown"]; label: string; weight: number }[] = [
  { key: "reliability", label: "Fiabilité de préparation", weight: 35 },
  { key: "rating", label: "Note des clients", weight: 25 },
  { key: "conversion", label: "Conversion", weight: 20 },
  { key: "menuQuality", label: "Qualité du menu", weight: 20 },
];

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${label} : ${value}`}
      className="min-w-[44%] flex-1 rounded-2xl border border-cream-border p-3"
    >
      <Text className="text-[13px] font-bold text-ink-muted">{label}</Text>
      <Text className="mt-0.5 text-[20px] font-extrabold text-ink">{value}</Text>
      {hint ? <Text className="mt-0.5 text-[13px] font-medium text-ink-muted">{hint}</Text> : null}
    </View>
  );
}

function Bar({ label, weight, value }: { label: string; weight: number; value: number | null }) {
  const width = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <View
      accessible
      accessibilityLabel={`${label}, poids ${weight} %, ${value === null ? "indisponible" : `${Math.round(value)} sur 100`}`}
    >
      <View className="flex-row justify-between">
        <Text className="text-[15px] font-semibold text-ink-soft">
          {label} ({weight}&nbsp;%)
        </Text>
        <Text className="text-[15px] font-extrabold text-ink">
          {value === null ? DASH : Math.round(value)}
        </Text>
      </View>
      <View className="mt-1 h-2 overflow-hidden rounded-full bg-cream-bg">
        <View className="h-2 rounded-full bg-brand" style={{ width: `${width}%` }} />
      </View>
    </View>
  );
}

/** Performance du restaurant sur 7, 28 ou 90 jours (lecture seule, propriétaire). */
export function PerformancePanel({ restaurantId }: { restaurantId: string }) {
  const [days, setDays] = useState<PerformancePeriod>(28);
  const load = useCallback(() => getRestaurantPerformance(restaurantId, days), [restaurantId, days]);
  const { status, data, message, reload } = usePanelData(load, { ownerOnly: true });

  const p = data;
  const prepOnTime = p ? percentOf(p.prepOnTimeOrders, p.prepMeasuredOrders) : null;
  const deliveryOnTime = p ? percentOf(p.onTimeOrders, p.deliveredOrders) : null;
  const menuComplete = p ? percentOf(p.completeMenuItems, p.menuItems) : null;
  const hasRatings = p?.ratingCount != null && p.ratingCount > 0;
  const hasPrep = p?.prepMeasuredOrders != null && p.prepMeasuredOrders > 0;

  return (
    <PanelGate status={status} message={message} hasData={p !== null} onRetry={() => void reload()}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Période analysée"
        className="flex-row flex-wrap gap-2"
      >
        {PERIODS.map((value) => (
          <Chip
            key={value}
            label={`${value} jours`}
            selected={days === value}
            accessibilityRole="radio"
            onPress={() => setDays(value)}
          />
        ))}
        {status === "loading" && p ? (
          <ActivityIndicator accessibilityLabel="Mise à jour en cours" className="ml-1 self-center" />
        ) : null}
      </View>

      {p ? (
        <>
          <ManageCard title="SCORE">
            <Text
              accessibilityLabel={
                p.score === null ? "Score indisponible" : `Score ${Math.round(p.score)} sur 100`
              }
              className="text-[34px] font-extrabold text-ink"
            >
              {p.score === null ? DASH : Math.round(p.score)}
              <Text className="text-[18px] font-bold text-ink-muted"> / 100</Text>
            </Text>
            {p.scoreStatus === "shadow" ? (
              <Text className="mt-1 text-[14px] font-medium text-ink-muted">
                Score indicatif : il n’influence pas encore la place de votre restaurant dans les
                résultats.
              </Text>
            ) : null}
            {p.minimumSampleReady === false ? (
              <Text className="mt-1 text-[14px] font-medium text-ink-muted">
                Échantillon encore faible : il faut au moins 20 vues, 5 préparations mesurées et
                5 avis. Une composante sans assez de données compte pour 50.
              </Text>
            ) : null}
            <View className="mt-3 gap-3">
              {COMPONENTS.map((c) => (
                <Bar key={c.key} label={c.label} weight={c.weight} value={p.breakdown[c.key]} />
              ))}
            </View>
          </ManageCard>

          <ManageCard title="PARCOURS DES CLIENTS">
            <View className="flex-row flex-wrap gap-2">
              <Stat label="Restaurant vu" value={showCount(p.impressions)} />
              <Stat label="Menu ouvert" value={showCount(p.menuViews)} />
              <Stat label="Ajouts au panier" value={showCount(p.addToCarts)} />
              <Stat label="Devis" value={showCount(p.quotes)} />
              <Stat label="Commandes" value={showCount(p.orders)} />
            </View>
          </ManageCard>

          <ManageCard title="QUALITÉ DE SERVICE">
            <View className="flex-row flex-wrap gap-2">
              <Stat
                label="Préparation à l’heure"
                value={showPercent(prepOnTime)}
                hint={hasPrep ? `${showCount(p.prepMeasuredOrders)} commandes mesurées` : "Pas encore mesurée"}
              />
              <Stat
                label="Temps de préparation moyen"
                value={hasPrep && p.averagePrepSec !== null ? formatDurationSec(p.averagePrepSec) : DASH}
              />
              <Stat
                label="Livraison à l’heure"
                value={showPercent(deliveryOnTime)}
                hint={
                  p.deliveredOrders !== null && p.deliveredOrders > 0
                    ? `${showCount(p.deliveredOrders)} commandes livrées`
                    : "Aucune livraison"
                }
              />
              <Stat
                label="Note moyenne"
                value={hasRatings && p.ratingAverage !== null ? `${p.ratingAverage.toFixed(1)} / 5` : DASH}
                hint={hasRatings ? `${showCount(p.ratingCount)} avis` : "Aucun avis"}
              />
              <Stat
                label="Plats complets"
                value={showPercent(menuComplete)}
                hint={
                  p.menuItems !== null
                    ? `${showCount(p.completeMenuItems)} sur ${showCount(p.menuItems)} (description et photo)`
                    : undefined
                }
              />
              <Stat
                label="Promotion en cours"
                value={p.activePromotion === null ? DASH : p.activePromotion ? "Oui" : "Non"}
              />
            </View>
          </ManageCard>

          <ManageCard title="CONSEILS">
            {p.recommendations.length === 0 ? (
              <EmptyNote>Aucun conseil pour cette période.</EmptyNote>
            ) : (
              <View className="gap-3">
                {p.recommendations.map((r) => (
                  <View key={r.code} className="gap-1.5 rounded-2xl border border-cream-border p-3">
                    {PRIORITY_LABEL[r.priority] ? (
                      <Pill
                        label={PRIORITY_LABEL[r.priority]}
                        tone={r.priority === "high" ? "warn" : r.priority === "medium" ? "brand" : "muted"}
                      />
                    ) : null}
                    <Text className="text-[15px] font-medium text-ink-soft">{r.message}</Text>
                  </View>
                ))}
              </View>
            )}
          </ManageCard>
        </>
      ) : null}
    </PanelGate>
  );
}
