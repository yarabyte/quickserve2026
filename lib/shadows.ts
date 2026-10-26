import { Platform, type ViewStyle } from "react-native";

/** Soft elevation for small chips / icon buttons */
export const softShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#211C18",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  android: { elevation: 1 },
  default: {},
})!;

/** Raised white cards (lists, profile groups) */
export const cardShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#211C18",
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  android: { elevation: 2 },
  default: {},
})!;

/** Media / hero cards (home restaurants) */
export const mediaShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#211C18",
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  android: { elevation: 3 },
  default: {},
})!;

/** Floating badge / overlay back */
export const badgeShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#211C18",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  android: { elevation: 3 },
  default: {},
})!;

/** Bottom sheets that lift over map */
export const sheetShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#1F1B18",
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -6 },
  },
  android: { elevation: 8 },
  default: {},
})!;

/** Courier dark cards */
export const nightCardShadow: ViewStyle = Platform.select({
  ios: {
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  android: { elevation: 3 },
  default: {},
})!;
