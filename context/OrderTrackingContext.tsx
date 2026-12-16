import { mergeOrderPatch, shouldApplyStatus } from "@/lib/checkout/statusGuard";
import { foregroundInterval } from "@/lib/foregroundInterval";
import { logDev } from "@/lib/logDev";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import { useAuth } from "@/context/AuthContext";
import {
  getCourierPosition,
  getDeliveryCode,
  getOrder,
  getOrderEta,
  getOrderTracking,
  listOrders,
  type CourierPosition,
  type DeliveryCode,
  type Order,
  type OrderStatus,
  type PaymentMethodKind,
  type TrackingResponse,
} from "@/lib/api/orders";
import { ApiError, apiBaseUrl } from "@/lib/api/client";
import { indexRoute, parseEtaRoute, type EtaBase, type RouteShape } from "@/lib/map/liveTrack";
import {
  canShowDeliveryCode,
  courierAssignmentHint,
  isActiveOrderStatus,
  isLiveTrackingStatus,
  isTerminalStatus,
  orderEtaMinutes,
  orderProgressStep,
  orderStatusLabel,
  orderStatusRank,
  ORDER_PROGRESS_STEPS,
  shortOrderNumber,
} from "@/lib/orderStatus";
import {
  clientPushKey,
  parseClientPush,
  type ClientPush,
} from "@/lib/notifications/clientPush";
import { fetchTestInbox, publishTestInbox } from "@/lib/api/testInbox";
import {
  loadLastOrderId,
  saveLastOrderId,
  saveOrderSnapshot,
  type OrderLineSnapshot,
} from "@/lib/orderSnapshot";
import {
  canUseNativeLiveActivity,
  startOrderLiveActivity,
  stopOrderLiveActivity,
  updateOrderLiveActivity,
  type OrderLiveState,
} from "@/lib/orderLiveActivity";

function testDeliveryCode(orderId: string) {
  const raw = orderId
    .replace(/[^A-Z0-9]/gi, "")
    .toUpperCase()
    .replace(/[01IO]/g, "2");
  return `${raw}QS26`.slice(0, 4);
}

async function applyTestOverlay(order: Order): Promise<{
  order: Order;
  tracking?: TrackingResponse;
  position?: CourierPosition;
  code?: DeliveryCode;
}> {
  if (!__DEV__) return { order };
  const overlay = (await fetchTestInbox()).find((item) => item.id === order.id);
  if (
    !overlay ||
    orderStatusRank(overlay.status) <= orderStatusRank(order.status)
  ) {
    return { order };
  }
  const status = overlay.status as OrderStatus;
  const live =
    orderStatusRank(status) >= orderStatusRank("COURIER_ASSIGNED") &&
    !isTerminalStatus(status);
  return {
    order: { ...order, status },
    tracking: {
      order_id: order.id,
      status,
      live,
      courier_name: "Livreur test",
      message: courierAssignmentHint(status),
    },
    position:
      live &&
      typeof overlay.courier_lat === "number" &&
      typeof overlay.courier_lng === "number"
        ? {
            lat: overlay.courier_lat,
            lng: overlay.courier_lng,
            ts: overlay.courier_ts ?? 0,
          }
        : undefined,
    code: canShowDeliveryCode(status)
      ? {
          order_id: order.id,
          code: testDeliveryCode(order.id),
          expires_at: new Date(Date.now() + 3_600_000).toISOString(),
        }
      : undefined,
  };
}

export type TrackingPhase = {
  status: string;
  progressStep: number;
  etaMinutes: number;
};

export type ConfirmedOrderItem = OrderLineSnapshot;

/** State of the live position stream; `idle` outside live tracking states. */
export type TrackingLink = "idle" | "live" | "reconnecting";

export type ConfirmedOrder = {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  restaurantId: string;
  restaurantName: string;
  items: ConfirmedOrderItem[];
  subtotal: number;
  deliveryFee: number;
  serviceFee: number;
  discount: number;
  tip: number;
  total: number;
  address: string;
  addressDetail: string;
  paymentLabel: string;
  paymentMethod: PaymentMethodKind;
  deliveryLabel: string;
  etaMin: number;
  etaMax: number;
  placedAt: number;
  redirectUrl?: string;
  rated?: boolean;
};

