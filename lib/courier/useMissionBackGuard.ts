import { router } from "expo-router";
import { useCallback, useEffect } from "react";
import { Alert, BackHandler } from "react-native";

/**
 * Blocks Android hardware back during an active mission.
 * iOS interactive pop is disabled via Stack.Screen gestureEnabled: false.
 * Overlay back should call `confirmLeaveMission`.
 */
export function useMissionBackGuard(enabled: boolean) {
  const confirmLeaveMission = useCallback(() => {
    Alert.alert(
      "Quitter la navigation ?",
      "La course reste active. Tu pourras la reprendre depuis l’accueil.",
      [
        { text: "Rester", style: "cancel" },
        {
          text: "Quitter",
          style: "destructive",
          onPress: () => router.replace("/(courier)/home"),
        },
      ]
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      confirmLeaveMission();
      return true;
    });
    return () => sub.remove();
  }, [confirmLeaveMission, enabled]);

  return { confirmLeaveMission };
}
