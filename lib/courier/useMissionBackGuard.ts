import { useEffect, useRef } from "react";
import { Alert, BackHandler } from "react-native";

const HINT_INTERVAL_MS = 4000;

/**
 * Android hardware back does nothing during an active mission: the courier
 * leaves the mission screen only when the server closes the mission. The first
 * press explains why; presses right after it stay silent.
 * iOS swipe-back is disabled with `gestureEnabled: false` in the courier
 * layout, and `useMissionLock` brings the courier back if anything else
 * navigates away.
 */
export function useMissionBackGuard(enabled: boolean) {
  const lastHintAt = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      const now = Date.now();
      if (now - lastHintAt.current > HINT_INTERVAL_MS) {
        lastHintAt.current = now;
        Alert.alert(
          "Course en cours",
          "Terminez la course pour quitter cet écran. En cas de problème, utilisez le bouton SOS."
        );
      }
      return true;
    });
    return () => sub.remove();
  }, [enabled]);
}
