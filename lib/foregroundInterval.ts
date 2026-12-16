import { AppState, type AppStateStatus } from "react-native";

type AppStateSource = {
  currentState: AppStateStatus;
  addEventListener: (
    type: "change",
    listener: (state: AppStateStatus) => void
  ) => { remove: () => void };
};

/**
 * Runs `run` every `ms` while the app is on screen, and once right away when
 * it comes back. Off screen nothing is sent: the timer keeps its beat but
 * skips, so a phone in a pocket does not keep asking the server. Returns the
 * function that stops it.
 */
export function foregroundInterval(
  run: () => void,
  ms: number,
  appState: AppStateSource = AppState
): () => void {
  const timer = setInterval(() => {
    if (appState.currentState === "active") run();
  }, ms);
  const subscription = appState.addEventListener("change", (state) => {
    if (state === "active") run();
  });
  return () => {
    clearInterval(timer);
    subscription.remove();
  };
}
