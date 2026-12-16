import { logDev } from "@/lib/logDev";
import * as Battery from "expo-battery";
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
import { Alert, AppState, Linking, type AppStateStatus } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { isCourierApp } from "@/lib/appVariant";
import { TEST_DISPATCH_COORDS } from "@/lib/api/zones";
import {
  isLocalTestMissionId,
  localTestMissionId,
} from "@/lib/dev/testMission";
import {
  isStaleSnapshot,
  requestPath,
} from "@/lib/courier/missionMachine";
import { createIntentStore, runIntent } from "@/lib/api/intent";
import { mergeTrips } from "@/lib/courier/trips";
import {
  describeNavigationError,
  type NavigationFailure,
} from "@/lib/nav/navigationError";
import { publishTestInbox } from "@/lib/api/testInbox";
import { getOrder, type OrderStatus } from "@/lib/api/orders";
import {
  assignDispatchOrder,
  dispatchUntilOffered,
  incomingFromDispatchOffer,
  listTestPoolOrders,
  summarizeDispatch,
} from "@/lib/api/dispatch";
import type { RestaurantOrder } from "@/lib/api/restaurantPartner";
import { useBootstrap } from "@/context/BootstrapContext";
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
  getActiveCourierMission,
  getCourierShift,
  getMissionNavigation,
  getMissionRoutePlan,
  listCourierOffers,
  missionFromUnknown,
  openCourierShift,
  pickupStatuses,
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
import {
  startCourierBackgroundLocation,
  stopCourierBackgroundLocation,
} from "@/lib/courier/backgroundLocation";
import { fetchCourierOrdersHistory } from "@/lib/courier/ordersHistory";
import { classifyCourierPush, offerFromPushData } from "@/lib/courier/offerPayload";
import { shouldOpenChat } from "@/lib/courier/messagePush";
import { openExternalNavigation } from "@/lib/courier/maps";
import {
  clearActiveMission,
  loadActiveMission,
  saveActiveMission,
  type StoredMissionMeta,
} from "@/lib/courier/missionStorage";
import { missionAliveVerdict } from "@/lib/courier/missionAlive";
import {
  hasActiveMission,
  resolveCourierRoute,
} from "@/lib/courier/resolveCourierRoute";
import { shiftReconcileVerdict } from "@/lib/courier/shiftReconcile";
import {
  clearShiftOpen,
  loadShiftForRestore,
  saveShiftOpen,
  touchShiftSeen,
} from "@/lib/courier/shiftStorage";
import { loadCourierTrips, saveCourierTrip } from "@/lib/courier/tripHistory";
import type { IncomingOffer, LocalTrip } from "@/lib/courier/types";
import { courierPayout } from "@/lib/courier/payout";
import { isUsableGpsFix, type GpsFix } from "@/lib/map/gpsFilter";

const CLIENT_ABSENT_MS = 8 * 60 * 1000;
const PING_MIN_INTERVAL_MS = 10_000;
const MAP_WATCH_INTERVAL_MS = 2_000;
const MAP_WATCH_DISTANCE_M = 5;
const OFFER_POLL_MS = 4_000;
/** How often an online phone writes its proof of life (shiftStorage). */
const SHIFT_HEARTBEAT_MS = 60_000;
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

