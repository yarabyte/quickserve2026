/**
 * Design tokens, the one place where visual values are named.
 *
 * Tailwind classes (`bg-brand`, `text-body`, `rounded-card`, `px-screen`) read
 * the same values from tailwind.config.js. A test keeps the two in sync:
 * change a value in both files or `npm test` fails.
 *
 * Use the classes in JSX. Use these constants where a class cannot go: icon
 * `color` props, gradients, `style` objects, map layers.
 */

export const colors = {
  // Customer app: warm cream and orange.
  creamBg: "#F2EBE1",
  creamCard: "#FBF6EF",
  creamBorder: "#EFE7DC",
  creamBorderStrong: "#D8CFC2",
  ink: "#211C18",
  inkSoft: "#4A423B",
  inkMuted: "#8C8279",
  inkFaint: "#A79C8D",
  inkHint: "#B0A594",
  brand: "#EE5A24",
  brandDark: "#C9410F",
  brandTint: "#FCE9E1",
  // Courier app: neutral dark.
  nightBg: "#0B0C0E",
  nightCard: "#16181B",
  nightCardAlt: "#111214",
  nightBorder: "#26292E",
  nightBorderAlt: "#1E2024",
  nightWell: "#202328",
  nightWellBrand: "#2C1A12",
  cloud: "#F4F4F5",
  cloudMuted: "#A3A3AD",
  cloudFaint: "#8A8A94",
  // Shared.
  amber: "#F79256",
  success: "#17B877",
  white: "#FFFFFF",
} as const;

export type ColorToken = keyof typeof colors;

/** Gradient stops: GO button states and the cash gauge. */
export const gradients = {
  goOffline: [colors.amber, colors.brand, colors.brandDark],
  goOnline: ["#2BD48C", colors.success, "#0B7A4D"],
  gaugeOk: [colors.brand, colors.amber],
  gaugeBlocked: ["#EF4444", "#B91C1C"],
} as const;

/**
 * Type scale in px. Names say the role, not the size, so a size can change
 * without touching screens. No line height here on purpose: the app has always
 * let React Native pick it, and adding one would shift every layout.
 */
export const fontSizes = {
  micro: 12,
  caption: 13,
  small: 14,
  body: 15,
  bodyLg: 16,
  lead: 17,
  title: 18,
  titleLg: 20,
  heading: 22,
  headingLg: 24,
  display: 28,
  displayLg: 34,
  hero: 40,
} as const;

export type FontSizeToken = keyof typeof fontSizes;

/** Corner radii in px. */
export const radii = {
  chip: 12,
  control: 16,
  tile: 18,
  row: 20,
  card: 22,
  sheet: 28,
} as const;

/** Spacing beyond Tailwind's 4 px grid. `screen` is the side margin of every page. */
export const spacing = {
  screen: 22,
} as const;

/**
 * Largest factor the system font size setting may enlarge text by. Above this
 * the fixed-height controls (buttons, tab bar, chips) start to clip.
 */
export const MAX_FONT_SCALE = 1.3;

/** Smallest comfortable touch target, in points. */
export const MIN_TOUCH_TARGET = 44;
