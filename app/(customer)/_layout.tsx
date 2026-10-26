import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { OrderDynamicIsland } from "@/components/OrderDynamicIsland";

export default function CustomerLayout() {
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F2EBE1" } }}>
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="auth/login" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="auth/signup" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="auth/forgot-password" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="auth/verify-otp" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="auth/reset-confirm" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="restaurant/[id]" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="dish/[id]" options={{ presentation: "modal" }} />
        <Stack.Screen name="checkout" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="order-confirmed" options={{ animation: "fade" }} />
        <Stack.Screen name="order/[id]" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="tracking" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="edit-profile" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="addresses" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="payment-methods" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="promos" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="help" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="settings" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="orders" options={{ animation: "slide_from_right" }} />
        <Stack.Screen name="change-password" options={{ animation: "slide_from_right" }} />
        <Stack.Screen
          name="promo-code"
          options={{ presentation: "modal", animation: "slide_from_bottom" }}
        />
      </Stack>
      <OrderDynamicIsland />
    </View>
  );
}