type Coords = {
  lat: number;
  lng: number;
  heading?: number;
  ts?: number;
  /** Horizontal accuracy in metres, when the device reports it. */
  accuracy?: number;
  /** Ground speed in m/s, when the device reports a valid one. */
  speed?: number;
};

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
  /** Active courier orders from GET /v1/orders (not the local KV cache). */
  serverActiveTrips: LocalTrip[];
  dispatchHint: string;
  mission: Mission | null;
  navigation: NavigationPoint | null;
  /** Last failed `GET /missions/{id}/navigation`; null once a route loads. */
  navigationError: NavigationFailure | null;
  routePlan: RoutePlan | null;
  coords: Coords | null;
  /** Last accepted device fix. Unlike `coords`, never the bootstrap fallback. */
  liveFix: Coords | null;
  trips: LocalTrip[];
  clientAbsentUntil: number | null;
  safetyAlert: SafetyAlert | null;
  actionBusy: boolean;
  /** The server accepted the delivery proof; only the completion is left. */
  deliveryProofSent: boolean;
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
  /** Resolves with the navigation it stored, or null when the request failed. */
  refreshNavigation: (
    to?: "restaurant" | "client"
  ) => Promise<NavigationPoint | null>;
  submitPickupCode: (code: string) => Promise<void>;
  submitDeliveryCode: (code: string, cashReceived?: number) => Promise<void>;
  /** Retries the completion after a proof the server already accepted. */
  finishDelivery: (cashReceived?: number) => Promise<void>;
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
  return isLocalTestMissionId(mission?.id);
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
  const [serverActiveTrips, setServerActiveTrips] = useState<LocalTrip[]>([]);
  const [dispatchHint, setDispatchHint] = useState("");
  const [mission, setMission] = useState<Mission | null>(null);
  const [navigation, setNavigation] = useState<NavigationPoint | null>(null);
  const [navigationError, setNavigationError] =
    useState<NavigationFailure | null>(null);
  const [routePlan, setRoutePlan] = useState<RoutePlan | null>(null);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [trips, setTrips] = useState<LocalTrip[]>([]);
  const [clientAbsentUntil, setClientAbsentUntil] = useState<number | null>(
    null
  );
  const [safetyAlert, setSafetyAlert] = useState<SafetyAlert | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [deliveryProofFor, setDeliveryProofFor] = useState<string | null>(null);

  const onlineRef = useRef(online);
  /** Start of the shift this phone shows, to spot a change while a request runs. */
  const shiftStartedAtRef = useRef<number | null>(null);
  // Who the in-memory state belongs to. Async work started for one account
  // must not write into the session of the next one.
  const accountRef = useRef<string | null>(session?.accountId ?? null);
  // One Idempotency-Key and one frozen body per user action (accept, status
  // step, proof, remittance…), reused while the outcome is unknown.
  const intents = useRef(createIntentStore()).current;
  const acceptInFlight = useRef(false);
  const absentInFlight = useRef(false);
  const archivedMissionId = useRef<string | null>(null);
  const deliveryProofRef = useRef<string | null>(null);
  const navGoneStrikes = useRef(0);
  const handledResponseIds = useRef(new Set<string>());
  const offerRef = useRef(incomingOffer);
  const missionRef = useRef(mission);
  const navigationRef = useRef(navigation);
  useEffect(() => {
    navigationRef.current = navigation;
  }, [navigation]);
  const pathnameRef = useRef(pathname);
  const lastPingAt = useRef(0);
  const lastAcceptedFix = useRef<GpsFix | null>(null);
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
      battery?: { level: number; is_charging?: boolean };
      extras?: { delivery_id?: string };
    }[]
  >([]);
  const coordsRef = useRef<Coords | null>(null);

  useEffect(() => {
    onlineRef.current = online;
  }, [online]);
  useEffect(() => {
    shiftStartedAtRef.current = shiftStartedAt;
  }, [shiftStartedAt]);
  useEffect(() => {
    offerRef.current = incomingOffer;
  }, [incomingOffer]);
  useEffect(() => {
    missionRef.current = mission;
  }, [mission]);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  // Logout, expired session or another account on the same phone: nothing of
  // the previous courier's session survives (offer, mission, wallet, pending
  // GPS pings, idempotency keys). Declared before the restore effect so the
  // next account's mission is loaded into a clean session.
  useEffect(() => {
    const next = session?.accountId ?? null;
    if (accountRef.current === next) return;
    accountRef.current = next;
    setOnline(false);
    onlineRef.current = false;
    setShiftBusy(false);
    setShiftStartedAt(null);
    setKycStatus(null);
    setVehicle(null);
    setCash(null);
    setEarnings(null);
    setRest(null);
    setReputation(null);
    setIncomingOffer(null);
    offerRef.current = null;
    setAvailableOrders([]);
    setServerActiveTrips([]);
    setDispatchHint("");
    setMission(null);
    missionRef.current = null;
    setNavigation(null);
    setNavigationError(null);
    setRoutePlan(null);
    setCoords(null);
    coordsRef.current = null;
    lastAcceptedFix.current = null;
    setTrips([]);
    setClientAbsentUntil(null);
    setSafetyAlert(null);
    setActionBusy(false);
    setDeliveryProofFor(null);
    deliveryProofRef.current = null;
    pendingPings.current = [];
    lastPingAt.current = 0;
    intents.clear();
    acceptInFlight.current = false;
    absentInFlight.current = false;
    archivedMissionId.current = null;
    navGoneStrikes.current = 0;
    handledResponseIds.current.clear();
  }, [intents, session?.accountId]);

  /** Saves the live mission with what only the phone knows (best effort). */
  const persistMission = useCallback(
    async (next: Mission, offer: IncomingOffer | null = offerRef.current) => {
      const accountId = session?.accountId;
      if (!accountId || accountRef.current !== accountId) return;
      const meta: StoredMissionMeta | undefined = deliveryProofRef.current
        ? { deliveryProofFor: deliveryProofRef.current }
        : undefined;
      await saveActiveMission(accountId, next, offer, meta);
    },
    [session?.accountId]
  );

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
    const local = await loadCourierTrips(id);
    try {
      const remote = await fetchCourierOrdersHistory();
      if (accountRef.current !== id) return;
      setServerActiveTrips(remote.active);
      // One row per order: the phone keys a trip by mission, the server by
      // order, and the same delivery used to show twice.
      setTrips(mergeTrips(local, remote.history));
    } catch {
      if (accountRef.current !== id) return;
      setTrips(mergeTrips(local, []));
    }
  }, [session?.accountId]);

  const refreshAll = useCallback(async () => {
    // A pull-to-refresh starts from a clean slate: drop a stale dispatch note.
    setDispatchHint("");
    await Promise.all([
      refreshKyc(),
      refreshWallet(),
      refreshReputation(),
      refreshTrips(),
    ]);
  }, [refreshKyc, refreshReputation, refreshTrips, refreshWallet]);

  const archiveMission = useCallback(
    async (next: Mission, status: LocalTrip["status"]) => {
      // The same end can be reported twice (status reply, poll, push).
      if (archivedMissionId.current === next.id) return;
      archivedMissionId.current = next.id;
      const accountId = session?.accountId;
      const offer = offerRef.current;
      const navAddress = navigation?.address;
      // Free the courier first: a storage error below must not leave a
      // finished mission on screen.
      setMission(null);
      missionRef.current = null;
      setNavigation(null);
      setNavigationError(null);
      setRoutePlan(null);
      setIncomingOffer(null);
      offerRef.current = null;
      setClientAbsentUntil(null);
      setDeliveryProofFor(null);
      deliveryProofRef.current = null;
      navGoneStrikes.current = 0;
      if (!accountId || accountRef.current !== accountId) return;
      try {
        const list = await saveCourierTrip(accountId, {
          id: next.id,
          missionId: next.id,
          orderIds: next.order_ids ?? offer?.orderIds ?? [],
          restaurantName: offer?.pickupName || navAddress || "Course",
          address: offer?.dropoffAddress || navAddress || "",
          fare: offer?.fare,
          tip: offer?.tip,
          collected:
            offer?.paymentMethod === "cash" && status === "completed"
              ? offer?.fare
              : undefined,
          paymentMethod: offer?.paymentMethod,
          status: status === "active" ? "cancelled" : status,
          endedAt: new Date().toISOString(),
        });
        if (accountRef.current === accountId) setTrips(list);
      } catch (err) {
        logDev("courier-session.archive", err);
      }
      await clearActiveMission(accountId);
      void refreshWallet();
      void refreshTrips();
    },
    [navigation?.address, refreshTrips, refreshWallet, session?.accountId]
  );

  const leaveMissionForCancellation = useCallback(
    async (reason?: string) => {
      const current = missionRef.current;
      // Already left (the poll, a push and a status reply can all report the
      // same cancellation): one alert is enough.
      if (!current) {
        setIncomingOffer(null);
        return;
      }
      await archiveMission(current, "cancelled");
      Alert.alert(
        "Course annulée",
        reason || "La course a été annulée. Vous êtes de nouveau disponible."
      );
      const path = pathnameRef.current;
      if (
        path.includes("/pickup") ||
        path.includes("/dropoff") ||
        path.includes("/offer")
      ) {
        router.replace("/(courier)/home");
      }
    },
    [archiveMission]
  );

  const refreshNavigation = useCallback(
    async (to?: "restaurant" | "client"): Promise<NavigationPoint | null> => {
      const current = missionRef.current;
      if (!current?.id) return null;
      if (isLocalTestMission(current)) {
        const target = to ?? "restaurant";
        const offer = offerRef.current;
        const localNav: NavigationPoint = {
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
        };
        setNavigation(localNav);
        return localNav;
      }
      const target = to ?? "restaurant";
      const [navResult, plan] = await Promise.all([
        getMissionNavigation(current.id, to).then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, error })
        ),
        getMissionRoutePlan(current.id).catch(() => null),
      ]);
      if (plan) setRoutePlan(plan);
      // The mission may have ended while the request was in flight.
      if (missionRef.current?.id !== current.id) return null;
      if (navResult.ok) {
        navGoneStrikes.current = 0;
        setNavigation(navResult.value);
        // A destination without a usable route is not a success for guidance.
        setNavigationError(
          navResult.value.route
            ? null
            : {
                code: "route_missing",
                message: "Itinéraire indisponible pour le moment.",
                retriable: true,
              }
        );
        return navResult.value;
      }
      const failure = navResult.error;
      if (failure instanceof ApiError) {
        const status = failure.problem.status;
        // 409: finished or cancelled (navigation contract). 403/404: no
        // longer this courier's mission; confirmed by a second answer so one
        // odd reply right after an accept does not end a live mission.
        if (status === 409 || status === 403 || status === 404) {
          navGoneStrikes.current += 1;
          if (status === 409 || navGoneStrikes.current >= 2) {
            void leaveMissionForCancellation(
              status === 409
                ? "Cette course est terminée ou annulée. Vous êtes de nouveau disponible."
                : "Cette course ne vous est plus attribuée."
            );
            return null;
          }
        }
      }
      setNavigationError(describeNavigationError(failure));
      // Keep the last good route only when it still points at the same stop.
      // The backend sends no straight-line fallback and we do not invent one.
      setNavigation((previous) =>
        previous && previous.target === target ? previous : null
      );
      return null;
    },
    [leaveMissionForCancellation]
  );

  const presentOffer = useCallback((offer: IncomingOffer) => {
    if (hasActiveMission(missionRef.current)) return;
    // An accept in flight decides; a replayed or late push must not show an
    // offer that has already run out.
    if (acceptInFlight.current) return;
    if (offer.expiresAt && Date.parse(offer.expiresAt) <= Date.now()) return;
    setIncomingOffer(offer);
    // TTS is owned by offer.tsx to avoid double-speak.
    const path = pathnameRef.current;
    if (
      path.includes("/offer") ||
      path.includes("/pickup") ||
      path.includes("/dropoff")
    ) {
      return;
    }
    queueMicrotask(() => {
      if (hasActiveMission(missionRef.current)) return;
      router.push("/(courier)/offer");
    });
  }, []);

  const handlePush = useCallback(
    (
      data: Record<string, unknown> | null,
      notice?: { title?: string | null; body?: string | null },
      opts?: { tapped?: boolean }
    ) => {
      if (!onlineRef.current && !(__DEV__ && isCourierApp)) return;
      const classified = classifyCourierPush(data);
      if (classified.kind === "message") {
        // Only a tap opens the chat; `navigate` reuses it if it is already open.
        if (shouldOpenChat(classified, opts?.tapped === true, missionRef.current)) {
          router.navigate("/(courier)/chat");
        }
        return;
      }
      if (classified.kind === "offer" && classified.offer) {
        presentOffer(classified.offer);
        return;
      }
      if (classified.kind === "offer_gone") {
        const live = missionRef.current;
        if (hasActiveMission(live)) {
          // The wave of an accepted offer closes (expired, taken) once the
          // mission exists: that says nothing about the mission. A
          // cancellation is checked with the server, which answers 409 when
          // the mission is really over.
          if (classified.goneReason === "cancelled" && live) {
            void refreshNavigation(
              pickupStatuses(live.status) ? "restaurant" : "client"
            );
          }
          return;
        }
        if (
          classified.offerId &&
          offerRef.current &&
          offerRef.current.id !== classified.offerId
        ) {
          return;
        }
        if (acceptInFlight.current) return;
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
            notice.body || "Votre classement n’est pas affecté."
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
  const leaveRef = useRef(leaveMissionForCancellation);
  leaveRef.current = leaveMissionForCancellation;
  const archiveRef = useRef(archiveMission);
  archiveRef.current = archiveMission;
  const refreshNavRef = useRef(refreshNavigation);
  refreshNavRef.current = refreshNavigation;
  const handlePushRef = useRef(handlePush);
  handlePushRef.current = handlePush;
  const presentOfferRef = useRef(presentOffer);
  presentOfferRef.current = presentOffer;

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
    const restoringFor = session.accountId;
    const resumeShift = (startedAt: number) => {
      if (accountRef.current !== restoringFor) return;
      setOnline(true);
      shiftStartedAtRef.current = startedAt;
      setShiftStartedAt(startedAt);
      void startCourierBackgroundLocation().catch((err) => logDev("courier-session", err));
    };
    // The phone resumed from its own storage; the server may have closed the
    // shift meanwhile (positions stopped). Ask it, and only go offline on a
    // clear "no shift" answer with no mission running. A failed request, an
    // older backend or a shift that changed meanwhile keep the local state.
    const reconcileWithServer = async (startedAt: number) => {
      let server: Awaited<ReturnType<typeof getCourierShift>>;
      try {
        server = await getCourierShift();
      } catch (err) {
        logDev("courier-session", err);
        return;
      }
      const stillSame = () =>
        accountRef.current === restoringFor &&
        shiftStartedAtRef.current === startedAt;
      if (!stillSame()) return;
      let missionRunning = hasActiveMission(missionRef.current);
      if (!missionRunning && server === null) {
        const local = await loadActiveMission(restoringFor).catch(() => null);
        missionRunning = !!local && !terminalMission(local.mission.status);
      }
      if (!stillSame()) return;
      const verdict = shiftReconcileVerdict({
        server,
        missionRunning,
        localTestMode: __DEV__ && isCourierApp,
      });
      if (verdict === "keep") return;
      onlineRef.current = false;
      shiftStartedAtRef.current = null;
      setOnline(false);
      setShiftStartedAt(null);
      setIncomingOffer(null);
      await stopCourierBackgroundLocation().catch((err) => logDev("courier-session", err));
      await clearShiftOpen(restoringFor).catch((err) => logDev("courier-session", err));
    };
    void loadShiftForRestore(restoringFor).then(async (restore) => {
      if (restore.kind === "none") return;
      if (restore.kind === "resume") {
        resumeShift(restore.startedAt);
        void reconcileWithServer(restore.startedAt);
        return;
      }
      // The app was silent for too long: the courier is offline, not online
      // since yesterday. A mission still running keeps the phone working.
      const local = await loadActiveMission(restoringFor).catch(() => null);
      if (local && !terminalMission(local.mission.status)) {
        resumeShift(restore.startedAt);
        return;
      }
      await stopCourierBackgroundLocation();
      await clearShiftOpen(restoringFor).catch((err) => logDev("courier-session", err));
      await closeCourierShift().catch((err) => logDev("courier-session", err));
    });
    void loadActiveMission(restoringFor).then(async (local) => {
      if (accountRef.current !== restoringFor) return;
      let stored = local;
      if (!stored) {
        // Nothing on the phone (reinstall, cleared storage): ask the server
        // whether a mission is still running for this courier.
        const remote = await getActiveCourierMission().catch((err) => {
          logDev("courier-session", err);
          return undefined;
        });
        if (!remote || accountRef.current !== restoringFor) return;
        stored = { mission: remote, offer: null };
        void saveActiveMission(restoringFor, remote, null);
      }
      // Never resurrect a mission the courier has finished or left meanwhile.
      if (archivedMissionId.current === stored.mission.id) return;
      if (missionRef.current) return;
      setMission(stored.mission);
      missionRef.current = stored.mission;
      if (stored.offer) {
        setIncomingOffer(stored.offer);
        offerRef.current = stored.offer;
      }
      const proofFor = stored.meta?.deliveryProofFor ?? null;
      deliveryProofRef.current = proofFor;
      setDeliveryProofFor(proofFor);
      if (terminalMission(stored.mission.status)) return;
      if (__DEV__ && isLocalTestMission(stored.mission)) {
        console.warn(
          "[courier] Restored local TEST-* mission — not a production API mission."
        );
      }
      try {
        const to = pickupStatuses(stored.mission.status)
          ? "restaurant"
          : "client";
        await refreshNavigation(to);
      } catch {
        // Navigation may be unavailable offline; still resume the screen.
      }
      const href = resolveCourierRoute(stored.mission);
      const path = pathnameRef.current || "";
      if (
        href !== "/(courier)/home" &&
        !path.includes("/pickup") &&
        !path.includes("/dropoff") &&
        !path.includes("/auth") &&
        !path.includes("/onboarding") &&
        !path.includes("/kyc")
      ) {
        queueMicrotask(() => {
          router.replace(href);
        });
      }
    });
  }, [refreshAll, refreshNavigation, session?.accountId, session?.role]);

  useEffect(() => {
    if (session?.role !== "courier") return;
    ensureNotificationHandler();
    // Listeners go through refs: they are registered once per role, not again
    // each time a callback changes (which also replayed the launch tap).
    const handleResponse = (n: Notifications.NotificationResponse) => {
      const id = n.notification.request.identifier;
      if (id) {
        if (handledResponseIds.current.has(id)) return;
        handledResponseIds.current.add(id);
      }
      handlePushRef.current(
        notificationData(n.notification.request.content),
        {
          title: n.notification.request.content.title,
          body: n.notification.request.content.body,
        },
        { tapped: true }
      );
      // Push may be incomplete — immediately re-check the offers inbox.
      if (onlineRef.current && !hasActiveMission(missionRef.current)) {
        void listCourierOffers()
          .then((page) => {
            const now = Date.now();
            const next = (page.items ?? [])
              .map((item) =>
                offerFromPushData(item as unknown as Record<string, unknown>)
              )
              .find((offer) => {
                if (!offer) return false;
                if (!offer.expiresAt) return true;
                return Date.parse(offer.expiresAt) > now;
              });
            if (next) presentOfferRef.current(next);
          })
          .catch((err) => logDev("courier-session", err));
      }
    };
    const received = Notifications.addNotificationReceivedListener((n) => {
      handlePushRef.current(notificationData(n.request.content), {
        title: n.request.content.title,
        body: n.request.content.body,
      });
    });
    const response =
      Notifications.addNotificationResponseReceivedListener(handleResponse);
    // The tap that opened the app: handled once, through the same dedupe as
    // the listener (both can deliver it).
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) handleResponse(last);
      })
      .catch((err) => logDev("courier-session", err));
    return () => {
      received.remove();
      response.remove();
    };
  }, [session?.role]);

  useEffect(() => {
    if (session?.role !== "courier" || !__DEV__) {
      setAvailableOrders([]);
      return;
    }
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

  // Push fallback: poll GET /v1/courier/offers while online + foreground.
  useEffect(() => {
    if (!online || session?.role !== "courier") return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const pollOffers = async () => {
      if (missionRef.current) return;
      // The poll is a fallback for push: nothing to ask while off screen.
      if (AppState.currentState !== "active") return;
      try {
        const page = await listCourierOffers();
        if (cancelled) return;
        const now = Date.now();
        const fresh = (page.items ?? [])
          .map((item) =>
            offerFromPushData(item as unknown as Record<string, unknown>)
          )
          .filter((offer): offer is IncomingOffer => {
            if (!offer) return false;
            if (!offer.expiresAt) return true;
            return Date.parse(offer.expiresAt) > now;
          });
        if (!fresh.length) return;
        const current = offerRef.current;
        const next = fresh[0];
        if (!current || current.id !== next.id) {
          presentOffer(next);
        }
      } catch {
        // 401 handled by client refresh; empty/network → retry next tick.
      }
    };

    const start = () => {
      void pollOffers();
      if (timer) clearInterval(timer);
      timer = setInterval(() => void pollOffers(), OFFER_POLL_MS);
    };

    start();
    const onAppState = (state: AppStateStatus) => {
      if (state === "active") start();
    };
    const sub = AppState.addEventListener("change", onAppState);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [online, presentOffer, session?.role]);

  // Detect the end of a live mission decided elsewhere (client cancellation,
  // failure, completion by operations), on a timer and on return to the app.
  useEffect(() => {
    if (!mission || isLocalTestMission(mission) || session?.role !== "courier") {
      return;
    }
    if (!hasActiveMission(mission)) return;
    let cancelled = false;
    let busy = false;
    let orderReadable = true;
    let ticks = 0;
    let goneStrikes = 0;
    const missionId = mission.id;
    const orderId = mission.order_ids?.[0];

    const probeNavigation = () => {
      const live = missionRef.current;
      if (!live || live.id !== missionId) return Promise.resolve(null);
      return refreshNavRef.current(
        pickupStatuses(live.status) ? "restaurant" : "client"
      );
    };

    // Is the mission still the courier's? The active-mission route answers
    // that without computing a route, which the navigation does on every call.
    const probeAlive = async () => {
      let verdict;
      try {
        verdict = missionAliveVerdict(await getActiveCourierMission(), missionId);
      } catch (err) {
        logDev("courier-session.alive", err);
        return;
      }
      if (cancelled || missionRef.current?.id !== missionId) return;
      if (verdict === "unknown") {
        // Backend without the route: ask the navigation, as before.
        await probeNavigation();
        return;
      }
      if (verdict === "alive") {
        goneStrikes = 0;
        return;
      }
      // Two answers in a row: one odd reply right after an accept must not
      // end a live mission.
      goneStrikes += 1;
      if (goneStrikes >= 2) {
        await leaveRef.current(
          "Cette course est terminée ou annulée. Vous êtes de nouveau disponible."
        );
      }
    };

    const tick = async () => {
      if (busy || cancelled) return;
      // Off screen the push tells us, and coming back runs a tick at once.
      if (AppState.currentState !== "active") return;
      busy = true;
      try {
        if (!orderId || !orderReadable) {
          // About every 30 s, and at once while a "gone" answer is unconfirmed.
          if (ticks++ % 4 === 0 || goneStrikes > 0) await probeAlive();
          return;
        }
        const order = await getOrder(orderId);
        if (cancelled || missionRef.current?.id !== missionId) return;
        if (order.status === "CANCELLED" || order.status === "DELIVERY_FAILED") {
          await leaveRef.current(
            order.status === "CANCELLED"
              ? "Le client a annulé la commande."
              : "La livraison a échoué."
          );
        } else if (order.status === "DELIVERED") {
          const live = missionRef.current;
          if (live) {
            await archiveRef.current({ ...live, status: "completed" }, "completed");
            if (/\/(pickup|dropoff|offer)/.test(pathnameRef.current)) {
              router.replace("/(courier)/home");
            }
          }
        }
      } catch (err) {
        // The order detail may be reserved to the customer: watch the
        // mission through its navigation instead. Other errors are transient.
        if (
          err instanceof ApiError &&
          (err.problem.status === 403 || err.problem.status === 404)
        ) {
          orderReadable = false;
          ticks = 0;
        }
      } finally {
        busy = false;
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 8_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void tick();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      sub.remove();
    };
    // Re-arm per mission, not per status change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mission?.id, session?.role]);

  const applyMapFix = useCallback((pos: Location.LocationObject) => {
    const now = Date.now();
    const heading = pos.coords.heading;
    const candidate: GpsFix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      heading: heading != null && heading >= 0 ? heading : undefined,
      speed: pos.coords.speed,
      ts: pos.timestamp || now,
    };
    if (!isUsableGpsFix(candidate, lastAcceptedFix.current)) return null;
    lastAcceptedFix.current = candidate;
    const next: Coords = {
      lat: candidate.lat,
      lng: candidate.lng,
      heading: candidate.heading ?? undefined,
      ts: candidate.ts,
      accuracy: candidate.accuracy ?? undefined,
      speed:
        candidate.speed != null && candidate.speed >= 0 ? candidate.speed : undefined,
    };
    coordsRef.current = next;
    setCoords(next);
    return next;
  }, []);

  const flushPing = useCallback(
    async (pos: Location.LocationObject) => {
      const mapFix = applyMapFix(pos);
      const now = Date.now();
      if (now - lastPingAt.current < PING_MIN_INTERVAL_MS) return;
      lastPingAt.current = now;

      const testPin = __DEV__ && isCourierApp;
      if (testPin) {
        console.warn(
          "[courier] DEV GPS pin active — /v2/pings use TEST_DISPATCH_COORDS, not device GPS."
        );
      }
      const pingLat = testPin
        ? TEST_DISPATCH_COORDS.lat
        : mapFix?.lat ?? pos.coords.latitude;
      const pingLng = testPin
        ? TEST_DISPATCH_COORDS.lng
        : mapFix?.lng ?? pos.coords.longitude;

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
      let battery: { level: number; is_charging?: boolean } | undefined;
      try {
        const level = await Battery.getBatteryLevelAsync();
        if (level >= 0) {
          const state = await Battery.getBatteryStateAsync();
          battery = {
            level: Math.min(1, Math.max(0, level)),
            is_charging:
              state === Battery.BatteryState.CHARGING ||
              state === Battery.BatteryState.FULL,
          };
        }
      } catch {
        // optional
      }
      pendingPings.current.push({
        uuid: newIdempotencyKey(),
        timestamp: new Date(pos.timestamp || now).toISOString(),
        is_moving: (pos.coords.speed ?? 0) > 0.8,
        event: "motionchange",
        coords: {
          latitude: pingLat,
          longitude: pingLng,
          accuracy: pos.coords.accuracy ?? undefined,
          speed: pos.coords.speed ?? undefined,
          heading: pos.coords.heading ?? undefined,
          altitude: pos.coords.altitude ?? undefined,
        },
        battery,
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
    },
    [applyMapFix]
  );

  useEffect(() => {
    if (!online || session?.role !== "courier") return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted" || cancelled) {
        if (!cancelled && status !== "granted") {
          Alert.alert(
            "GPS requis",
            "Activez la localisation pour recevoir des courses et naviguer.",
            [
              { text: "Plus tard", style: "cancel" },
              {
                text: "Réglages",
                onPress: () => {
                  void Linking.openSettings().catch(() => {});
                },
              },
            ]
          );
        }
        return;
      }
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
          timeInterval: MAP_WATCH_INTERVAL_MS,
          distanceInterval: MAP_WATCH_DISTANCE_M,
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
        void startCourierBackgroundLocation().catch((err) => logDev("courier-session", err));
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
    if (hasActiveMission(missionRef.current)) {
      throw new ApiError({
        status: 409,
        code: "mission_active",
        userMessage: "Terminez la course en cours avant de passer hors ligne.",
        raw: {},
      });
    }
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
      await stopCourierBackgroundLocation();
      setOnline(false);
      setShiftStartedAt(null);
      setIncomingOffer(null);
      if (session?.accountId) await clearShiftOpen(session.accountId);
    } finally {
      setShiftBusy(false);
    }
  }, [session?.accountId]);

  // Proof of life while online. It keeps ticking in the background as long as
  // the app runs, and stops with the app: a reopen soon after a kill resumes
  // the shift, a reopen hours later starts offline.
  useEffect(() => {
    const accountId = session?.accountId;
    if (!online || session?.role !== "courier" || !accountId) return;
    void touchShiftSeen(accountId);
    const timer = setInterval(
      () => void touchShiftSeen(accountId),
      SHIFT_HEARTBEAT_MS
    );
    return () => clearInterval(timer);
  }, [online, session?.accountId, session?.role]);

  useEffect(() => {
    if (!online || session?.role !== "courier") return;
    const timer = setInterval(() => {
      void getCourierRest()
        .then(setRest)
        .catch((err) => logDev("courier-session", err));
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
      archivedMissionId.current = null;
      await persistMission(next, offer ?? offerRef.current);
      if (isLocalTestMission(next)) {
        publishMissionProgress(next, offer ?? offerRef.current);
      }
      try {
        await refreshNavigation("restaurant");
      } catch {
        // test missions may have no navigation yet
      }
      router.replace(resolveCourierRoute(next));
    },
    [persistMission, refreshNavigation]
  );

  const claimAvailableOrder = useCallback(
    async (order: RestaurantOrder) => {
      if (acceptInFlight.current || hasActiveMission(missionRef.current)) return;
      acceptInFlight.current = true;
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

        let waveFailure: unknown = null;
        try {
          const wave = await dispatchUntilOffered(order.id);
          const picked = wave.offers[0];
          if (picked) {
            const offer = incomingFromDispatchOffer(picked, order.id);
            offer.pickupName = order.restaurant_id || offer.pickupName;
            Object.assign(offer, payFields(order));
            setIncomingOffer(offer);
            offerRef.current = offer;
            const raw = await runIntent(
              intents,
              `accept:${picked.id}`,
              null,
              ({ key }) => respondToOffer(picked.id, true, undefined, key)
            );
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
        } catch (err) {
          waveFailure = err;
          logDev("courier-session", err);
          // The offer shown for this claim is gone (taken, expired, refused).
          if (!hasActiveMission(missionRef.current)) {
            setIncomingOffer(null);
            offerRef.current = null;
          }
        }

        if (!__DEV__) {
          // A release build never invents a mission. Either the dispatch
          // answered without an offer (the hint says why) or it failed and
          // the courier is told so.
          if (waveFailure) {
            throw waveFailure instanceof ApiError
              ? waveFailure
              : new ApiError({
                  status: 0,
                  code: "dispatch_unavailable",
                  userMessage:
                    "Impossible de prendre cette commande pour le moment. Réessayez.",
                  raw: {},
                });
          }
          return;
        }

        console.warn(
          "[courier] Falling back to local TEST-* mission — API path unavailable. Development builds only."
        );
        const resto = restaurants.find((item) => item.id === order.restaurant_id);
        await attachMission(
          {
            id: localTestMissionId(order.id),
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
        acceptInFlight.current = false;
        setActionBusy(false);
      }
    },
    [attachMission, intents, restaurants]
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
    // A second tap, or the countdown, while the first accept is in flight.
    if (acceptInFlight.current) return;
    acceptInFlight.current = true;
    setActionBusy(true);
    try {
      const raw = await runIntent(intents, `accept:${offer.id}`, null, ({ key }) =>
        respondToOffer(offer.id, true, undefined, key)
      );
      if (
        raw &&
        typeof raw === "object" &&
        "status" in raw &&
        (raw as { status?: string }).status === "refused"
      ) {
        throw new ApiError({
          status: 409,
          code: "offer_taken",
          userMessage: "Cette course vient d’être prise.",
          raw: {},
        });
      }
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
          userMessage: "Cette course vient d’être prise.",
          raw: {},
        });
      }
      // Keep offer labels for pickup/dropoff UI; do not clear before navigation
      // (avoids offer.tsx racing back to home).
      archivedMissionId.current = null;
      setMission(next);
      missionRef.current = next;
      await persistMission(next, offer);
      await refreshNavigation("restaurant");
      router.replace(resolveCourierRoute(next));
    } catch (err) {
      if (err instanceof ApiError) {
        const code = err.problem.code;
        if (code === "offer_taken") {
          err.problem.userMessage =
            err.problem.userMessage || "Cette course vient d’être prise.";
        } else if (code === "offer_expired") {
          err.problem.userMessage =
            err.problem.userMessage || "Cette course n’est plus disponible.";
        } else if (code === "invalid_decision") {
          err.problem.userMessage =
            "Impossible d’enregistrer votre décision. Réessayez.";
        }
      }
      throw err;
    } finally {
      acceptInFlight.current = false;
      setActionBusy(false);
    }
  }, [intents, persistMission, refreshNavigation]);

  const refuseOffer = useCallback(async (reason?: string) => {
    // The countdown can run out while the courier's accept is in flight: the
    // accept decides, never a refusal sent behind it.
    if (acceptInFlight.current || hasActiveMission(missionRef.current)) return;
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
    if (hasActiveMission(missionRef.current)) return;
    setIncomingOffer(null);
  }, []);

  /** Applies a mission snapshot from the server. Null once the mission ended. */
  const applyMissionSnapshot = useCallback(
    async (next: Mission): Promise<Mission | null> => {
      if (next.status === "cancelled") {
        await leaveMissionForCancellation(
          "La course a été annulée. Vous êtes de nouveau disponible."
        );
        return null;
      }
      // A late response must not roll the mission back to an older step.
      const latest = missionRef.current;
      if (latest && latest.id === next.id && isStaleSnapshot(latest.status, next.status)) {
        return latest;
      }
      setMission(next);
      missionRef.current = next;
      if (terminalMission(next.status)) {
        await archiveMission(next, next.status === "completed" ? "completed" : "failed");
        return next;
      }
      await persistMission(next);
      return next;
    },
    [archiveMission, leaveMissionForCancellation, persistMission]
  );

  const advanceMission = useCallback(
    async (
      status: MissionStatus,
      extra?: { orderId?: string; reason?: string; cashReceived?: number }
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
      // Steps the server requires on the way (a departure that was never
      // recorded, near_client before at_client). Never a skipped action, never
      // a move back, nothing on a finished mission.
      const path = requestPath(current.status, status);
      if (!path) {
        throw new ApiError({
          status: 409,
          code: "transition_forbidden",
          userMessage: "Cette étape n’est pas encore possible.",
          raw: { from: current.status, to: status },
        });
      }
      setActionBusy(true);
      try {
        if (isLocalTestMission(current)) {
          const next: Mission = { ...current, status };
          setMission(next);
          missionRef.current = next;
          if (terminalMission(next.status)) {
            await archiveMission(
              next,
              next.status === "completed"
                ? "completed"
                : next.status === "cancelled"
                  ? "cancelled"
                  : "failed"
            );
          } else {
            await persistMission(next);
          }
          await publishMissionProgress(next, offerRef.current);
          return next;
        }
        let last: Mission = current;
        for (const step of path) {
          const live = missionRef.current;
          if (!live || live.id !== current.id) return last;
          if (live.status === step) {
            last = live;
            continue;
          }
          const body = {
            status: step,
            order_id: extra?.orderId ?? primaryOrderId(),
            reason: step === status ? extra?.reason : undefined,
            lat: liveCoords.lat,
            lng: liveCoords.lng,
            // Only on the closing step, and only when the order is paid in cash.
            cash_received:
              step === status && step === "completed"
                ? extra?.cashReceived
                : undefined,
          };
          // Same key and same body on a retry after a timeout: the server
          // replays its answer instead of answering 409. The amount is part of
          // the action: a corrected amount is a new request, not a replay.
          const next = await runIntent(
            intents,
            `status:${current.id}:${step}${
              body.cash_received !== undefined ? `:cash${body.cash_received}` : ""
            }`,
            body,
            (intent) => updateMissionStatus(current.id, intent.body, intent.key)
          );
          const applied = await applyMissionSnapshot(next);
          if (!applied) return next;
          last = applied;
          if (terminalMission(applied.status)) return applied;
        }
        return last;
      } finally {
        setActionBusy(false);
      }
    },
    [
      applyMissionSnapshot,
      archiveMission,
      intents,
      liveCoords.lat,
      liveCoords.lng,
      persistMission,
      primaryOrderId,
    ]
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

  /**
   * Completes the mission once the proof is accepted. The server allows
   * `completed` only from `at_client`, so the missing steps are sent first.
   * The mission is archived only when the server answers a terminal status.
   */
  const finishDeliveredMission = useCallback(
    async (orderId: string, cashReceived?: number) => {
      if (!missionRef.current) return;
      await advanceMission("completed", { orderId, cashReceived });
    },
    [advanceMission]
  );

  /** Remembers, also across a kill, that this order's proof is accepted. */
  const markDeliveryProof = useCallback(
    async (proofFor: string) => {
      deliveryProofRef.current = proofFor;
      setDeliveryProofFor(proofFor);
      const live = missionRef.current;
      if (live) await persistMission(live);
    },
    [persistMission]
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
      const clean = code.trim().toUpperCase();
      setActionBusy(true);
      try {
        await runIntent(
          intents,
          `pickup-proof:${current.id}:${orderId}:${clean}`,
          { mission_id: current.id, code: clean },
          (intent) => submitPickupProof(orderId, intent.body, intent.key)
        );
      } finally {
        setActionBusy(false);
      }
    },
    [intents, primaryOrderId]
  );

  const submitDeliveryCode = useCallback(
    async (code: string, cashReceived?: number) => {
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
        const proofFor = `${current.id}:${orderId}`;
        // The client's code is consumed once: after an accepted proof, a
        // failed completion is retried without sending the code again.
        if (deliveryProofRef.current !== proofFor) {
          const clean = code.trim().toUpperCase();
          await runIntent(
            intents,
            `delivery-proof:${proofFor}:code:${clean}`,
            {
              mission_id: current.id,
              kind: "code" as const,
              code: clean,
              lat: liveCoords.lat,
              lng: liveCoords.lng,
              captured_at: new Date().toISOString(),
            },
            (intent) => submitDeliveryProof(orderId, intent.body, intent.key)
          );
          await markDeliveryProof(proofFor);
        }
        await finishDeliveredMission(orderId, cashReceived);
      } finally {
        setActionBusy(false);
      }
    },
    [
      archiveMission,
      finishDeliveredMission,
      intents,
      liveCoords.lat,
      liveCoords.lng,
      markDeliveryProof,
      primaryOrderId,
    ]
  );

  const finishDelivery = useCallback(async (cashReceived?: number) => {
    const current = missionRef.current;
    const orderId = primaryOrderId();
    if (!current || !orderId) return;
    // The proof counts when this phone recorded it, or when the server says the
    // code was already used (reinstall, another phone).
    const serverVerified =
      navigationRef.current?.order_id === orderId &&
      navigationRef.current.handover?.verified === true;
    if (
      deliveryProofRef.current !== `${current.id}:${orderId}` &&
      !serverVerified
    ) {
      throw new ApiError({
        status: 409,
        code: "delivery_code_required",
        userMessage: "Validez d’abord le code ou la photo de remise.",
        raw: {},
      });
    }
    setActionBusy(true);
    try {
      await finishDeliveredMission(orderId, cashReceived);
    } finally {
      setActionBusy(false);
    }
  }, [finishDeliveredMission, primaryOrderId]);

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
          userMessage: "En test, confirmez la remise avec le code client.",
          raw: {},
        });
      }
      setActionBusy(true);
      try {
        const proofFor = `${current.id}:${orderId}`;
        if (deliveryProofRef.current !== proofFor) {
          const uploaded = await runIntent(
            intents,
            `delivery-photo:${proofFor}:${input.fileUri}`,
            input,
            (intent) => uploadDeliveryProofPhoto(orderId, intent.body, intent.key)
          );
          await runIntent(
            intents,
            `delivery-proof:${proofFor}:photo:${uploaded.ref}`,
            {
              mission_id: current.id,
              kind: "photo" as const,
              photo_path: uploaded.ref,
              lat: liveCoords.lat,
              lng: liveCoords.lng,
              captured_at: new Date().toISOString(),
            },
            (intent) => submitDeliveryProof(orderId, intent.body, intent.key)
          );
          await markDeliveryProof(proofFor);
        }
        await finishDeliveredMission(orderId);
      } finally {
        setActionBusy(false);
      }
    },
    [
      finishDeliveredMission,
      intents,
      liveCoords.lat,
      liveCoords.lng,
      markDeliveryProof,
      primaryOrderId,
    ]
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
    if (absentInFlight.current) return;
    absentInFlight.current = true;
    try {
      const live = missionRef.current;
      // The timer starts at the customer's door: record the arrival first if
      // the mission is still approaching (near_client).
      if (live && live.status !== "at_client") {
        await advanceMission("at_client", { orderId });
      }
      if (!isLocalTestMission(missionRef.current)) {
        await runIntent(intents, `absent:${orderId}:start`, null, ({ key }) =>
          reportClientAbsent(orderId, "start", undefined, key)
        );
      }
      setClientAbsentUntil(Date.now() + CLIENT_ABSENT_MS);
    } finally {
      absentInFlight.current = false;
    }
  }, [advanceMission, intents, primaryOrderId]);

  const failClientAbsent = useCallback(async () => {
    const orderId = primaryOrderId();
    const current = missionRef.current;
    if (!orderId || absentInFlight.current) return;
    absentInFlight.current = true;
    try {
      if (!isLocalTestMission(current)) {
        await runIntent(intents, `absent:${orderId}:fail`, null, ({ key }) =>
          reportClientAbsent(orderId, "fail", undefined, key)
        );
      }
      if (current) {
        await archiveMission({ ...current, status: "failed" }, "failed");
      }
    } finally {
      absentInFlight.current = false;
    }
  }, [archiveMission, intents, primaryOrderId]);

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
      const balance = cash?.cash_balance;
      if (
        !Number.isSafeInteger(amount) ||
        amount < 1 ||
        (balance != null && amount > balance)
      ) {
        throw new ApiError({
          status: 400,
          code: "invalid_amount",
          userMessage:
            balance != null && amount > balance
              ? "Le montant dépasse les espèces que vous détenez."
              : "Saisissez un montant entier supérieur à 0.",
          raw: {},
        });
      }
      const currency = earnings?.currency || "XAF";
      // A retry of the same declaration after a timeout reuses its key: the
      // server must not record the cash twice.
      await runIntent(intents, `remit:${currency}:${amount}`, null, ({ key }) =>
        declareCashRemittance(amount, currency, key)
      );
      await refreshWallet();
    },
    [cash?.cash_balance, earnings?.currency, intents, refreshWallet]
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
      "Aucun point de destination pour le moment. Acceptez une course pour ouvrir l’itinéraire."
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
      serverActiveTrips,
      dispatchHint,
      mission,
      navigation,
      navigationError,
      routePlan,
      coords: liveCoords,
      liveFix: coords,
      trips,
      clientAbsentUntil,
      safetyAlert,
      actionBusy,
      deliveryProofSent:
        !!mission &&
        !!deliveryProofFor &&
        deliveryProofFor.startsWith(`${mission.id}:`),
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
      finishDelivery,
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
      serverActiveTrips,
      claimAvailableOrder,
      actionBusy,
      advanceMission,
      cash,
      clientAbsentUntil,
      completeActiveStop,
      declareRemittance,
      deliveryProofFor,
      dismissOffer,
      earnings,
      finishDelivery,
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
      coords,
      mission,
      navigation,
      navigationError,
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
