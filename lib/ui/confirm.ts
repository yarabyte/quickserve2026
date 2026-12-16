import { Alert, Platform } from "react-native";

/**
 * Two-button confirmation that resolves to true when the user confirms.
 * React Native Web has no Alert with buttons, so the browser dialog is used there.
 */
export function confirmAction(opts: {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
}): Promise<boolean> {
  const { title, message, confirmLabel, cancelLabel = "Annuler", destructive } = opts;
  if (Platform.OS === "web") {
    const g = globalThis as { confirm?: (text: string) => boolean };
    return Promise.resolve(g.confirm ? g.confirm(message ? `${title}\n\n${message}` : title) : true);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: cancelLabel, style: "cancel", onPress: () => resolve(false) },
        {
          text: confirmLabel,
          style: destructive ? "destructive" : "default",
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}
