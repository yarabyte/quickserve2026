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
```

## Source design

The original design bundle lives in `project/` (`Quick Serve.dc.html`). It is kept for reference only and is not part of the running app.
