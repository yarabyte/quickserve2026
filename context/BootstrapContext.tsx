import { logDev } from "@/lib/logDev";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform } from "react-native";
import * as Location from "expo-location";
import { useAuth } from "@/context/AuthContext";
import { fetchConfig, type AppConfig } from "@/lib/api/config";
import {
  getNotificationPreferences,
  isPreferenceEnabled,
  putNotificationPreference,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationPreference,
} from "@/lib/api/notificationPreferences";
import { listPromotions, type Promotion } from "@/lib/api/promotions";
import {
  listRestaurants,
  type DiscoveryRestaurant,
} from "@/lib/api/restaurants";
import { isCourierApp } from "@/lib/appVariant";
import {
  COVERED_FALLBACK_COORDS,
  DISCOVERY_HUB_COORDS,
  TEST_DISPATCH_ZONE,
  resolveZone,
  type ZoneResolve,
} from "@/lib/api/zones";
import { rememberFromDiscovery } from "@/lib/restaurantMetaCache";
import { loadStoredPushToken } from "@/lib/auth/pushTokenStorage";
import {
  registerCurrentFcmToken,
  registerPushTokenFromString,
  subscribeFcmTokenRefresh,
} from "@/lib/notifications/fcmToken";

/** Yaoundé — covered zone used in the client bootstrap contract examples. */
const FALLBACK_COORDS = COVERED_FALLBACK_COORDS;

type Coords = { lat: number; lng: number };
type CoordsSource = "gps" | "fallback";

type BootstrapContextValue = {
  ready: boolean;
  loading: boolean;
  error: string | null;
  config: AppConfig | null;
  /** Feature flags from GET /config — sole source (§3.1). */
  flags: AppConfig["flags"] | null;
  /**
   * Device position, or the Yaoundé fallback when location is denied/failed.
   * The fallback is for restaurant discovery only, never a delivery point.
   */
  coords: Coords;
  /** "gps" = real device position; "fallback" = hard-coded discovery point. */
  coordsSource: CoordsSource;
  zone: ZoneResolve | null;
  /** Courier __DEV__: GPS hors zone → Madagascar (zone des restos test). */
  testDispatch: boolean;
  restaurants: DiscoveryRestaurant[];
  restaurantsHasMore: boolean;
  restaurantsCursor: string | null;
  promotions: Promotion[];
  notificationPreferences: NotificationPreference[];
  /** Missing category ⇒ enabled by default (§3.6). */
  isNotifEnabled: (
    category: NotificationCategory,
    channel?: NotificationChannel
  ) => boolean;
  setNotifPreference: (input: {
    category: NotificationCategory;
    enabled: boolean;
    channel?: NotificationChannel;
  }) => Promise<void>;
  refresh: () => Promise<void>;
};

const BootstrapContext = createContext<BootstrapContextValue | null>(null);

function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function listAt(lat: number, lng: number) {
  const items: DiscoveryRestaurant[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    const result = await listRestaurants({
      lat,
      lng,
      limit: 40,
      sort: "distance",
      cursor,
    });
    items.push(...(result.items ?? []));
    if (!result.has_more || !result.next_cursor) break;
    cursor = result.next_cursor;
  }
  return items;
}