export type EtaDetail = {
  /** Tracé restant calculé par le serveur ; `null` s'il n'en a pas fourni. */
  route: RouteShape | null;
  /** Base du décompte, `null` quand le serveur n'a donné aucune durée. */
  base: EtaBase | null;
};

type OrderTrackingContextValue = {
  active: boolean;
  phase: TrackingPhase;
  totalSteps: number;
  lastOrder: ConfirmedOrder | null;
  order: Order | null;
  tracking: TrackingResponse | null;
  courierPosition: CourierPosition | null;
  deliveryCode: DeliveryCode | null;
  /** Le code a expiré : le client peut en demander un nouveau. */
  deliveryCodeExpired: boolean;
  /** Reprend un code régénéré sans attendre la prochaine relève. */
  adoptDeliveryCode: (code: DeliveryCode) => void;
  etaLabel: string | null;
  etaAttribution: string | null;
  /** Dernière relève de l'ETA : tracé restant et base du décompte. `null` sans relève. */
  etaDetail: EtaDetail | null;
  trackingLink: TrackingLink;
  usingNativeIsland: boolean;
  confirmOrder: (order: ConfirmedOrder) => void;
  /** `orderId` : ne touche la dernière commande que si c'est bien elle. */
  patchLastOrder: (patch: Partial<ConfirmedOrder>, orderId?: string) => void;
  startTracking: (orderId?: string) => void;
  completeTracking: () => void;
  refreshOrder: () => Promise<Order | null>;
};

const OrderTrackingContext = createContext<OrderTrackingContextValue | null>(
  null
);

const openedClientPushes = new Set<string>();
let clientNotificationHandlerReady = false;

