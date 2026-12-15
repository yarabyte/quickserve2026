import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MapPin, Pencil } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { useProfile } from "@/context/ProfileContext";
import { searchPlaces, type PlaceHit } from "@/lib/api/places";
import { cardShadow } from "@/lib/shadows";

export default function Addresses() {
  const { addresses, selectedAddressId, setSelectedAddressId, profile, selectPlace } =
    useProfile();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);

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
            onChangeText={(value) => {
              setQuery(value);
              if (value.trim().length < 2) {
                setHits([]);
                return;
              }
              void searchPlaces(value.trim())
                .then(setHits)
                .catch(() => setHits([]));
            }}
            placeholder="Rechercher un lieu (2 lettres min.)"
            placeholderTextColor="#A79C8D"
            className="h-12 rounded-2xl border border-cream-border bg-white px-4 text-[16px] font-medium text-ink"
          />
          {query.trim().length >= 2 ? (
            <Text className="text-[13px] font-medium text-ink-faint">
              © OpenStreetMap contributors (ODbL)
            </Text>
          ) : null}
          {hits.map((hit) => (
            <Pressable
              key={hit.label}
              onPress={() => {
                void selectPlace(hit);
                setQuery("");
                setHits([]);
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
