import { logDev } from "@/lib/logDev";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import {
  getCourierRestaurantPerformance,
  getRestaurantProfile,
  linkRestaurantCourier,
  listRestaurantCouriers,
  patchCashPolicy,
  patchDeliveryPolicy,
  unlinkRestaurantCourier,
  type FleetPolicy,
  type RestaurantCourier,
} from "@/lib/api/restaurantPartner";

const FLEETS: { id: FleetPolicy; label: string }[] = [
  { id: "quickserve_first", label: "Quick Serve d’abord" },
  { id: "restaurant_fleet_first", label: "Mes livreurs d’abord" },
  { id: "fastest", label: "Le plus rapide" },
];

export function RestaurantDeliverySettings({
  restaurantId,
}: {
  restaurantId: string;
}) {
  const [fleet, setFleet] = useState<FleetPolicy>("quickserve_first");
  const [acceptsCash, setAcceptsCash] = useState(true);
  const [couriers, setCouriers] = useState<RestaurantCourier[]>([]);
  const [courierId, setCourierId] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const [profile, linked] = await Promise.all([
      getRestaurantProfile(restaurantId),
      listRestaurantCouriers(restaurantId).catch(() => []),
    ]);
    if (
      profile.fleet_policy === "quickserve_first" ||
      profile.fleet_policy === "restaurant_fleet_first" ||
      profile.fleet_policy === "fastest"
    ) {
      setFleet(profile.fleet_policy);
    }
    if (typeof profile.accepts_cash === "boolean") {
      setAcceptsCash(profile.accepts_cash);
    }
    setCouriers(linked.filter((row) => row.linked_status !== "removed"));
  };

  useEffect(() => {
    void reload().catch((err) => logDev("restaurant-delivery-settings", err));
  }, [restaurantId]);

  const saveFleet = async (next: FleetPolicy) => {
    setFleet(next);
    setBusy(true);
    setNotice("");
    try {
      await patchDeliveryPolicy(restaurantId, next);
      setNotice("Politique de flotte enregistrée. Elle vaut pour les prochaines commandes.");
    } catch (err) {
      setNotice(getErrorMessage(err));
      void reload().catch((err) => logDev("restaurant-delivery-settings", err));
    } finally {
      setBusy(false);
    }
  };

  const saveCash = async (next: boolean) => {
    setAcceptsCash(next);
    setBusy(true);
    setNotice("");
    try {
      await patchCashPolicy(restaurantId, next);
      setNotice(
        next
          ? "Les espèces sont acceptées pour les prochaines commandes."
          : "Les espèces sont refusées pour les prochaines commandes. Celles déjà passées ne changent pas."
      );
    } catch (err) {
      setNotice(getErrorMessage(err));
      void reload().catch((err) => logDev("restaurant-delivery-settings", err));
    } finally {
      setBusy(false);
    }
  };

  const link = async () => {
    const id = courierId.trim();
    if (!id) return;
    setBusy(true);
    setNotice("");
    try {
      await linkRestaurantCourier(restaurantId, id);
      setCourierId("");
      await reload();
      setNotice("Livreur rattaché à votre flotte.");
    } catch (err) {
      setNotice(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const unlink = async (id: string) => {
    setBusy(true);
    setNotice("");
    try {
      await unlinkRestaurantCourier(restaurantId, id);
      await reload();
    } catch (err) {
      setNotice(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const showPerformance = async (id: string) => {
    setNotice("");
    try {
      const perf = await getCourierRestaurantPerformance(restaurantId, id);
      const name = perf.reputation?.displayName || id;
      const level =
        perf.reputation?.qualityLevel === "not_rated"
          ? "pas encore noté"
          : perf.reputation?.qualityLevel || "réputation indisponible";
      setNotice(
        `${name} · ${perf.successfulDeliveries ?? 0} livraisons pour vous · ${
          perf.totalDistanceKm ?? 0
        } km · ${level}`
      );
    } catch (err) {
      setNotice(getErrorMessage(err));
    }
  };

  return (
    <View className="rounded-[22px] border border-cream-border bg-white p-5">
      <Text className="text-[18px] font-extrabold text-ink">Livraison</Text>
      <Text className="mt-1 text-[15px] font-medium leading-5 text-ink-soft">
        Qui cherche le livreur, et si les prochaines commandes peuvent se payer
        en espèces.
      </Text>
      <View className="mt-3 flex-row flex-wrap gap-2">
        {FLEETS.map((item) => (
          <Pressable
            key={item.id}
            disabled={busy}
            onPress={() => void saveFleet(item.id)}
            className={`rounded-full border px-3 py-1.5 ${
              fleet === item.id
                ? "border-ink bg-ink"
                : "border-cream-border bg-cream-bg"
            }`}
          >
            <Text
              className={`text-[14px] font-bold ${
                fleet === item.id ? "text-white" : "text-ink"
              }`}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        disabled={busy}
        onPress={() => void saveCash(!acceptsCash)}
        className="mt-3 self-start rounded-full border border-cream-border bg-cream-bg px-3 py-1.5"
      >
        <Text className="text-[14px] font-bold text-ink">
          Espèces {acceptsCash ? "acceptées" : "refusées"}
        </Text>
      </Pressable>
      <Text className="mt-4 text-[14px] font-bold uppercase tracking-wide text-ink-muted">
        Mes livreurs
      </Text>
      <View className="mt-2 flex-row items-center gap-2">
        <TextInput
          value={courierId}
          onChangeText={setCourierId}
          autoCapitalize="characters"
          placeholder="USR-…"
          placeholderTextColor="#A79C8D"
          className="h-11 flex-1 rounded-xl border border-cream-border bg-cream-bg px-3 text-[16px] font-bold text-ink"
        />
        <Button label="Lier" onPress={() => void link()} disabled={busy} size="md" />
      </View>
      {couriers.map((courier) => (
        <View
          key={courier.id}
          className="mt-2 flex-row items-center justify-between gap-2"
        >
          <Pressable
            onPress={() => void showPerformance(courier.id)}
            className="min-w-0 flex-1"
          >
            <Text className="text-[16px] font-bold text-ink">
              {courier.display_name || courier.id}
            </Text>
            <Text className="text-[14px] font-medium text-ink-muted">
              {courier.vehicle || "véhicule"} · {courier.status || "—"}
            </Text>
          </Pressable>
          <Pressable onPress={() => void unlink(courier.id)} disabled={busy}>
            <Text className="text-[14px] font-bold text-brand">Retirer</Text>
          </Pressable>
        </View>
      ))}
      {notice ? (
        <Text className="mt-3 text-[14px] font-semibold leading-5 text-ink-soft">
          {notice}
        </Text>
      ) : null}
    </View>
  );
}
