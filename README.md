# Quick Serve

Expo (React Native) food-delivery apps built from a Claude Design HTML/CSS handoff (`project/`), reimplemented with TypeScript, Expo Router, and NativeWind.

The same repo produces **two products**:

| Variant | Audience | Start command |
|---|---|---|
| **Quick Serve** (`consumer`, default) | Clients and restaurants | `npm start` or `npm run start:consumer` |
| **Quick Serve Coursier** (`courier`) | Couriers only | `npm run start:courier` |

They use different display names, URL schemes, and bundle IDs (`com.hrskills.quickserve` vs `com.hrskills.quickservecourier`). Sessions are stored under separate keys so the two apps do not share a login. A client or restaurant account cannot enter the courier app (and vice versa).

Use `--clear` (already in the courier scripts) when switching variant so Metro picks up `EXPO_PUBLIC_APP_VARIANT`.

## Stack

- [Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/) + React Native 0.86 + TypeScript
- [Expo Router](https://docs.expo.dev/router/introduction/) for file-based navigation
- [NativeWind](https://www.nativewind.dev/) (Tailwind CSS for React Native)
- `react-native-svg` for hand-built icons matching the source design
- `react-native-gesture-handler` + `react-native-reanimated` for courier swipe-to-confirm
- `@expo-google-fonts/plus-jakarta-sans` for the app font

## Getting started

```bash
cp .env.example .env
npm install
npm start                 # client / restaurant
# or
npm run start:courier     # coursier
```

Then `npm run ios`, `npm run android`, or `npm run web` (add `:courier` for the driver app).

Native maps use MapLibre, so Expo Go is not enough on iOS/Android: use a development build (`npm run eas:dev:ios` / `npm run eas:dev:ios:courier`).

## Publishing (iOS)

Builds run on [EAS](https://docs.expo.dev/build/introduction/); each variant has its own EAS project (IDs in `app.config.js`, owner `shakemill`) and its own profiles in `eas.json`.

```bash
npm run eas:ios                 # Quick Serve, production build
npm run eas:ios:courier         # Quick Serve Coursier, production build
npm run eas:submit:ios          # upload latest build to App Store Connect
npm run eas:submit:ios:courier
```

Privacy policy URL for App Store Connect: `https://quickserve.food/confidentialite.html` (source in `landingpage/`).

## Project structure

```
app/
  _layout.tsx              Root layout: fonts, providers, session gate
  index.tsx                Splash → onboarding (or role home)
  wrong-app.tsx            Account does not belong to this variant
  restaurant-pending.tsx   Restaurant onboarding console
  (customer)/              Quick Serve — client screens
    onboarding.tsx
    auth/                  Shared login/signup UI (re-exported by courier)
    (tabs)/                Home / Search / Cart / Profile
  (courier)/               Quick Serve Coursier — driver screens
    onboarding.tsx
    auth/                  Re-exports of customer auth screens
    home.tsx
    offer.tsx / pickup.tsx / dropoff.tsx
lib/
  appVariant.ts            EXPO_PUBLIC_APP_VARIANT = consumer | courier
  auth/appRoutes.ts        Login / signup paths per variant
  api/                     One file per backend module; client.ts holds auth refresh, timeout, retry
  courier/missionMachine.ts  Allowed mission status transitions (what the app may request)
  nav/                     Turn-by-turn engine: route parsing, snapping, off-route, steps, ETA, reroute policy
  map/                     GPS filtering and marker smoothing
  dev/testMission.ts       Local simulated missions, development builds only
```

## Tests

```bash
npm run typecheck    # tsc --noEmit
npm test             # jest-expo, files under __tests__/
```

CI (`.github/workflows/ci.yml`) runs both on every push and pull request.

The tests cover logic only: no simulator, device or live API is involved. Map smoothness, camera, voice, back navigation and kill/reopen still need a device; `docs/uat-exit-criteria.md` lists what is proven and what is not.

## Courier navigation

`GET /missions/{id}/navigation` returns the destination, a GeoJSON route and its steps. The app does not draw a straight line when it fails: it shows the error, offers a retry and keeps the external-navigation button. The contract, the error codes and the points still open with the backend are in `docs/BACKEND-NAVIGATION-CONTRACT.md`.

## Courier UI

The courier app uses a neutral dark theme with the Quick Serve orange as the action colour, a giant GO button on Home, and one set of components in `components/courier/`. All copy addresses the user with "vous", in the three apps. Tokens live in `lib/design/tokens.ts` and are mirrored in `tailwind.config.js` (a test keeps them in sync). Rules and the component list: `docs/COURIER-UI.md`.

## Documentation

| File | Content |
|---|---|
| `docs/COURIER-UI.md` | Courier design rules: tokens, components, accessibility and layout checks |
| `docs/BACKEND-NAVIGATION-CONTRACT.md` | Navigation payload, error handling, open questions for the backend |
| `docs/PAYMENT-AUDIT.md` | Payment audit: defects verified and fixed, items only reported, questions for the backend |
| `docs/PAYMENT-FAPSHI.md` (backend repo) | Fapshi Mobile Money: activation, flow, limits, what is not tested |
| `docs/uat-api-matrix.md` | UAT scenarios and the list of endpoints the code calls |
| `docs/uat-exit-criteria.md` | Exit criteria and the current proof for each |

Local test missions (`TEST-*`) exist only in development builds. A release build always goes through the API.

## Source design

The original design bundle lives in `project/` (`Quick Serve.dc.html`). It is kept for reference only and is not part of the running app.
