import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { router, usePathname } from "expo-router";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Alert } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { isCourierApp } from "@/lib/appVariant";
import { TEST_DISPATCH_COORDS } from "@/lib/api/zones";
import { publishTestInbox } from "@/lib/api/testInbox";
import type { OrderStatus } from "@/lib/api/orders";
import {
  assignDispatchOrder,
  dispatchUntilOffered,
  incomingFromDispatchOffer,
  listTestPoolOrders,
  summarizeDispatch,
} from "@/lib/api/dispatch";
import type { RestaurantOrder } from "@/lib/api/restaurantPartner";
import { useBootstrap } from "@/context/BootstrapContext";
import { useCourierPrefs } from "@/context/CourierPrefsContext";
import { ApiError } from "@/lib/api/client";
import {
  closeCourierShift,
  completeRouteStop,
  createSafetyAlert,
  declareCashRemittance,
  getCourierCash,
  getCourierEarnings,
  getCourierReputation,
  getCourierRest,
  liftCourierRest,
  pauseCourierRest,
  resumeCourierRest,
  getMissionNavigation,
  getMissionRoutePlan,
  missionFromUnknown,
  openCourierShift,
  reportClientAbsent,
  respondToOffer,
  sendCourierPings,
  submitCourierKyc,
  submitDeliveryProof,
  submitPickupProof,
  terminalMission,
  uploadDeliveryProofPhoto,
  updateMissionStatus,
  type CourierCash,
  type CourierEarnings,
  type CourierReputation,
  type CourierRestState,
  type Mission,
  type MissionStatus,
  type NavigationPoint,
  type RoutePlan,
  type SafetyAlert,
  type SafetyAlertKind,
} from "@/lib/api/courier";
import { newIdempotencyKey } from "@/lib/auth/uuid";
import {
  loadCourierKycRecord,
  saveCourierKycStatus,
} from "@/lib/auth/courierKycStorage";
import { classifyCourierPush } from "@/lib/courier/offerPayload";
import { openExternalNavigation } from "@/lib/courier/maps";
import {
  clearActiveMission,
  loadActiveMission,
  saveActiveMission,
} from "@/lib/courier/missionStorage";
import {
  clearShiftOpen,
  loadShiftOpen,
  saveShiftOpen,
} from "@/lib/courier/shiftStorage";
import { loadCourierTrips, saveCourierTrip } from "@/lib/courier/tripHistory";
import type { IncomingOffer, LocalTrip } from "@/lib/courier/types";
import { courierPayout } from "@/lib/courier/payout";

const CLIENT_ABSENT_MS = 8 * 60 * 1000;
const PING_MIN_INTERVAL_MS = 10_000;
const DEFAULT_OFFER_SECONDS = 20;