function ensureClientNotificationHandler() {
  if (clientNotificationHandlerReady) return;
  clientNotificationHandlerReady = true;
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

function pushFromNotification(
  notification: Notifications.Notification
): ClientPush | null {
  return parseClientPush(notification.request.content.data, {
    title: notification.request.content.title,
    body: notification.request.content.body,
  });
}

function isFreshNotification(date: number | undefined) {
  if (date == null || !Number.isFinite(date)) return true;
  const ms = date < 1e12 ? date * 1000 : date;
  return Date.now() - ms < 2 * 60 * 1000;
}

function buildLiveState(phase: TrackingPhase): OrderLiveState {
  return {
    title: "Quick Serve",
    subtitle: `${phase.status}`,
    etaEndsAt: Date.now() + phase.etaMinutes * 60 * 1000,
    progress: phase.progressStep / ORDER_PROGRESS_STEPS,
  };
}

function phaseFromStatus(status: OrderStatus): TrackingPhase {
  return {
    status: orderStatusLabel(status),
    progressStep: orderProgressStep(status),
    etaMinutes: orderEtaMinutes(status),
  };
}

function confirmedFromOrder(
  next: Order,
  prev?: ConfirmedOrder | null
): ConfirmedOrder {
  const same = prev?.orderId === next.id;
  return {
    orderId: next.id,
    orderNumber: same && prev ? prev.orderNumber : shortOrderNumber(next.id),
    status: next.status,
    restaurantId: next.restaurant_id,
    restaurantName:
      next.restaurant_name || (same ? prev?.restaurantName : undefined) || "Restaurant",
    items: same && prev ? prev.items : [],
    subtotal: next.items_net,
    deliveryFee: next.delivery_fee,
    serviceFee: next.service_fee,
    discount: next.promo_discount,
    tip: next.tip,
    total: next.total_charged,
    address: next.dropoff_address || (same ? prev?.address : "") || "",
    addressDetail: same && prev ? prev.addressDetail : next.dropoff_notes || "",
    paymentLabel: same && prev ? prev.paymentLabel : next.payment_method,
    paymentMethod: next.payment_method,
    deliveryLabel:
      same && prev
        ? prev.deliveryLabel
        : next.delivery_mode === "quick_delivery"
          ? "Livraison Express"
          : "Standard",
    etaMin: same && prev ? prev.etaMin : orderEtaMinutes(next.status),
    etaMax: same && prev ? prev.etaMax : orderEtaMinutes(next.status) + 8,
    placedAt: same && prev ? prev.placedAt : Date.parse(next.created_at) || Date.now(),
    redirectUrl: same ? prev?.redirectUrl : undefined,
    rated: next.rated ?? (same ? prev?.rated : false),
  };
}

export function OrderTrackingProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { session, getAccessToken } = useAuth();
  const [active, setActive] = useState(false);
  const [usingNativeIsland, setUsingNativeIsland] = useState(false);
  const [lastOrder, setLastOrder] = useState<ConfirmedOrder | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [tracking, setTracking] = useState<TrackingResponse | null>(null);
  const [courierPosition, setCourierPosition] =
    useState<CourierPosition | null>(null);
  const [deliveryCode, setDeliveryCode] = useState<DeliveryCode | null>(null);
  const [deliveryCodeExpired, setDeliveryCodeExpired] = useState(false);
  const [watchingId, setWatchingId] = useState<string | null>(null);
  const [liveEta, setLiveEta] = useState<number | null>(null);
  const [etaLabel, setEtaLabel] = useState<string | null>(null);
  const [etaAttribution, setEtaAttribution] = useState<string | null>(null);
  const [etaDetail, setEtaDetail] = useState<EtaDetail | null>(null);
  const [trackingLink, setTrackingLink] = useState<TrackingLink>("idle");
  const activityIdRef = useRef<string | null>(null);

  const basePhase = lastOrder || order
    ? phaseFromStatus(lastOrder?.status ?? order?.status ?? "PAID")
    : { status: "Aucune commande", progressStep: 0, etaMinutes: 0 };
  const phase =
    liveEta != null ? { ...basePhase, etaMinutes: liveEta } : basePhase;

  const completeTracking = useCallback(() => {
    const id = activityIdRef.current;
    if (id) {
      stopOrderLiveActivity(id, {
        title: "Quick Serve",
        subtitle: "Commande terminée",
        etaEndsAt: Date.now(),
        progress: 1,
      });
      activityIdRef.current = null;
    }
    setActive(false);
    setUsingNativeIsland(false);
  }, []);

  const startTracking = useCallback((orderId?: string) => {
    const begin = (id: string, status?: OrderStatus) => {
      const accountId = session?.accountId;
      if (accountId) {
        void saveLastOrderId(accountId, id);
      }
      setWatchingId(id);
      setActive(true);

      if (canUseNativeLiveActivity()) {
        const nativeId = startOrderLiveActivity(
          buildLiveState(phaseFromStatus(status ?? lastOrder?.status ?? "PAID"))
        );
        activityIdRef.current = nativeId;
        setUsingNativeIsland(!!nativeId);
      } else {
        activityIdRef.current = null;
        setUsingNativeIsland(false);
      }
    };

    const known = orderId ?? lastOrder?.orderId;
    if (known) {
      begin(known);
      return;
    }

    void (async () => {
      const attach = async (id: string | null) => {
        if (!id) return false;
        try {
          const next = await getOrder(id);
          const overlay = await applyTestOverlay(next);
          if (!isActiveOrderStatus(overlay.order.status) && !isActiveOrderStatus(next.status)) {
            return false;
          }
          setOrder(overlay.order);
          setLastOrder((prev) => confirmedFromOrder(overlay.order, prev));
          if (overlay.tracking) setTracking(overlay.tracking);
          void publishTestInbox([next]);
          begin(overlay.order.id, overlay.order.status);
          return true;
        } catch {
          return false;
        }
      };

      const accountId = session?.accountId;
      const saved = accountId ? await loadLastOrderId(accountId) : null;
      if (await attach(saved)) return;
      if (!session) return;
      try {
        const page = await listOrders({ limit: 20 });
        const active = (page.items ?? []).find((item) =>
          isActiveOrderStatus(item.status)
        );
        if (active?.id) await attach(active.id);
      } catch {
        // stay on empty tracking
      }
    })();
  }, [lastOrder?.orderId, lastOrder?.status, session]);

  const openClientPush = useCallback(
    (push: ClientPush, force: boolean) => {
      if (!push.orderId) return;
      startTracking(push.orderId);
      if (!force && !push.urgent) return;
      const key = clientPushKey(push);
      if (openedClientPushes.has(key)) return;
      openedClientPushes.add(key);
      const id = encodeURIComponent(push.orderId);
      if (push.destination === "order") {
        router.push(`/(customer)/order/${id}`);
        return;
      }
      if (push.destination === "chat") {
        router.navigate(`/(customer)/chat/${id}`);
        return;
      }
      router.push(`/(customer)/tracking?id=${id}`);
    },
    [startTracking]
  );

  useEffect(() => {
    if (session?.role !== "client") return;
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    ensureClientNotificationHandler();

    const follow = (
      notification: Notifications.Notification,
      force: boolean
    ) => {
      const push = pushFromNotification(notification);
      if (push) openClientPush(push, force);
    };

    const received = Notifications.addNotificationReceivedListener((event) => {
      follow(event, false);
    });
    const response = Notifications.addNotificationResponseReceivedListener(
      (event) => {
        follow(event.notification, true);
      }
    );
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (!last || !isFreshNotification(last.notification.date)) return;
        follow(last.notification, true);
      })
      .catch((err) => logDev("order-tracking", err));

    return () => {
      received.remove();
      response.remove();
    };
  }, [openClientPush, session?.role]);

  const confirmOrder = useCallback(
    (placed: ConfirmedOrder) => {
      const confirmed: ConfirmedOrder = {
        ...placed,
        orderNumber: placed.orderNumber || shortOrderNumber(placed.orderId),
      };
      setLastOrder(confirmed);
      setOrder(null);
      setTracking(null);
      setCourierPosition(null);
      setDeliveryCode(null);
      setDeliveryCodeExpired(false);
      setWatchingId(confirmed.orderId);
      const accountId = session?.accountId;
      if (accountId) {
        void saveLastOrderId(accountId, confirmed.orderId);
        void saveOrderSnapshot(accountId, {
          orderId: confirmed.orderId,
          restaurantId: confirmed.restaurantId,
          restaurantName: confirmed.restaurantName,
          items: confirmed.items,
          image: confirmed.items[0]?.image,
        });
      }
      void publishTestInbox([
        {
          id: confirmed.orderId,
          status: confirmed.status,
          restaurant_id: confirmed.restaurantId,
          total_charged: confirmed.total,
          created_at: new Date(confirmed.placedAt).toISOString(),
          dropoff_address: confirmed.address,
          dropoff_notes: confirmed.addressDetail,
          payment_method: confirmed.paymentMethod,
          tip: confirmed.tip,
          delivery_fee: confirmed.deliveryFee,
          items: confirmed.items.map((item) => ({
            name: item.name,
            quantity: item.quantity,
          })),
        },
      ]);
    },
    [session?.accountId]
  );

  const patchLastOrder = useCallback(
    (patch: Partial<ConfirmedOrder>, orderId?: string) => {
      setLastOrder((prev) => mergeOrderPatch(prev, patch, orderId));
    },
    []
  );

  const refreshOrder = useCallback(async () => {
    const id = watchingId ?? lastOrder?.orderId;
    if (!id) return null;
    const next = await getOrder(id);
    const overlay = await applyTestOverlay(next);
    setOrder(overlay.order);
    setLastOrder((prev) => confirmedFromOrder(overlay.order, prev));
    if (overlay.tracking) setTracking(overlay.tracking);
    return overlay.order;
  }, [watchingId, lastOrder?.orderId]);

  useEffect(() => {
    const accountId = session?.accountId;
    if (!accountId) {
      setLastOrder(null);
      setOrder(null);
      setTracking(null);
      setCourierPosition(null);
      setDeliveryCode(null);
      setDeliveryCodeExpired(false);
      setWatchingId(null);
      setActive(false);
      return;
    }
    if (session.role !== "client") return;

    let cancelled = false;
    void (async () => {
      const attach = async (id: string | null) => {
        if (!id) return false;
        try {
          const next = await getOrder(id);
          const overlay = await applyTestOverlay(next);
          if (!isActiveOrderStatus(overlay.order.status) && !isActiveOrderStatus(next.status)) {
            return false;
          }
          if (cancelled) return true;
          setOrder(overlay.order);
          setLastOrder((prev) => confirmedFromOrder(overlay.order, prev));
          if (overlay.tracking) setTracking(overlay.tracking);
          void publishTestInbox([next]);
          return true;
        } catch {
          return false;
        }
      };

      const saved = await loadLastOrderId(accountId);
      if (saved && (await attach(saved))) return;
      try {
        const page = await listOrders({ limit: 20 });
        const active = (page.items ?? []).find((item) =>
          isActiveOrderStatus(item.status)
        );
        if (active?.id) await attach(active.id);
      } catch {
        // no active order
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.accountId, session?.role]);

  // Latest status shown for the watched order (guards against stale replies).
  const shownStatusRef = useRef<{ id: string; status: string } | null>(null);
  useEffect(() => {
    const status = lastOrder?.status ?? order?.status;
    const id = lastOrder?.orderId ?? order?.id;
    if (!id || !status) return;
    const prev = shownStatusRef.current;
    if (!prev || prev.id !== id || shouldApplyStatus(prev.status, status)) {
      shownStatusRef.current = { id, status };
    }
  }, [lastOrder?.orderId, lastOrder?.status, order?.id, order?.status]);

  useEffect(() => {
    if (!watchingId) return;
    let cancelled = false;
    let stopped = false;
    let inFlight = false;
    let stopTimer: (() => void) | null = null;

    const stopPolling = () => {
      stopped = true;
      if (stopTimer) {
        stopTimer();
        stopTimer = null;
      }
    };

    const run = async () => {
      try {
        let next: Order | null = null;
        try {
          next = await getOrder(watchingId);
        } catch {
          next = null;
        }
        if (cancelled) return;
        if (!next) {
          const inbox = await fetchTestInbox();
          const row = inbox.find((item) => item.id === watchingId);
          if (row && isTerminalStatus(row.status)) {
            setLastOrder((prev) =>
              prev && prev.orderId === row.id
                ? { ...prev, status: row.status as OrderStatus }
                : prev
            );
            setDeliveryCode(null);
            setDeliveryCodeExpired(false);
            completeTracking();
            stopPolling();
          }
          return;
        }
        const overlay = await applyTestOverlay(next);
        if (cancelled) return;
        const shown = shownStatusRef.current;
        if (
          shown &&
          shown.id === watchingId &&
          !shouldApplyStatus(shown.status, overlay.order.status)
        ) {
          // Older reply overtaken by a newer one: ignore it.
          return;
        }
        shownStatusRef.current = {
          id: watchingId,
          status: overlay.order.status,
        };
        setOrder(overlay.order);
        setLastOrder((prev) => confirmedFromOrder(overlay.order, prev));
        if (
          orderStatusRank(next.status) >=
          orderStatusRank(overlay.order.status)
        ) {
          void publishTestInbox([next]);
        }
        if (isTerminalStatus(overlay.order.status)) {
          setDeliveryCode(null);
          setDeliveryCodeExpired(false);
        }

        if (overlay.tracking) {
          setTracking(overlay.tracking);
          if (overlay.position) {
            const nextPosition = overlay.position;
            setCourierPosition((prev) =>
              !prev || nextPosition.ts >= prev.ts ? nextPosition : prev
            );
          }
        } else if (!isTerminalStatus(next.status) && next.status !== "DRAFT") {
          try {
            const t = await getOrderTracking(watchingId);
            if (cancelled) return;
            setTracking(t);
            if (t.live && t.courier_id) {
              try {
                const pos = await getCourierPosition(t.courier_id);
                if (!cancelled) setCourierPosition(pos);
              } catch (err) {
                if (
                  err instanceof ApiError &&
                  err.problem.code === "positions_unavailable"
                ) {
                  // Redis is down: keep the last point and retry on the next poll.
                }
              }
            } else if (!t.live) {
              setCourierPosition(null);
            }
          } catch {
            // tracking not available yet
          }
        }

        if (canShowDeliveryCode(overlay.order.status)) {
          try {
            const code = await getDeliveryCode(watchingId);
            if (!cancelled) {
              setDeliveryCode(code);
              setDeliveryCodeExpired(false);
            }
          } catch (err) {
            if (overlay.code) {
              setDeliveryCode(overlay.code);
            } else if (
              err instanceof ApiError &&
              (err.problem.code === "delivery_code_used" ||
                err.problem.code === "delivery_code_expired")
            ) {
              setDeliveryCode(null);
              // Expiré : on garde de quoi proposer un nouveau code.
              setDeliveryCodeExpired(err.problem.code === "delivery_code_expired");
            }
          }
        }

        if (isTerminalStatus(overlay.order.status)) {
          completeTracking();
          stopPolling();
        }
      } catch {
        // keep last known state
      }
    };

    // One poll at a time: a slow reply must not overlap the next tick.
    const tick = async () => {
      if (cancelled || stopped || inFlight) return;
      inFlight = true;
      try {
        await run();
      } finally {
        inFlight = false;
      }
    };

    void tick();
    // Only while the app is on screen: off screen the customer is not looking.
    stopTimer = foregroundInterval(() => void tick(), 1500);
    return () => {
      cancelled = true;
      stopPolling();
    };
  }, [watchingId, completeTracking]);

  useEffect(() => {
    setLiveEta(null);
    setEtaLabel(null);
    setEtaAttribution(null);
    setEtaDetail(null);
  }, [watchingId]);

  // En direct, l'ETA et le tracé sont relus toutes les 20 s (le serveur met le
  // résultat en cache 15 s) ; avant la prise en charge, une fois par minute suffit.
  const etaLive =
    tracking?.live === true ||
    isLiveTrackingStatus(order?.status ?? tracking?.status ?? "");
  useEffect(() => {
    if (!watchingId || isTerminalStatus(order?.status ?? "")) return;
    let cancelled = false;
    const load = async () => {
      try {
        const eta = await getOrderEta(watchingId);
        if (cancelled) return;
        const minSec = eta.range?.min_sec;
        const maxSec = eta.range?.max_sec;
        if (minSec != null && maxSec != null) {
          setEtaLabel(
            `${Math.max(0, Math.round(minSec / 60))}–${Math.max(0, Math.round(maxSec / 60))} min`
          );
        }
        const remainingSec =
          eta.remaining_sec ??
          (eta.remaining_min != null ? eta.remaining_min * 60 : undefined);
        const minutes =
          eta.remaining_min ??
          eta.eta_min ??
          (eta.remaining_sec != null
            ? Math.max(0, Math.ceil(eta.remaining_sec / 60))
            : minSec != null
              ? Math.max(0, Math.ceil(minSec / 60))
              : undefined);
        if (minutes != null) setLiveEta(minutes);
        setEtaAttribution(eta.attribution?.trim() || null);

        const route = parseEtaRoute(eta.route);
        const routeMeters = route
          ? route.distanceMeters || indexRoute(route)?.totalMeters || 0
          : 0;
        setEtaDetail({
          route,
          base:
            remainingSec != null && Number.isFinite(remainingSec)
              ? { remainingSec, remainingMeters: routeMeters, fetchedAtMs: Date.now() }
              : null,
        });

        // Avant le premier point du flux, la dernière position connue place déjà le livreur.
        const seed = eta.courier;
        if (
          (etaLive || eta.live === true) &&
          seed &&
          Number.isFinite(seed.lat) &&
          Number.isFinite(seed.lng)
        ) {
          // ts 0 : « âge inconnu », tout vrai point du flux le remplace.
          setCourierPosition((prev) =>
            prev ?? { lat: seed.lat as number, lng: seed.lng as number, ts: 0 }
          );
        }
      } catch {
        // ETA is meaningful once a courier is moving; keep the last value.
      }
    };
    void load();
    const stopTimer = foregroundInterval(
      () => void load(),
      etaLive ? 20_000 : 60_000
    );
    return () => {
      cancelled = true;
      stopTimer();
    };
  }, [watchingId, order?.status, etaLive]);

  useEffect(() => {
    const status = tracking?.status ?? "";
    const live =
      tracking?.live === true ||
      status === "PICKED_UP" ||
      status === "DELIVERING" ||
      status === "AT_CLIENT";
    if (!watchingId || !live || isTerminalStatus(status)) {
      setTrackingLink("idle");
      return;
    }
    const ctrl = new AbortController();
    let stopped = false;
    let lastEventId = "";

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        const onAbort = () => {
          clearTimeout(timer);
          resolve();
        };
        ctrl.signal.addEventListener("abort", onAbort, { once: true });
      });

    void (async () => {
      while (!stopped) {
        const token = await getAccessToken();
        if (!token || stopped) return;
        try {
          const res = await fetch(
            `${apiBaseUrl()}/orders/${encodeURIComponent(watchingId)}/track`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
                Accept: "text/event-stream",
                ...(lastEventId ? { "Last-Event-ID": lastEventId } : {}),
              },
              signal: ctrl.signal,
            }
          );
          if (stopped) return;
          if (res.status === 204) {
            setTrackingLink("idle");
            return;
          }
          if (res.status === 503 || !res.ok || !res.body) {
            // An OK response without a readable body means streaming is unsupported;
            // the 1.5 s polling loop still feeds positions, so the link is not down.
            setTrackingLink(res.ok ? "live" : "reconnecting");
            const retry = Number(res.headers.get("Retry-After")) || 5;
            await wait(retry * 1000);
            continue;
          }
          setTrackingLink("live");
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          while (!stopped) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const blocks = buf.split("\n\n");
            buf = blocks.pop() ?? "";
            for (const block of blocks) {
              const idLine = block.match(/^id:\s*(.+)$/m)?.[1]?.trim();
              if (idLine) lastEventId = idLine;
              const event = block.match(/^event:\s*(.+)$/m)?.[1]?.trim();
              const data = block
                .split("\n")
                .filter((line) => line.startsWith("data:"))
                .map((line) => line.slice(5).trim())
                .join("\n");
              if (event === "position" && data) {
                try {
                  const pos = JSON.parse(data) as {
                    lat?: number;
                    lng?: number;
                    heading?: number;
                    ts?: number | string;
                  };
                  if (pos.lat != null && pos.lng != null) {
                    const ts =
                      typeof pos.ts === "number"
                        ? pos.ts
                        : typeof pos.ts === "string"
                          ? Date.parse(pos.ts) || Date.now()
                          : Date.now();
                    const next = {
                      lat: pos.lat,
                      lng: pos.lng,
                      heading: pos.heading,
                      ts,
                    };
                    setCourierPosition((prev) =>
                      !prev || ts >= prev.ts ? next : prev
                    );
                  }
                } catch {
                  // ignore malformed frames
                }
              }
              if (event === "status") {
                void Promise.all([
                  getOrder(watchingId),
                  getOrderTracking(watchingId),
                ])
                  .then(([next, track]) => {
                    if (stopped) return;
                    setOrder(next);
                    setLastOrder((prev) => confirmedFromOrder(next, prev));
                    setTracking(track);
                  })
                  .catch((err) => logDev("order-tracking", err));
              }
            }
          }
          if (!stopped) await wait(2000);
        } catch {
          if (stopped) return;
          setTrackingLink("reconnecting");
          await wait(2000);
        }
      }
    })();

    return () => {
      stopped = true;
      ctrl.abort();
    };
  }, [getAccessToken, tracking?.live, tracking?.status, watchingId]);

  useEffect(() => {
    if (!active) return;
    const id = activityIdRef.current;
    if (id) {
      updateOrderLiveActivity(id, buildLiveState(phase));
    }
  }, [active, phase]);

  const adoptDeliveryCode = useCallback((code: DeliveryCode) => {
    setDeliveryCode(code);
    setDeliveryCodeExpired(false);
  }, []);

  const value = useMemo(
    () => ({
      active,
      phase,
      etaLabel,
      etaAttribution,
      etaDetail,
      trackingLink,
      totalSteps: ORDER_PROGRESS_STEPS,
      lastOrder,
      order,
      tracking,
      courierPosition,
      deliveryCode,
      deliveryCodeExpired,
      adoptDeliveryCode,
      usingNativeIsland,
      confirmOrder,
      patchLastOrder,
      startTracking,
      completeTracking,
      refreshOrder,
    }),
    [
      active,
      phase,
      etaLabel,
      etaAttribution,
      etaDetail,
      trackingLink,
      lastOrder,
      order,
      tracking,
      courierPosition,
      deliveryCode,
      deliveryCodeExpired,
      adoptDeliveryCode,
      usingNativeIsland,
      confirmOrder,
      patchLastOrder,
      startTracking,
      completeTracking,
      refreshOrder,
    ]
  );

  return (
    <OrderTrackingContext.Provider value={value}>
      {children}
    </OrderTrackingContext.Provider>
  );
}

export function useOrderTracking() {
  const ctx = useContext(OrderTrackingContext);
  if (!ctx) {
    throw new Error("useOrderTracking must be used within OrderTrackingProvider");
  }
  return ctx;
}

export function formatArrivalWindow(etaMin: number, etaMax: number, from = Date.now()) {
  const start = new Date(from + etaMin * 60_000);
  const end = new Date(from + etaMax * 60_000);
  const fmt = (d: Date) =>
    d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return `${fmt(start)} – ${fmt(end)}`;
}
