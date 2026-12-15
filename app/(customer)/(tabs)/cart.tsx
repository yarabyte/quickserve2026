import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bag, Bike, Gift, Plus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { useCart } from "@/context/CartContext";
import { useProfile } from "@/context/ProfileContext";
import { formatPrice } from "@/lib/format";
import { getRestaurantMeta } from "@/lib/restaurantMetaCache";
import { cardShadow, softShadow } from "@/lib/shadows";

export default function Cart() {
  const cart = useCart();
  const { appliedPromo, clearPromo } = useProfile();
  const restaurantMeta = cart.restaurantId
    ? getRestaurantMeta(cart.restaurantId)
    : undefined;
  const restaurantImage = restaurantMeta?.image ?? cart.items[0]?.image;

  if (cart.items.length === 0) {
    return (
      <SafeAreaView className="flex-1 bg-cream-bg" edges={["top"]}>
        <View className="px-[22px] pb-3.5 pt-1.5">
          <Text className="text-[22px] font-extrabold tracking-tight text-ink">
            Votre panier
          </Text>
        </View>
        <EmptyState
          icon={<Bag size={28} color="#EE5A24" strokeWidth={1.7} />}
          title="Votre panier est vide"
          subtitle="Parcourez les restaurants près de chez vous et ajoutez vos plats préférés."
          actionLabel="Découvrir les restaurants"
          onAction={() => router.push("/(customer)/(tabs)/home")}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-cream-bg" edges={["top"]}>
      <View className="bg-cream-card px-[22px] pb-4 pt-1.5">
        <View className="mb-1 flex-row items-end justify-between">
          <Text className="text-[22px] font-extrabold tracking-tight text-ink">
            Votre panier
          </Text>
          <Text className="pb-0.5 text-[15px] font-semibold text-ink-muted">
            {cart.itemCount} article{cart.itemCount > 1 ? "s" : ""}
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 12 }}
      >
        <Pressable
          onPress={() =>
            cart.restaurantId &&
            router.push(`/(customer)/restaurant/${cart.restaurantId}`)
          }
          className="mx-[22px] mt-4 flex-row items-center gap-3 rounded-[20px] border border-cream-border bg-white p-3.5 active:opacity-90"
          style={cardShadow}
        >
          <View className="h-12 w-12 overflow-hidden rounded-[14px] bg-cream-border">
            {restaurantImage ? (
              <Image
                source={{ uri: restaurantImage }}
                style={{ flex: 1 }}
                contentFit="cover"
              />
            ) : null}
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[17px] font-extrabold tracking-tight text-ink">
              {cart.restaurantName}
            </Text>
            {restaurantMeta?.deliveryFee != null ? (
              <View className="mt-1 flex-row items-center gap-2">
                <Bike
                  size={13}
                  color={restaurantMeta.deliveryFee === 0 ? "#17B877" : "#8C8279"}
                />
                <Text
                  className={`text-[14px] font-medium ${
                    restaurantMeta.deliveryFee === 0
                      ? "text-success"
                      : "text-ink-muted"
                  }`}
                >
                  {restaurantMeta.deliveryFee === 0
                    ? "Livraison offerte"
                    : `Livraison dès ${formatPrice(restaurantMeta.deliveryFee)}`}
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="text-[15px] font-bold text-brand">Menu</Text>
        </Pressable>

        <View className="mx-[22px] mt-3.5 overflow-hidden rounded-[22px] border border-cream-border bg-white" style={cardShadow}>
          {cart.items.map((item, index) => (
            <View key={item.cartItemId}>
              {index > 0 ? <View className="mx-3.5 h-px bg-cream-border" /> : null}
              <View className="flex-row items-center gap-3.5 p-3.5">
                <View className="h-[72px] w-[72px] overflow-hidden rounded-[16px] bg-cream-border">
                  {item.image ? (
                    <Image
                      source={{ uri: item.image }}
                      style={{ flex: 1 }}
                      contentFit="cover"
                    />
                  ) : null}
                </View>
                <View className="min-w-0 flex-1">
                  <Text
                    numberOfLines={2}
                    className="text-[16px] font-bold tracking-tight text-ink"
                  >
                    {item.name}
                  </Text>
                  {item.note ? (
                    <Text className="mt-0.5 text-[15px] font-medium text-ink-muted">
                      {item.note}
                    </Text>
                  ) : null}
                  <Text className="mt-1.5 text-[16px] font-extrabold text-ink">
                    {formatPrice(item.price * item.quantity)}
                  </Text>
                  {item.quantity > 1 ? (
                    <Text className="mt-0.5 text-[14px] font-medium text-ink-faint">
                      {formatPrice(item.price)} / unité
                    </Text>
                  ) : null}
                </View>
                <QuantityStepper
                  size="sm"
                  value={item.quantity}
                  onIncrement={() => cart.incrementItem(item.cartItemId)}
                  onDecrement={() => cart.decrementItem(item.cartItemId)}
                />
              </View>
            </View>
          ))}

          <Pressable
            onPress={() =>
              cart.restaurantId &&
              router.push(`/(customer)/restaurant/${cart.restaurantId}`)
            }
            className="mx-3.5 mb-3.5 mt-1 flex-row items-center justify-center gap-2 rounded-2xl bg-brand-tint py-3 active:opacity-80"
          >
            <Plus size={17} color="#C9410F" strokeWidth={2.4} />
            <Text className="text-[16px] font-bold text-brand-dark">
              Ajouter d&apos;autres articles
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push("/(customer)/promo-code")}
          className="mx-[22px] mt-3.5 flex-row items-center gap-3 rounded-[20px] border border-cream-border bg-white p-4 active:opacity-90"
          style={softShadow}
        >
          <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-brand-tint">
            <Gift size={20} color="#EE5A24" />
          </View>
          <View className="flex-1">
            <Text className="text-[16px] font-bold text-ink">Code promo</Text>
            <Text className="text-[14px] font-medium text-ink-muted">
              {appliedPromo
                ? `${appliedPromo.code} · ${appliedPromo.label}`
                : "Ajouter un code de réduction"}
            </Text>
          </View>
          <Text className="text-[15px] font-bold text-brand">
            {appliedPromo ? "Modifier" : "Ajouter"}
          </Text>
        </Pressable>

        <View
          className="mx-[22px] mt-3.5 rounded-[22px] border border-cream-border bg-white px-4 py-4"
          style={softShadow}
        >
          <SectionLabel>RÉCAPITULATIF</SectionLabel>
          <View className="mb-2.5 flex-row justify-between">
            <Text className="text-[16px] font-medium text-ink-muted">Sous-total</Text>
            <Text className="text-[16px] font-semibold text-ink">
              {formatPrice(cart.subtotal)}
            </Text>
          </View>
          <Text className="mb-2.5 text-[14px] font-medium text-ink-muted">
            Livraison et frais de service sont calculés au paiement.
          </Text>
          {appliedPromo ? (
            <View className="mb-2.5 flex-row items-center justify-between">
              <Pressable onPress={clearPromo}>
                <Text className="text-[16px] font-medium text-success">
                  Promo {appliedPromo.code}
                </Text>
              </Pressable>
              <Text className="text-[15px] font-semibold text-success">
                au paiement
              </Text>
            </View>
          ) : null}
          <View className="mb-1 h-px bg-cream-border" />
          <View className="mt-3.5 flex-row items-center justify-between">
            <Text className="text-[19px] font-extrabold text-ink">
              Total hors livraison
            </Text>
            <Text className="text-[20px] font-extrabold tracking-tight text-ink">
              {formatPrice(cart.subtotal)}
            </Text>
          </View>
        </View>
      </ScrollView>

      <View className="border-t border-cream-border bg-cream-card px-[22px] pb-3 pt-3.5">
        <Button
          label="Aller au paiement"
          onPress={() => router.push("/(customer)/checkout")}
        />
      </View>
    </SafeAreaView>
  );
}