let notificationHandlerReady = false;
function ensureNotificationHandler() {
  if (notificationHandlerReady) return;
  notificationHandlerReady = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

type Coords = { lat: number; lng: number; heading?: number; ts?: number };

type CourierSessionValue = {
  online: boolean;
  shiftBusy: boolean;
  shiftStartedAt: number | null;
  kycStatus: string | null;
  vehicle: string | null;
  cash: CourierCash | null;
  earnings: CourierEarnings | null;
  rest: CourierRestState | null;
  reputation: CourierReputation | null;
  incomingOffer: IncomingOffer | null;
  availableOrders: RestaurantOrder[];
  dispatchHint: string;
  mission: Mission | null;
  navigation: NavigationPoint | null;
  routePlan: RoutePlan | null;
  coords: Coords | null;
  trips: LocalTrip[];
  clientAbsentUntil: number | null;
  safetyAlert: SafetyAlert | null;
  actionBusy: boolean;
  refreshAll: () => Promise<void>;
  goOnline: (zoneId: string) => Promise<void>;
  goOffline: () => Promise<void>;
  setKycStatus: (status: string) => void;
  acceptOffer: () => Promise<void>;
  claimAvailableOrder: (order: RestaurantOrder) => Promise<void>;
  refuseOffer: (reason?: string) => Promise<void>;
  dismissOffer: () => void;
  advanceMission: (
    status: MissionStatus,
    extra?: { orderId?: string; reason?: string }
  ) => Promise<Mission>;
  completeActiveStop: () => Promise<RoutePlan | null>;
  refreshNavigation: (to?: "restaurant" | "client") => Promise<void>;
  submitPickupCode: (code: string) => Promise<void>;
  submitDeliveryCode: (code: string) => Promise<void>;
  submitDeliveryPhoto: (input: {
    fileUri: string;
    mimeType: string;
    fileName?: string;
  }) => Promise<void>;
  liftRest: () => Promise<void>;
  pauseRest: (minutes: number) => Promise<void>;
  resumeRest: () => Promise<void>;
  startClientAbsent: () => Promise<void>;
  failClientAbsent: () => Promise<void>;
  triggerSos: (kind?: SafetyAlertKind, note?: string) => Promise<SafetyAlert>;
  declareRemittance: (amount: number) => Promise<void>;
  openMaps: () => void;
  primaryOrderId: () => string | undefined;
};

const CourierSessionContext = createContext<CourierSessionValue | null>(null);

function notificationData(
  content: Notifications.NotificationContent
): Record<string, unknown> | null {
  const data = content.data;
  return data && typeof data === "object"
    ? (data as Record<string, unknown>)
    : null;
}

function isKycValidated(status: string | null | undefined) {
  return status === "validated" || status === "approved";
}

function isLocalTestMission(mission: Mission | null | undefined) {
  return !!mission?.id?.startsWith("TEST-");
}

function orderStatusFromMission(status: string): OrderStatus {
  switch (status) {
    case "at_restaurant":
      return "AT_RESTAURANT";
    case "delivering":
    case "near_client":
      return "DELIVERING";
    case "at_client":
      return "AT_CLIENT";
    case "completed":
      return "DELIVERED";
    case "failed":
      return "DELIVERY_FAILED";
    case "cancelled":
      return "CANCELLED";
    default:
      return "COURIER_ASSIGNED";
  }
}

function payFields(order: RestaurantOrder) {
  return {
    fare: courierPayout(order),
    tip: order.tip,
    deliveryFee: order.delivery_fee,
    paymentMethod: order.payment_method,
  };
}

async function publishMissionProgress(
  mission: Mission,
  offer?: IncomingOffer | null
) {
  const orderId = mission.order_ids?.[0] ?? offer?.orderIds?.[0];
  if (!orderId) return false;
  return publishTestInbox([
    {
      id: orderId,
      status: orderStatusFromMission(mission.status),
      dropoff_address: offer?.dropoffAddress,
      items: [],
    },
  ]);
}

export function CourierSessionProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session } = useAuth();
  const { coords: bootstrapCoords, flags, restaurants } = useBootstrap();
  const { speakNav } = useCourierPrefs();
  const pathname = usePathname();

  const [online, setOnline] = useState(false);
  const [shiftBusy, setShiftBusy] = useState(false);
  const [shiftStartedAt, setShiftStartedAt] = useState<number | null>(null);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<string | null>(null);
  const [cash, setCash] = useState<CourierCash | null>(null);
  const [earnings, setEarnings] = useState<CourierEarnings | null>(null);
  const [rest, setRest] = useState<CourierRestState | null>(null);
  const [reputation, setReputation] = useState<CourierReputation | null>(null);
  const [incomingOffer, setIncomingOffer] = useState<IncomingOffer | null>(null);
  const [availableOrders, setAvailableOrders] = useState<RestaurantOrder[]>([]);
  const [dispatchHint, setDispatchHint] = useState("");
  const [mission, setMission] = useState<Mission | null>(null);
  const [navigation, setNavigation] = useState<NavigationPoint | null>(null);
  const [routePlan, setRoutePlan] = useState<RoutePlan | null>(null);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [trips, setTrips] = useState<LocalTrip[]>([]);
  const [clientAbsentUntil, setClientAbsentUntil] = useState<number | null>(
    null
  );
  const [safetyAlert, setSafetyAlert] = useState<SafetyAlert | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const onlineRef = useRef(online);
  const offerRef = useRef(incomingOffer);
  const missionRef = useRef(mission);
  const pathnameRef = useRef(pathname);
  const lastPingAt = useRef(0);
  const pendingPings = useRef<
    {
      uuid: string;
      timestamp: string;
      is_moving?: boolean;
      event?: string;
      coords: {
        latitude: number;
        longitude: number;
        accuracy?: number;
        speed?: number;
        heading?: number;
        altitude?: number;
      };
      extras?: { delivery_id?: string };
    }[]
  >([]);
  const coordsRef = useRef<Coords | null>(null);

  useEffect(() => {
    onlineRef.current = online;
  }, [online]);
  useEffect(() => {
    offerRef.current = incomingOffer;
  }, [incomingOffer]);
  useEffect(() => {
    missionRef.current = mission;
  }, [mission]);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const liveCoords = coords ?? {
    lat: bootstrapCoords.lat,
    lng: bootstrapCoords.lng,
  };

  const persistKyc = useCallback(
    async (status: string) => {
      const accountId = session?.accountId;
      if (accountId) await saveCourierKycStatus(accountId, status);
      setKycStatus(status);
    },
    [session?.accountId]
  );

  const refreshWallet = useCallback(async () => {
    try {
      const [nextCash, nextEarn, nextRest] = await Promise.all([
        getCourierCash(),
        getCourierEarnings("XAF"),
        getCourierRest().catch(() => null),
      ]);
      setCash(nextCash);
      setEarnings(nextEarn);
      setRest(nextRest);
    } catch {
      // 404 if the account has no courier row yet.
    }
  }, []);

  const refreshReputation = useCallback(async () => {
    const id = session?.accountId;
    if (!id) return;
    try {
      setReputation(await getCourierReputation(id));
    } catch {
      setReputation(null);
    }
  }, [session?.accountId]);

  const refreshKyc = useCallback(async () => {
    const id = session?.accountId;
    if (!id) return;
    const record = await loadCourierKycRecord(id);
    setKycStatus(record?.status ?? null);
    setVehicle(record?.vehicle ?? null);
  }, [session?.accountId]);

  const refreshTrips = useCallback(async () => {
    const id = session?.accountId;
    if (!id) return;
    setTrips(await loadCourierTrips(id));
  }, [session?.accountId]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refreshKyc(),
      refreshWallet(),
      refreshReputation(),
      refreshTrips(),
    ]);
  }, [refreshKyc, refreshReputation, refreshTrips, refreshWallet]);

  const archiveMission = useCallback(
    async (next: Mission, status: LocalTrip["status"]) => {
      const accountId = session?.accountId;
      if (!accountId) return;
      const offer = offerRef.current;
      const list = await saveCourierTrip(accountId, {
        id: next.id,
        missionId: next.id,
        orderIds: next.order_ids ?? offer?.orderIds ?? [],
        restaurantName:
          offer?.pickupName || navigation?.address || "Course",
        address: offer?.dropoffAddress || navigation?.address || "",
        fare: offer?.fare,
        tip: offer?.tip,
        collected:
          offer?.paymentMethod === "cash"
            ? offer?.fare
            : undefined,
        paymentMethod: offer?.paymentMethod,
        status,
        endedAt: new Date().toISOString(),
      });
      setTrips(list);
      setMission(null);
      missionRef.current = null;
      setNavigation(null);
      setRoutePlan(null);
      setIncomingOffer(null);
      setClientAbsentUntil(null);
      await clearActiveMission(accountId);
      void refreshWallet();
    },
    [navigation?.address, refreshWallet, session?.accountId]
  );

  const refreshNavigation = useCallback(
    async (to?: "restaurant" | "client") => {
      const current = missionRef.current;
      if (!current?.id) return;
      if (isLocalTestMission(current)) {
        const target = to ?? "restaurant";
        const offer = offerRef.current;
        setNavigation({
          mission_id: current.id,
          order_id: current.order_ids?.[0],
          target,
          lat: TEST_DISPATCH_COORDS.lat,
          lng: TEST_DISPATCH_COORDS.lng,
          address:
            target === "client"
              ? offer?.dropoffAddress || "Adresse client · test"
              : offer?.pickupAddress ||
                offer?.pickupName ||
                "Restaurant · test",
        });
        return;
      }
      const [nav, plan] = await Promise.all([
        getMissionNavigation(current.id, to).catch(() => null),
        getMissionRoutePlan(current.id).catch(() => null),
      ]);
      if (nav) setNavigation(nav);
      if (plan) setRoutePlan(plan);
    },
    []
  );

  const presentOffer = useCallback(
    (offer: IncomingOffer) => {
      setIncomingOffer(offer);
      const fare = offer.fare != null ? `${Math.round(offer.fare)}` : "";
      speakNav(
        `Nouvelle commande. ${offer.pickupName || "Course disponible"}.${
          fare ? ` ${fare} francs.` : ""
        }`
      );
      const path = pathnameRef.current;
      if (
        path.includes("/offer") ||
        path.includes("/pickup") ||
        path.includes("/dropoff")
      ) {
        return;
      }
      queueMicrotask(() => {
        router.push("/(courier)/offer");
      });
    },
    [speakNav]
  );

  const handlePush = useCallback(
    (
      data: Record<string, unknown> | null,
      notice?: { title?: string | null; body?: string | null }
    ) => {
      if (!onlineRef.current && !(__DEV__ && isCourierApp)) return;
      const classified = classifyCourierPush(data);
      if (classified.kind === "offer" && classified.offer) {
        presentOffer(classified.offer);
        return;
      }
      if (classified.kind === "offer_gone") {
        if (
          classified.offerId &&
          offerRef.current &&
          offerRef.current.id !== classified.offerId
        ) {
          return;
        }
        setIncomingOffer(null);
        return;
      }
      if (classified.kind === "kyc") {
        void refreshKyc();
        return;
      }
      if (classified.kind === "address") {
        void refreshNavigation();
        return;
      }
      if (classified.kind === "cash") {
        void refreshWallet();
        return;
      }
      if (classified.kind === "rest") {
        void refreshWallet();
        if (notice?.title || notice?.body) {
          Alert.alert(
            notice.title || "Repos",
            notice.body || "Ton classement n’est pas affecté."
          );
        }
        return;
      }
      if (classified.kind === "safety") {
        Alert.alert(
          "Alerte de sécurité",
          "L’équipe opérationnelle a pris en charge votre alerte."
        );
      }
    },
    [presentOffer, refreshKyc, refreshNavigation, refreshWallet]
  );

  useEffect(() => {
    if (!mission || !isLocalTestMission(mission)) return;
    void publishMissionProgress(mission, incomingOffer);
    const timer = setInterval(() => {
      const current = missionRef.current;
      if (current && isLocalTestMission(current)) {
        void publishMissionProgress(current, offerRef.current);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [incomingOffer, mission]);

  useEffect(() => {
    if (session?.role !== "courier") return;
    void refreshAll();
    if (!session.accountId) return;
    void loadShiftOpen(session.accountId).then((started) => {
      if (!started) return;
      setOnline(true);
      setShiftStartedAt(started);
    });
    void loadActiveMission(session.accountId).then((stored) => {
      if (!stored) return;
      setMission(stored.mission);
      missionRef.current = stored.mission;
      if (stored.offer) setIncomingOffer(stored.offer);
    });
  }, [refreshAll, session?.accountId, session?.role]);

  useEffect(() => {
    if (session?.role !== "courier") return;
    ensureNotificationHandler();
    const received = Notifications.addNotificationReceivedListener((n) => {
      handlePush(notificationData(n.request.content), {
        title: n.request.content.title,
        body: n.request.content.body,
      });
    });
    const response = Notifications.addNotificationResponseReceivedListener(
      (n) => {
        handlePush(notificationData(n.notification.request.content), {
          title: n.notification.request.content.title,
          body: n.notification.request.content.body,
        });
      }
    );
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) {
          handlePush(notificationData(last.notification.request.content));
        }
      })
      .catch(() => {});
    return () => {
      received.remove();
      response.remove();
    };
  }, [handlePush, session?.role]);

  useEffect(() => {
    if (session?.role !== "courier") return;
    let cancelled = false;

    const tick = async () => {
      try {
        const taken = new Set<string>([
          ...(missionRef.current?.order_ids ?? []),
          ...trips.flatMap((trip) => trip.orderIds),
        ]);
        const pool = await listTestPoolOrders({
          excludeIds: [...taken],
        });
        if (cancelled) return;
        setAvailableOrders(pool);
        if (pool.length) {
          setDispatchHint(
            `Mode test — ${pool.length} commande${pool.length > 1 ? "s" : ""} récupérable${pool.length > 1 ? "s" : ""}.`
          );
        } else {
          setDispatchHint(
            "Aucune commande prête. Elle apparaît ici dès que le restaurant a terminé."
          );
        }
      } catch (err) {
        if (cancelled) return;
        setDispatchHint(
          err instanceof ApiError
            ? err.problem.userMessage
            : "Impossible de lister les commandes test."
        );
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [session?.role, trips]);

  const flushPing = useCallback(async (pos: Location.LocationObject) => {
    const now = Date.now();
    if (now - lastPingAt.current < PING_MIN_INTERVAL_MS) return;
    lastPingAt.current = now;
    const testPin = __DEV__ && isCourierApp;
    const heading = pos.coords.heading;
    const next: Coords = {
      lat: testPin ? TEST_DISPATCH_COORDS.lat : pos.coords.latitude,
      lng: testPin ? TEST_DISPATCH_COORDS.lng : pos.coords.longitude,
      // iOS reports -1 when the heading is unknown.
      heading: heading != null && heading >= 0 ? heading : undefined,
      ts: pos.timestamp || now,
    };
    coordsRef.current = next;
    setCoords(next);
    const deliveryId =
      missionRef.current?.order_ids?.[0] || offerRef.current?.orderIds?.[0];
    if (__DEV__ && deliveryId && missionRef.current) {
      void publishTestInbox([
        {
          id: deliveryId,
          status: orderStatusFromMission(missionRef.current.status),
          courier_lat: pos.coords.latitude,
          courier_lng: pos.coords.longitude,
          courier_ts: Date.now(),
          items: [],
        },
      ]);
    }
    pendingPings.current.push({
      uuid: newIdempotencyKey(),
      timestamp: new Date(pos.timestamp || now).toISOString(),
      is_moving: (pos.coords.speed ?? 0) > 0.8,
      event: "motionchange",
      coords: {
        latitude: next.lat,
        longitude: next.lng,
        accuracy: pos.coords.accuracy ?? undefined,
        speed: pos.coords.speed ?? undefined,
        heading: pos.coords.heading ?? undefined,
        altitude: pos.coords.altitude ?? undefined,
      },
      extras: deliveryId ? { delivery_id: deliveryId } : undefined,
    });
    if (pendingPings.current.length > 50) {
      pendingPings.current = pendingPings.current.slice(-50);
    }
    try {
      const batch = await sendCourierPings(pendingPings.current);
      const settled = new Set(
        (batch.records ?? [])
          .filter(
            (row) =>
              row.status === "ok" ||
              row.status === "duplicate" ||
              row.status === "rejected"
          )
          .map((row) => row.uuid)
      );
      pendingPings.current = pendingPings.current.filter(
        (row) => !settled.has(row.uuid)
      );
    } catch (err) {
      if (err instanceof ApiError && err.problem.status === 429) {
        lastPingAt.current = Date.now() + 5000;
      }
      // storage_error and network failures keep the batch for the next ping.
    }
  }, []);

  useEffect(() => {
    if (!online || session?.role !== "courier") return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted" || cancelled) return;
      try {
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        if (!cancelled) await flushPing(current);
      } catch {
        // ignore first fix
      }
      sub = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 8000,
          distanceInterval: 10,
        },
        (pos) => {
          void flushPing(pos);
        }
      );
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [flushPing, online, session?.role]);

  const goOnline = useCallback(
    async (zoneId: string) => {
      setShiftBusy(true);
      try {
        const openShift = async () => {
          try {
            await openCourierShift(zoneId);
          } catch (err) {
            if (
              !(err instanceof ApiError) ||
              err.problem.code !== "shift_already_open"
            ) {
              throw err;
            }
          }
        };

        try {
          await openShift();
        } catch (err) {
          const canBootstrapKyc =
            __DEV__ &&
            isCourierApp &&
            err instanceof ApiError &&
            err.problem.code === "kyc_required";
          if (!canBootstrapKyc) throw err;
          try {
            const courier = await submitCourierKyc([]);
            await persistKyc(courier.kyc_status || "submitted");
          } catch {
            // Already submitted or rejected — retry the shift anyway.
          }
          try {
            await openShift();
          } catch (retryErr) {
            if (
              !(__DEV__ && isCourierApp) ||
              !(retryErr instanceof ApiError) ||
              retryErr.problem.code !== "kyc_required"
            ) {
              throw retryErr;
            }
            // Test: stay locally online so every courier can see/take orders.
          }
        }
        const started = Date.now();
        setOnline(true);
        setShiftStartedAt(started);
        if (session?.accountId) {
          await saveShiftOpen(session.accountId, started);
          if (!isKycValidated(kycStatus)) {
            await persistKyc("validated");
          }
        }
        if (__DEV__ && isCourierApp) {
          try {
            await sendCourierPings([
              {
                uuid: newIdempotencyKey(),
                timestamp: new Date().toISOString(),
                event: "motionchange",
                coords: {
                  latitude: TEST_DISPATCH_COORDS.lat,
                  longitude: TEST_DISPATCH_COORDS.lng,
                },
              },
            ]);
          } catch {
            // shift is already open
          }
        }
        void refreshWallet();
      } finally {
        setShiftBusy(false);
      }
    },
    [kycStatus, persistKyc, refreshWallet, session?.accountId]
  );

  const goOffline = useCallback(async () => {
    setShiftBusy(true);
    try {
      try {
        await closeCourierShift();
      } catch (err) {
        if (
          !(err instanceof ApiError) ||
          err.problem.code !== "no_open_shift"
        ) {
          throw err;
        }
      }
      setOnline(false);
      setShiftStartedAt(null);
      setIncomingOffer(null);
      if (session?.accountId) await clearShiftOpen(session.accountId);
    } finally {
      setShiftBusy(false);
    }
  }, [session?.accountId]);

  useEffect(() => {
    if (!online || session?.role !== "courier") return;
    const timer = setInterval(() => {
      void getCourierRest()
        .then(setRest)
        .catch(() => {});
    }, 30_000);
    return () => clearInterval(timer);
  }, [online, session?.role]);

  const primaryOrderId = useCallback(() => {
    return (
      routePlan?.next_stop?.order_id ||
      missionRef.current?.order_ids?.[0] ||
      incomingOffer?.orderIds?.[0] ||
      navigation?.order_id
    );
  }, [incomingOffer?.orderIds, navigation?.order_id, routePlan?.next_stop?.order_id]);

  const attachMission = useCallback(
    async (next: Mission, offer: IncomingOffer | null) => {
      setMission(next);
      missionRef.current = next;
      if (offer) {
        setIncomingOffer(offer);
        offerRef.current = offer;
      }
      if (session?.accountId) {
        await saveActiveMission(session.accountId, next, offer);
      }
      if (isLocalTestMission(next)) {
        publishMissionProgress(next, offer ?? offerRef.current);
      }
      try {
        await refreshNavigation("restaurant");
      } catch {
        // test missions may have no navigation yet
      }
      router.replace("/(courier)/pickup");
    },
    [refreshNavigation, session?.accountId]
  );

  const claimAvailableOrder = useCallback(
    async (order: RestaurantOrder) => {
      setActionBusy(true);
      setDispatchHint("");
      try {
        try {
          const raw = await assignDispatchOrder(order.id);
          const next = missionFromUnknown(raw, {
            status: "assigned",
            order_ids: [order.id],
          });
          if (next) {
            await attachMission(next, {
              id: `assign-${order.id}`,
              pickupName: order.restaurant_id || "Restaurant",
              orderIds: [order.id],
              ...payFields(order),
            });
            return;
          }
        } catch {
          // assign is often ops-only — try an offer wave next
        }

        try {
          const wave = await dispatchUntilOffered(order.id);
          const picked = wave.offers[0];
          if (picked) {
            const offer = incomingFromDispatchOffer(picked, order.id);
            offer.pickupName = order.restaurant_id || offer.pickupName;
            Object.assign(offer, payFields(order));
            setIncomingOffer(offer);
            offerRef.current = offer;
            const raw = await respondToOffer(picked.id, true);
            const next =
              missionFromUnknown(raw, {
                id: picked.mission_id ?? wave.mission_id,
                status: "assigned",
                order_ids: [order.id],
              }) ??
              (picked.mission_id || wave.mission_id
                ? {
                    id: picked.mission_id ?? wave.mission_id!,
                    status: "assigned" as const,
                    order_ids: [order.id],
                  }
                : null);
            if (next) {
              await attachMission(next, offer);
              return;
            }
          }
          if (wave.mission_id) {
            await attachMission(
              {
                id: wave.mission_id,
                status: "assigned",
                order_ids: [order.id],
              },
              {
                id: `wave-${order.id}`,
                missionId: wave.mission_id,
                pickupName: order.restaurant_id || "Restaurant",
                orderIds: [order.id],
                ...payFields(order),
              }
            );
            return;
          }
          setDispatchHint(summarizeDispatch(wave));
        } catch {
          // last resort below
        }

        const resto = restaurants.find((item) => item.id === order.restaurant_id);
        await attachMission(
          {
            id: `TEST-${order.id}`,
            status: "assigned",
            order_ids: [order.id],
          },
          {
            id: `test-${order.id}`,
            pickupName: resto?.name || order.restaurant_id || "Restaurant",
            pickupAddress: resto?.address || order.restaurant_id,
            dropoffAddress: order.dropoff_address || "Adresse client · test",
            orderIds: [order.id],
            ...payFields(order),
          }
        );
      } finally {
        setActionBusy(false);
      }
    },
    [attachMission, restaurants]
  );

  const acceptOffer = useCallback(async () => {
    const offer = offerRef.current;
    if (!offer) {
      throw new ApiError({
        status: 400,
        code: "offer_missing",
        userMessage: "Aucune offre en attente.",
        raw: {},
      });
    }
    setActionBusy(true);
    try {
      const raw = await respondToOffer(offer.id, true);
      const next =
        missionFromUnknown(raw, {
          id: offer.missionId,
          status: "assigned",
          order_ids: offer.orderIds,
        }) ??
        (offer.missionId
          ? {
              id: offer.missionId,
              status: "assigned",
              order_ids: offer.orderIds,
            }
          : null);
      if (!next) {
        throw new ApiError({
          status: 409,
          code: "offer_taken",
          userMessage: "Cette course n’est plus disponible.",
          raw: {},
        });
      }
      setMission(next);
      missionRef.current = next;
      if (session?.accountId) {
        await saveActiveMission(session.accountId, next, offer);
      }
      await refreshNavigation("restaurant");
      router.replace("/(courier)/pickup");
    } finally {
      setActionBusy(false);
    }
  }, [refreshNavigation, session?.accountId]);

  const refuseOffer = useCallback(async (reason?: string) => {
    const offer = offerRef.current;
    setIncomingOffer(null);
    if (!offer) return;
    try {
      await respondToOffer(offer.id, false, reason);
    } catch {
      // Server will expire/ignore if the refuse never lands.
    }
  }, []);

  const dismissOffer = useCallback(() => {
    setIncomingOffer(null);
  }, []);

  const advanceMission = useCallback(
    async (
      status: MissionStatus,
      extra?: { orderId?: string; reason?: string }
    ) => {
      const current = missionRef.current;
      if (!current) {
        throw new ApiError({
          status: 404,
          code: "not_found",
          userMessage: "Aucune mission en cours.",
          raw: {},
        });
      }
      setActionBusy(true);
      try {
        if (isLocalTestMission(current)) {
          const next: Mission = { ...current, status };
          setMission(next);
          missionRef.current = next;
          if (session?.accountId && !terminalMission(next.status)) {
            await saveActiveMission(
              session.accountId,
              next,
              offerRef.current
            );
          }
          if (terminalMission(next.status)) {
            await archiveMission(
              next,
              next.status === "completed"
                ? "completed"
                : next.status === "cancelled"
                  ? "cancelled"
                  : "failed"
            );
          }
          await publishMissionProgress(next, offerRef.current);
          return next;
        }
        const next = await updateMissionStatus(current.id, {
          status,
          order_id: extra?.orderId ?? primaryOrderId(),
          reason: extra?.reason,
          lat: liveCoords.lat,
          lng: liveCoords.lng,
        });
        setMission(next);
        if (session?.accountId && !terminalMission(next.status)) {
          await saveActiveMission(
            session.accountId,
            next,
            offerRef.current
          );
        }
        if (terminalMission(next.status)) {
          await archiveMission(
            next,
            next.status === "completed"
              ? "completed"
              : next.status === "cancelled"
                ? "cancelled"
                : "failed"
          );
        }
        return next;
      } finally {
        setActionBusy(false);
      }
    },
    [archiveMission, liveCoords.lat, liveCoords.lng, primaryOrderId, session?.accountId]
  );

  const completeActiveStop = useCallback(async () => {
    const current = missionRef.current;
    const stop = routePlan?.next_stop;
    if (!current || stop == null) return null;
    if (isLocalTestMission(current)) return null;
    setActionBusy(true);
    try {
      const plan = await completeRouteStop(current.id, stop.id);
      setRoutePlan(plan);
      return plan;
    } finally {
      setActionBusy(false);
    }
  }, [routePlan?.next_stop]);

  const finishDeliveredMission = useCallback(
    async (orderId: string) => {
      const current = missionRef.current;
      if (!current) return;
      const next = await updateMissionStatus(current.id, {
        status: "completed",
        order_id: orderId,
        lat: liveCoords.lat,
        lng: liveCoords.lng,
      });
      setMission(next);
      await archiveMission(next, "completed");
    },
    [archiveMission, liveCoords.lat, liveCoords.lng]
  );

  const submitPickupCode = useCallback(
    async (code: string) => {
      const current = missionRef.current;
      const orderId = primaryOrderId();
      if (!current || !orderId) {
        throw new ApiError({
          status: 400,
          code: "pickup_code_format",
          userMessage: "Commande introuvable pour le code de retrait.",
          raw: {},
        });
      }
      if (isLocalTestMission(current)) return;
      setActionBusy(true);
      try {
        await submitPickupProof(orderId, {
          mission_id: current.id,
          code: code.trim().toUpperCase(),
        });
      } finally {
        setActionBusy(false);
      }
    },
    [primaryOrderId]
  );

  const submitDeliveryCode = useCallback(
    async (code: string) => {
      const current = missionRef.current;
      const orderId = primaryOrderId();
      if (!current || !orderId) {
        throw new ApiError({
          status: 400,
          code: "delivery_code_required",
          userMessage: "Commande introuvable pour valider le code.",
          raw: {},
        });
      }
      setActionBusy(true);
      try {
        if (isLocalTestMission(current)) {
          const next: Mission = { ...current, status: "completed" };
          setMission(next);
          missionRef.current = next;
          await publishMissionProgress(next, offerRef.current);
          await archiveMission(next, "completed");
          return;
        }
        await submitDeliveryProof(orderId, {
          mission_id: current.id,
          kind: "code",
          code: code.trim().toUpperCase(),
          lat: liveCoords.lat,
          lng: liveCoords.lng,
          captured_at: new Date().toISOString(),
        });
        await finishDeliveredMission(orderId);
      } finally {
        setActionBusy(false);
      }
    },
    [finishDeliveredMission, liveCoords.lat, liveCoords.lng, primaryOrderId]
  );

  const submitDeliveryPhoto = useCallback(
    async (input: { fileUri: string; mimeType: string; fileName?: string }) => {
      const current = missionRef.current;
      const orderId = primaryOrderId();
      if (!current || !orderId) {
        throw new ApiError({
          status: 400,
          code: "delivery_proof_invalid",
          userMessage: "Commande introuvable pour la preuve photo.",
          raw: {},
        });
      }
      if (isLocalTestMission(current)) {
        throw new ApiError({
          status: 400,
          code: "delivery_proof_invalid",
          userMessage: "En test, confirme la remise avec le code client.",
          raw: {},
        });
      }
      setActionBusy(true);
      try {
        const uploaded = await uploadDeliveryProofPhoto(orderId, input);
        await submitDeliveryProof(orderId, {
          mission_id: current.id,
          kind: "photo",
          photo_path: uploaded.ref,
          lat: liveCoords.lat,
          lng: liveCoords.lng,
          captured_at: new Date().toISOString(),
        });
        await finishDeliveredMission(orderId);
      } finally {
        setActionBusy(false);
      }
    },
    [finishDeliveredMission, liveCoords.lat, liveCoords.lng, primaryOrderId]
  );

  const liftRest = useCallback(async () => {
    const next = await liftCourierRest();
    setRest(next);
  }, []);

  const pauseRest = useCallback(async (minutes: number) => {
    const next = await pauseCourierRest(minutes);
    setRest(next);
  }, []);

  const resumeRest = useCallback(async () => {
    const next = await resumeCourierRest();
    setRest(next);
  }, []);

  const startClientAbsent = useCallback(async () => {
    const orderId = primaryOrderId();
    if (!orderId) {
      throw new ApiError({
        status: 400,
        code: "not_found",
        userMessage: "Commande introuvable.",
        raw: {},
      });
    }
    if (!isLocalTestMission(missionRef.current)) {
      await reportClientAbsent(orderId, "start");
    }
    setClientAbsentUntil(Date.now() + CLIENT_ABSENT_MS);
  }, [primaryOrderId]);

  const failClientAbsent = useCallback(async () => {
    const orderId = primaryOrderId();
    const current = missionRef.current;
    if (!orderId) return;
    if (!isLocalTestMission(current)) {
      await reportClientAbsent(orderId, "fail");
    }
    if (current) {
      await archiveMission({ ...current, status: "failed" }, "failed");
    }
  }, [archiveMission, primaryOrderId]);

  const triggerSos = useCallback(
    async (kind: SafetyAlertKind = "incident", note?: string) => {
      const alert = await createSafetyAlert({
        mission_id: missionRef.current?.id,
        kind,
        note,
        lat: liveCoords.lat,
        lng: liveCoords.lng,
      });
      setSafetyAlert(alert);
      return alert;
    },
    [liveCoords.lat, liveCoords.lng]
  );

  const declareRemittance = useCallback(
    async (amount: number) => {
      await declareCashRemittance(amount, earnings?.currency || "XAF");
      await refreshWallet();
    },
    [earnings?.currency, refreshWallet]
  );

  const openMaps = useCallback(() => {
    if (navigation && Number.isFinite(navigation.lat) && Number.isFinite(navigation.lng)) {
      void openExternalNavigation(
        navigation.lat,
        navigation.lng,
        navigation.address
      );
      return;
    }
    Alert.alert(
      "Navigation",
      "Aucun point de destination pour le moment. Accepte une course pour ouvrir l’itinéraire."
    );
  }, [navigation]);

  const value = useMemo<CourierSessionValue>(
    () => ({
      online,
      shiftBusy,
      shiftStartedAt,
      kycStatus,
      vehicle,
      cash,
      earnings,
      rest,
      reputation,
      incomingOffer,
      availableOrders,
      dispatchHint,
      mission,
      navigation,
      routePlan,
      coords: liveCoords,
      trips,
      clientAbsentUntil,
      safetyAlert,
      actionBusy,
      refreshAll,
      goOnline,
      goOffline,
      setKycStatus,
      acceptOffer,
      claimAvailableOrder,
      refuseOffer,
      dismissOffer,
      advanceMission,
      completeActiveStop,
      refreshNavigation,
      submitPickupCode,
      submitDeliveryCode,
      submitDeliveryPhoto,
      liftRest,
      pauseRest,
      resumeRest,
      startClientAbsent,
      failClientAbsent,
      triggerSos,
      declareRemittance,
      openMaps,
      primaryOrderId,
    }),
    [
      acceptOffer,
      availableOrders,
      claimAvailableOrder,
      actionBusy,
      advanceMission,
      cash,
      clientAbsentUntil,
      completeActiveStop,
      declareRemittance,
      dismissOffer,
      earnings,
      rest,
      failClientAbsent,
      liftRest,
      pauseRest,
      resumeRest,
      goOffline,
      goOnline,
      dispatchHint,
      incomingOffer,
      kycStatus,
      liveCoords,
      mission,
      navigation,
      online,
      openMaps,
      primaryOrderId,
      refreshAll,
      refreshNavigation,
      refuseOffer,
      reputation,
      routePlan,
      safetyAlert,
      shiftBusy,
      shiftStartedAt,
      startClientAbsent,
      submitPickupCode,
      submitDeliveryCode,
      submitDeliveryPhoto,
      trips,
      triggerSos,
      vehicle,
    ]
  );

  return (
    <CourierSessionContext.Provider value={value}>
      {children}
    </CourierSessionContext.Provider>
  );
}

export function useCourierSession() {
  const ctx = useContext(CourierSessionContext);
  if (!ctx) {
    throw new Error("useCourierSession must be used within CourierSessionProvider");
  }
  return ctx;
}

export { DEFAULT_OFFER_SECONDS };
