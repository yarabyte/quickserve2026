import "@/global.css";
import "@/lib/courier/backgroundLocation";
import { useFonts } from "expo-font";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Slot } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthSessionGate } from "@/components/AuthSessionGate";
import { AuthProvider } from "@/context/AuthContext";
import { BootstrapProvider } from "@/context/BootstrapContext";
import { CartProvider } from "@/context/CartContext";
import { CourierPrefsProvider } from "@/context/CourierPrefsContext";
import { CourierSessionProvider } from "@/context/CourierSessionContext";
import { OrderTrackingProvider } from "@/context/OrderTrackingContext";
import { ProfileProvider } from "@/context/ProfileContext";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AuthProvider>
          <BootstrapProvider>
            <CartProvider>
              <ProfileProvider>
                <OrderTrackingProvider>
                  <CourierPrefsProvider>
                    <CourierSessionProvider>
                      <AuthSessionGate>
                        <Slot />
                      </AuthSessionGate>
                    </CourierSessionProvider>
                  </CourierPrefsProvider>
                </OrderTrackingProvider>
              </ProfileProvider>
            </CartProvider>
          </BootstrapProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
