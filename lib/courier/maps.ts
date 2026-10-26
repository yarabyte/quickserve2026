import { Linking, Platform } from "react-native";

export function openExternalNavigation(
  lat: number,
  lng: number,
  label?: string
) {
  const q = encodeURIComponent(label || `${lat},${lng}`);
  const url =
    Platform.OS === "ios"
      ? `http://maps.apple.com/?daddr=${lat},${lng}&q=${q}`
      : Platform.OS === "android"
        ? `geo:${lat},${lng}?q=${lat},${lng}(${q})`
        : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return Linking.openURL(url);
}
