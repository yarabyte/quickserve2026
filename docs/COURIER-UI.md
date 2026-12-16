# Courier app UI

Rules for every screen under `app/(courier)/`. The home screen is the reference implementation.

## Direction

- Neutral near-black background, orange (`brand`) for the main action, green (`success`) for "online" and positive states, `amber` for warnings.
- One main action per screen, big and easy to hit with a thumb. Secondary information sits below it, in cards.
- Copy uses **vous** everywhere (decided 2026-12-15). Short sentences, no jargon, no raw API values (`to_pickup`, `pending`): map them to words.

## Tokens

Values live in [lib/design/tokens.ts](../lib/design/tokens.ts) and [tailwind.config.js](../tailwind.config.js). A test keeps them in sync.

| Use | Class | Value |
|---|---|---|
| Page background | `bg-night-bg` | `#0B0C0E` |
| Card | `bg-night-card` + `border border-night-border` | `#16181B` / `#26292E` |
| Inset (icon well, input) | `bg-night-well` | `#202328` |
| Main text | `text-cloud` | `#F4F4F5` |
| Secondary text | `text-cloud-muted` | `#A3A3AD` |
| Hint, inactive icon | `text-cloud-faint` | `#8A8A94` |
| Side margin | `px-screen` | 22 px |

Type scale (no line height baked in): `text-micro` 12, `text-caption` 13, `text-small` 14, `text-body` 15, `text-bodyLg` 16, `text-lead` 17, `text-title` 18, `text-titleLg` 20, `text-heading` 22, `text-headingLg` 24, `text-display` 28, `text-displayLg` 34, `text-hero` 40.

Radii: `rounded-chip` 12, `rounded-control` 16, `rounded-tile` 18, `rounded-row` 20, `rounded-card` 22, `rounded-sheet` 28.

In JSX props that cannot take a class (icon `color`, gradients, `placeholderTextColor`), import `colors` from `@/lib/design/tokens`. Do not write hex literals in screens.

## Components

| Component | Use it for |
|---|---|
| [CourierScreen](../components/courier/CourierScreen.tsx) | The frame of every page: background, safe area, title, scroll body, tab bar, keyboard avoidance, pull to refresh. |
| [GoButton](../components/courier/GoButton.tsx) | The online/offline control on Home only. |
| [StatStrip](../components/courier/StatStrip.tsx) | Two or three key figures in one card. |
| [ListRow / ListGroup](../components/courier/ListRow.tsx) | Any list item: icon well, title, subtitle, value, chevron. `ListGroup` stacks plain rows in one card. |
| [SectionHeader](../components/courier/SectionHeader.tsx) | Section title with an optional link on the right. |
| [NoticeCard](../components/courier/NoticeCard.tsx) | Contextual message (warning, info, success) with at most one action. |
| [CashGauge / CashTile](../components/courier/CashGauge.tsx) | Cash carried against the ceiling. |
| [BackHeader](../components/courier/BackHeader.tsx) | Title with a back button, for pushed screens without a tab bar (settings, KYC). |
| [FilterChips](../components/courier/FilterChips.tsx) | Horizontal, scrollable filters with a selected state. |
| [TripCard / AvailableTripCard](../components/courier/TripCard.tsx) | A past trip (status as dot + word), and an order ready to claim. |
| [KycBadge](../components/courier/KycBadge.tsx) | Identity check status as icon + word + colour. Maps raw API statuses to words. |
| [SwitchRow](../components/courier/SwitchRow.tsx) | Settings row with a switch (`accessibilityRole="switch"`). |
| [MissionSheet](../components/courier/MissionSheet.tsx) | Bottom sheet over the map on pickup and dropoff, with the step indicator. |
| [AddressCard](../components/courier/AddressCard.tsx) | Destination name, address, distance and the external navigation button. |
| [MissionSosButton](../components/courier/MissionSosButton.tsx) | Round SOS button over the mission map. |
| [SwipeToConfirm](../components/ui/SwipeToConfirm.tsx) | Irreversible mission steps. When `disabled`, it is muted with a lock and shows `disabledLabel`. |
| [Button](../components/ui/Button.tsx) | Buttons. `primary` for the main action, `night` for secondary, `nightOutline` for tertiary. |
| [Text](../components/ui/Text.tsx) | Use instead of `Text` from `react-native`: it caps system font scaling at 1.3. |

## Rules

- Touch targets at least 44 × 44 pt (`min-h-[44px]`, or `hitSlop` on small links).
- Every `Pressable` has `accessibilityRole` and an `accessibilityLabel` when it has no visible text or when the text alone is ambiguous. State (`selected`, `disabled`, `busy`, `expanded`) goes in `accessibilityState`.
- A state is never shown by colour alone: pair it with a word or an icon.
- Money goes through `formatPrice` / `formatAmount` from `lib/format.ts` (no-break spaces, the currency never wraps alone). Dates shown to people go through `formatDateFr`, never a raw ISO string. When three figures share a row, put the currency in the label (`Gains XAF`) so the value fits at 320 pt.
- Copy addresses the courier with "vous". `__tests__/copyTone.test.ts` fails on "tu" forms anywhere in the app, and `__tests__/courier/noHexColors.test.ts` fails on hex literals in courier screens and components.
- Long names: `numberOfLines` on titles, values never wrap.
- Lists that can grow (trip history) use `FlatList`, not `map` inside a `ScrollView`.
- Each screen handles its loading, empty and error states. An error shows what happened and a way to retry.
- Motion has a purpose (state change, feedback) and stops when the system asks for reduced motion.

## Checking a screen

Type check and tests: `npm run typecheck && npm test`. Look at the screen at 320, 360, 390 and 430 pt wide: no horizontal overflow, no clipped text, the main action visible without scrolling on a 390 × 844 phone.
