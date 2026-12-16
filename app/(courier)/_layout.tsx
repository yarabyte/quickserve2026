import { Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { RequireRole } from "@/components/AuthSessionGate";
import { useCourierSession } from "@/context/CourierSessionContext";
import { useMissionLock } from "@/lib/courier/missionLock";
import { colors } from "@/lib/design/tokens";

/** Keeps the courier on the mission screen while a mission is active. */
function MissionLock() {
  const { mission } = useCourierSession();
  useMissionLock(mission);
  return null;
}

function CourierStack() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.nightBg },
      }}
    >
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="auth/login" />
      <Stack.Screen name="auth/signup" />
      <Stack.Screen name="auth/verify-otp" />
      <Stack.Screen name="auth/forgot-password" />
      <Stack.Screen name="auth/reset-confirm" />
      <Stack.Screen name="home" />
      <Stack.Screen name="kyc" options={{ animation: "slide_from_right" }} />
      <Stack.Screen name="trips" options={{ animation: "fade" }} />
      <Stack.Screen name="earnings" options={{ animation: "fade" }} />
      <Stack.Screen name="profile" options={{ animation: "fade" }} />
      <Stack.Screen name="settings" options={{ animation: "slide_from_right" }} />
      <Stack.Screen
        name="offer"
        options={{ presentation: "transparentModal", animation: "fade" }}
      />
      <Stack.Screen name="chat" options={{ animation: "slide_from_right" }} />
      <Stack.Screen
        name="pickup"
        options={{ animation: "slide_from_right", gestureEnabled: false }}
      />
      <Stack.Screen
        name="dropoff"
        options={{ animation: "slide_from_right", gestureEnabled: false }}
      />
    </Stack>
  );
}

export default function CourierLayout() {
  const segments = useSegments();
  const publicCourier =
    segments.includes("onboarding") || segments.includes("auth");

  return (
    <>
      <StatusBar style="light" />
      {publicCourier ? (
        <CourierStack />
      ) : (
        <RequireRole role="courier">
          <MissionLock />
          <CourierStack />
        </RequireRole>
      )}
    </>
  );
}