async function listNearbyRestaurants(lat: number, lng: number) {
  const empty = {
    items: [] as DiscoveryRestaurant[],
    has_more: false,
    next_cursor: undefined as string | undefined,
  };
  // The API only returns restaurants near the queried point. A Douala GPS
  // never includes Yaoundé partners, even with a large radius.
  const seeds = [
    { lat, lng },
    DISCOVERY_HUB_COORDS,
    COVERED_FALLBACK_COORDS,
  ];
  const seen = new Set<string>();
  const uniqueSeeds = seeds.filter((seed) => {
    const key = `${seed.lat.toFixed(3)},${seed.lng.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  try {
    const pages = await Promise.all(
      uniqueSeeds.map((seed) => listAt(seed.lat, seed.lng).catch(() => []))
    );
    const byId = new Map<string, DiscoveryRestaurant>();
    for (const page of pages) {
      for (const item of page) {
        byId.set(item.id, {
          ...item,
          distance_m: distanceMeters(lat, lng, item.lat, item.lng),
        });
      }
    }
    const items = [...byId.values()].sort(
      (a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0)
    );
    return { ...empty, items };
  } catch {
    return empty;
  }
}

async function getCoords(): Promise<{ coords: Coords; source: CoordsSource }> {
  const fallback = { coords: FALLBACK_COORDS, source: "fallback" as const };
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return fallback;
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
      source: "gps",
    };
  } catch {
    return fallback;
  }
}

async function syncPushToken(): Promise<void> {
  // API accepts only android|ios FCM tokens — never APNs hex (§3 guide).
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  try {
    await registerCurrentFcmToken();
  } catch {
    // Push registration is best-effort during bootstrap.
  }
}

export function BootstrapProvider({ children }: { children: React.ReactNode }) {
  const { session, bootstrapping } = useAuth();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [coords, setCoords] = useState<Coords>(FALLBACK_COORDS);
  const [coordsSource, setCoordsSource] = useState<CoordsSource>("fallback");
  const [zone, setZone] = useState<ZoneResolve | null>(null);
  const [testDispatch, setTestDispatch] = useState(false);
  const [restaurants, setRestaurants] = useState<DiscoveryRestaurant[]>([]);
  const [restaurantsHasMore, setRestaurantsHasMore] = useState(false);
  const [restaurantsCursor, setRestaurantsCursor] = useState<string | null>(
    null
  );
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState<
    NotificationPreference[]
  >([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Recommended order (§1): config → zone → (authed push + prefs) → discovery.
      const located = await getCoords();
      const nextCoords = located.coords;
      setCoords(nextCoords);
      setCoordsSource(located.source);

      const cfg = await fetchConfig();
      setConfig(cfg);
      // `versions` may be null — no force-upgrade when absent (§3.1).

      const zoneRes = await resolveZone(nextCoords.lat, nextCoords.lng);
      // covered:false is still HTTP 200 — never treat as error (§3.2).
      if (__DEV__ && isCourierApp) {
        setZone(TEST_DISPATCH_ZONE);
        setTestDispatch(true);
      } else {
        setZone(zoneRes);
        setTestDispatch(false);
      }

      if (session) {
        await syncPushToken();
        try {
          const prefs = await getNotificationPreferences();
          setNotificationPreferences(prefs.preferences ?? []);
        } catch {
          setNotificationPreferences([]);
        }
      } else {
        setNotificationPreferences([]);
        await loadStoredPushToken();
      }

      const [promoRes, resto] = await Promise.all([
        listPromotions({
          zone_id: zoneRes.zone_id || undefined,
        }).catch(() => ({ items: [] as Promotion[] })),
        listNearbyRestaurants(nextCoords.lat, nextCoords.lng),
      ]);
      setPromotions(promoRes.items ?? []);
      const items = resto.items ?? [];
      items.forEach(rememberFromDiscovery);
      setRestaurants(items);
      setRestaurantsHasMore(Boolean(resto.has_more));
      setRestaurantsCursor(resto.next_cursor ?? null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger les données."
      );
    } finally {
      setLoading(false);
      setReady(true);
    }
  }, [session]);

  useEffect(() => {
    if (bootstrapping) return;
    void refresh();
  }, [bootstrapping, session?.accountId, session?.role, refresh]);

  useEffect(() => {
    if (!session) return;
    return subscribeFcmTokenRefresh((token) => {
      void registerPushTokenFromString(token).catch((err) => logDev("bootstrap", err));
    });
  }, [session?.accountId]);

  const isNotifEnabled = useCallback(
    (
      category: NotificationCategory,
      channel: NotificationChannel = "push"
    ) => isPreferenceEnabled(notificationPreferences, category, channel),
    [notificationPreferences]
  );

  const setNotifPreference = useCallback(
    async (input: {
      category: NotificationCategory;
      enabled: boolean;
      channel?: NotificationChannel;
    }) => {
      if (!session) return;
      const channel = input.channel ?? "push";
      await putNotificationPreference({
        category: input.category,
        enabled: input.enabled,
        channel,
      });
      // Optimistic local merge — empty list means “never set / on” (§3.6).
      setNotificationPreferences((prev) => {
        const idx = prev.findIndex(
          (p) => p.category === input.category && p.channel === channel
        );
        const row: NotificationPreference = {
          channel,
          category: input.category,
          enabled: input.enabled,
          updated_at: new Date().toISOString(),
        };
        if (idx < 0) return [...prev, row];
        const next = [...prev];
        next[idx] = row;
        return next;
      });
    },
    [session]
  );

  const value = useMemo<BootstrapContextValue>(
    () => ({
      ready,
      loading,
      error,
      config,
      flags: config?.flags ?? null,
      coords,
      coordsSource,
      zone,
      testDispatch,
      restaurants,
      restaurantsHasMore,
      restaurantsCursor,
      promotions,
      notificationPreferences,
      isNotifEnabled,
      setNotifPreference,
      refresh,
    }),
    [
      ready,
      loading,
      error,
      config,
      coords,
      coordsSource,
      zone,
      testDispatch,
      restaurants,
      restaurantsHasMore,
      restaurantsCursor,
      promotions,
      notificationPreferences,
      isNotifEnabled,
      setNotifPreference,
      refresh,
    ]
  );

  return (
    <BootstrapContext.Provider value={value}>
      {children}
    </BootstrapContext.Provider>
  );
}

export function useBootstrap(): BootstrapContextValue {
  const ctx = useContext(BootstrapContext);
  if (!ctx) {
    throw new Error("useBootstrap must be used within BootstrapProvider");
  }
  return ctx;
}
