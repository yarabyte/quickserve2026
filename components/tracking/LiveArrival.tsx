import { useEffect } from "react";
import { Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import type { EtaDetail } from "@/context/OrderTrackingContext";
import type { CourierPosition } from "@/lib/api/orders";
import { arrivalClock, formatCountdown } from "@/lib/map/liveTrack";
import { useLiveTracking } from "@/lib/map/useLiveTracking";
import { formatDistance } from "@/lib/nav/format";

function LiveDot() {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduced) return;
    opacity.value = withRepeat(
      withSequence(withTiming(0.3, { duration: 800 }), withTiming(1, { duration: 800 })),
      -1,
      false
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reduced]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      style={[
        { width: 8, height: 8, borderRadius: 4, backgroundColor: "#17B877", marginRight: 6 },
        style,
      ]}
    />
  );
}

function Chip({ text }: { text: string }) {
  return (
    <View
      accessible
      accessibilityLabel={text}
      className="mr-2 rounded-full border border-cream-border bg-cream-card px-3 py-1.5"
    >
      <Text className="text-[14px] font-bold text-ink">{text}</Text>
    </View>
  );
}

/**
 * En-tête du suivi : arrivée estimée qui décroît, heure d'arrivée, kilomètres
 * restants et vitesse du livreur. Le tic d'une seconde vit ici, pas dans
 * l'écran, pour ne pas redessiner la carte à chaque seconde.
 */
export function LiveArrival({
  live,
  hidden,
  fallbackLabel,
  statusLabel,
  detail,
  courier,
}: {
  /** La commande est en livraison : la position du livreur est suivie. */
  live: boolean;
  /** Livrée, échouée ou livreur arrivé : plus d'estimation à afficher. */
  hidden: boolean;
  /** Fourchette du serveur ou estimation locale, quand il n'y a pas de décompte. */
  fallbackLabel: string;
  statusLabel: string;
  detail: EtaDetail | null;
  courier: CourierPosition | null;
}) {
  const stats = useLiveTracking({
    enabled: live && !hidden,
    route: detail?.route ?? null,
    base: detail?.base ?? null,
    courier: courier ? { lat: courier.lat, lng: courier.lng, ts: courier.ts } : null,
  });

  const counting = live && !hidden && stats.remainingSec != null;
  const headline = hidden ? "—" : counting ? formatCountdown(stats.remainingSec!) : fallbackLabel;
  const sub = counting && stats.remainingSec! >= 20 ? `Vers ${arrivalClock(Date.now(), stats.remainingSec!)}` : null;

  const chips: string[] = [];
  if (live && !hidden) {
    if (stats.remainingMeters != null) chips.push(`À ${formatDistance(stats.remainingMeters)}`);
    if (stats.kmh != null) chips.push(stats.kmh === 0 ? "À l’arrêt" : `${stats.kmh} km/h`);
  }

  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between">
        <View
          accessible
          accessibilityLabel={`Arrivée estimée : ${headline}${sub ? `, ${sub.toLowerCase()}` : ""}`}
          accessibilityLiveRegion="polite"
        >
          <View className="flex-row items-center">
            {counting ? <LiveDot /> : null}
            <Text className="text-[15px] font-semibold text-ink-muted">Arrivée estimée</Text>
          </View>
          <Text className="text-[26px] font-extrabold tracking-tight text-ink">{headline}</Text>
          {sub ? <Text className="text-[14px] font-semibold text-ink-muted">{sub}</Text> : null}
        </View>
        <View className="items-end">
          <Text className="text-[15px] font-semibold text-ink-muted">Statut</Text>
          <Text className="text-[16px] font-extrabold text-brand">{statusLabel}</Text>
        </View>
      </View>
      {chips.length > 0 ? (
        <View className="mt-3 flex-row flex-wrap">
          {chips.map((text) => (
            <Chip key={text} text={text} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
