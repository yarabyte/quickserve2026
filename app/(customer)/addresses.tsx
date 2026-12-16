import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MapPin, Pencil } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useProfile } from "@/context/ProfileContext";
import { PLACE_SEARCH_MIN_CHARS, usePlaceSearch } from "@/lib/api/usePlaceSearch";
import { nearestLandmark, type Landmark } from "@/lib/api/zones";
import { formatDistance } from "@/lib/nav/format";
import { cardShadow } from "@/lib/shadows";

export default function Addresses() {
  const {
    addresses,
    selectedAddressId,
    setSelectedAddressId,
    profile,
    selectPlace,
    addressCoords,
  } = useProfile();
  const { query, setQuery, hits, loading, failed, reset } = usePlaceSearch();
  const [landmark, setLandmark] = useState<Landmark | null>(null);

  // Repère connu le plus proche de l'adresse choisie : une aide de plus pour le livreur.
  const coordsLat = addressCoords?.lat;
  const coordsLng = addressCoords?.lng;
  useEffect(() => {
    if (coordsLat == null || coordsLng == null) {
      setLandmark(null);
      return;
    }
    const controller = new AbortController();
    nearestLandmark(coordsLat, coordsLng, controller.signal)
      .then((found) => {
        if (!controller.signal.aborted) setLandmark(found);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLandmark(null);
      });
    return () => controller.abort();
  }, [coordsLat, coordsLng]);
  const searching = query.trim().length >= PLACE_SEARCH_MIN_CHARS;

  const hasAddress = addresses.some((a) => a.line.trim());

  return (
    <View className="flex-1 bg-cream-bg">
      <ScreenHeader title="Mes adresses" />

      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32, gap: 12 }}
          showsVerticalScrollIndicator={false}
        >
          <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Rechercher une adresse ou un lieu"
            placeholder="Rechercher un lieu (2 lettres min.)"
            placeholderTextColor="#A79C8D"
            className="h-12 rounded-2xl border border-cream-border bg-white px-4 text-[16px] font-medium text-ink"
          />
          {searching ? (
            <Text className="text-[13px] font-medium text-ink-faint">
              © OpenStreetMap contributors (ODbL)
            </Text>
          ) : null}
          {searching && loading ? (
            <Text
              accessibilityLiveRegion="polite"
              className="text-[15px] font-medium text-ink-muted"
            >
              Recherche en cours…
            </Text>
          ) : null}
          {searching && !loading && failed ? (
            <Text
              accessibilityLiveRegion="polite"
              className="text-[15px] font-semibold text-red-600"
            >
              La recherche n’a pas abouti. Vérifiez votre connexion et réessayez.
            </Text>
          ) : null}
          {searching && !loading && !failed && hits.length === 0 ? (
            <Text className="text-[15px] font-medium text-ink-muted">
              Aucun lieu trouvé. Essayez avec un quartier ou un repère connu.
            </Text>
          ) : null}
          {hits.map((hit) => (
            <Pressable
              key={hit.label}
              onPress={() => {
                void selectPlace(hit);
                reset();
              }}
              className="rounded-2xl border border-cream-border bg-white px-4 py-3"
            >
              <Text className="text-[16px] font-semibold text-ink">{hit.label}</Text>
              {hit.lat == null || hit.lng == null ? (
                <Text className="mt-0.5 text-[13px] font-medium text-ink-faint">
                  Position non fournie : vous devrez préciser où vous livrer.
                </Text>
              ) : null}
            </Pressable>
          ))}
          {!hasAddress ? (
            <View
              style={cardShadow}
              className="items-center rounded-[22px] border border-cream-border bg-white px-5 py-8"
            >
              <View className="mb-3 h-12 w-12 items-center justify-center rounded-[14px] bg-brand-tint">
                <MapPin size={22} color="#EE5A24" />
              </View>
              <Text className="text-center text-[17px] font-extrabold text-ink">
                Aucune adresse renseignée
              </Text>
              <Text className="mt-1.5 text-center text-[15px] font-medium text-ink-muted">
                Ajoutez votre adresse de livraison dans votre profil.
              </Text>
              <View className="mt-5 w-full">
                <Button
                  label="Modifier le profil"
                  onPress={() => router.push("/(customer)/edit-profile")}
                />
              </View>
            </View>
          ) : (
            addresses.map((addr) => {
              const selected = addr.id === selectedAddressId;
              const line = addr.line.trim() || profile.address || "Adresse à renseigner";
              const detail = addr.detail.trim() || profile.addressDetail;
              return (
                <Pressable
                  key={addr.id}
                  onPress={() => {
                    setSelectedAddressId(addr.id);
                    router.back();
                  }}
                  style={cardShadow}
                  className={`flex-row items-center gap-3.5 rounded-[22px] border bg-white p-4 active:opacity-90 ${
                    selected
                      ? "border-[1.5px] border-brand"
                      : "border-cream-border"
                  }`}
                >
                  <View
                    className={`h-11 w-11 items-center justify-center rounded-[13px] ${
                      selected ? "bg-brand-tint" : "bg-cream-bg"
                    }`}
                  >
                    <MapPin
                      size={20}
                      color={selected ? "#EE5A24" : "#8C8279"}
                    />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="text-[16px] font-extrabold text-ink">
                      {addr.label}
                    </Text>
                    <Text className="mt-0.5 text-[15px] font-medium text-ink-muted">
                      {line}
                      {detail ? ` · ${detail}` : ""}
                    </Text>
                    {selected && landmark ? (
                      <Text className="mt-1 text-[14px] font-semibold text-ink-soft">
                        Repère proche : {landmark.name}
                        {landmark.distance_m != null
                          ? `, à ${formatDistance(landmark.distance_m)}`
                          : ""}
                      </Text>
                    ) : null}
                  </View>
                  {selected ? (
                    <View className="h-[22px] w-[22px] rounded-full border-[6px] border-brand bg-white" />
                  ) : (
                    <View className="h-[22px] w-[22px] rounded-full border-[1.5px] border-cream-borderStrong" />
                  )}
                </Pressable>
              );
            })
          )}

          {hasAddress ? (
            <Pressable
              onPress={() => router.push("/(customer)/edit-profile")}
              className="mt-1 flex-row items-center justify-center gap-2 rounded-[18px] border border-cream-border bg-white py-3.5 active:opacity-80"
            >
              <Pencil size={16} color="#EE5A24" />
              <Text className="text-[16px] font-bold text-brand">
                Modifier l’adresse
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
