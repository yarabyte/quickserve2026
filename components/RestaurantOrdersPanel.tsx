import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, Text, TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { RestaurantDeliverySettings } from "@/components/RestaurantDeliverySettings";
import { getErrorMessage } from "@/context/AuthContext";
import { ApiError } from "@/lib/api/client";
import {
  acceptRestaurantOrder,
  acknowledgeKitchenTicket,
  createLatestGate,
  createOrderActionGuard,
  getOwnRestaurantMenu,
  getPickupCode,
  getRestaurantOrder,
  listKitchenTickets,
  listRestaurantOrders,
  proposeItemAdjustment,
  rateOrderCourier,
  rejectRestaurantOrder,
  updateRestaurantOrderStatus,
  type MenuItem,
  type RestaurantOrder,
  type RestaurantOrderLine,
} from "@/lib/api/restaurantPartner";
import { dispatchUntilOffered, summarizeDispatch } from "@/lib/api/dispatch";
import { publishTestInbox } from "@/lib/api/testInbox";
import { formatPrice } from "@/lib/format";
import { orderStatusLabel, shortOrderNumber } from "@/lib/orderStatus";

const PREP_PRESETS = [10, 15, 20, 30] as const;
const REJECT_REASONS = [
  { id: "rupture", label: "Rupture de stock" },
  { id: "trop_occupe", label: "Cuisine saturée" },
  { id: "ferme", label: "Restaurant fermé" },
  { id: "autre", label: "Autre" },
] as const;

function mergeOrders(lists: RestaurantOrder[][]) {
  const byId = new Map<string, RestaurantOrder>();
  for (const list of lists) {
    for (const order of list) {
      const prev = byId.get(order.id);
      byId.set(order.id, {
        ...prev,
        ...order,
        version: order.version ?? prev?.version,
        items: order.items.length ? order.items : prev?.items ?? [],
      });
    }
  }
  return [...byId.values()].sort((a, b) => {
    const ea = a.escalation_count ?? 0;
    const eb = b.escalation_count ?? 0;
    if (ea !== eb) return eb - ea;
    const ta = a.created_at ? Date.parse(a.created_at) : 0;
    const tb = b.created_at ? Date.parse(b.created_at) : 0;
    return tb - ta;
  });
}

function formatDue(iso?: string) {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Date(time).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isIncoming(status: string) {
  return status === "PAID";
}

function isAwaitingPayment(status: string) {
  return status === "PAYMENT_PENDING";
}

function isInKitchen(status: string) {
  return (
    status === "ACCEPTED" ||
    status === "PREPARING" ||
    status === "READY" ||
    status === "COURIER_ASSIGNED" ||
    status === "AT_RESTAURANT"
  );
}

export function RestaurantOrdersPanel({
  restaurantId,
  defaultPrepSec,
}: {
  restaurantId: string;
  defaultPrepSec?: number;
}) {
  const [orders, setOrders] = useState<RestaurantOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readyNotice, setReadyNotice] = useState("");
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const guardRef = useRef(createOrderActionGuard());
  const gateRef = useRef(createLatestGate());
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [replaceTarget, setReplaceTarget] = useState<{
    orderId: string;
    lineId: number;
  } | null>(null);
  const [prepMin, setPrepMin] = useState(() => {
    const fromProfile = defaultPrepSec ? Math.round(defaultPrepSec / 60) : 15;
    return PREP_PRESETS.includes(fromProfile as (typeof PREP_PRESETS)[number])
      ? fromProfile
      : 15;
  });

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const gate = gateRef.current;
    // Polls never stack: skip when a load is already running.
    const token = gate.start(!!opts?.silent);
    if (token == null) return;
    if (!opts?.silent) setError("");
    try {
      const [all, paid, delivered, tickets] = await Promise.all([
        listRestaurantOrders(restaurantId, { limit: 40 }),
        listRestaurantOrders(restaurantId, { status: "PAID", limit: 40 }).catch(
          () => []
        ),
        listRestaurantOrders(restaurantId, {
          status: "DELIVERED",
          limit: 8,
        }).catch(() => []),
        listKitchenTickets(restaurantId).catch(() => []),
      ]);
      // A newer load was started meanwhile: its result wins, drop this one.
      if (!gate.isLatest(token)) return;
      const merged = mergeOrders([all, paid, delivered, tickets]);
      setOrders(merged);
      void publishTestInbox(merged.filter((order) => order.status === "READY"));
    } catch (err) {
      if (!opts?.silent && gate.isLatest(token)) setError(getErrorMessage(err));
    } finally {
      gate.end();
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    void getOwnRestaurantMenu(restaurantId)
      .then((page) => setMenu((page.items ?? []).filter((item) => item.available !== false)))
      .catch(() => setMenu([]));
  }, [restaurantId]);

  useEffect(() => {
    void load();
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (!timer) timer = setInterval(() => void load({ silent: true }), 5000);
    };
    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void load({ silent: true });
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [load]);

  const incoming = useMemo(
    () => orders.filter((order) => isIncoming(order.status)),
    [orders]
  );
  const awaitingPayment = useMemo(
    () => orders.filter((order) => isAwaitingPayment(order.status)),
    [orders]
  );
  const kitchen = useMemo(
    () => orders.filter((order) => isInKitchen(order.status)),
    [orders]
  );
  const delivered = useMemo(
    () => orders.filter((order) => order.status === "DELIVERED"),
    [orders]
  );

  const hydrate = async (order: RestaurantOrder) => {
    if (order.items.length) return order;
    const detail = await getRestaurantOrder(restaurantId, order.id).catch(
      () => null
    );
    if (!detail) return order;
    setOrders((prev) => mergeOrders([prev, [detail]]));
    return detail;
  };

  /**
   * Runs one action on an order under a per-order lock. `action` is the name
   * the idempotency keys are scoped to. The callback gets `keyFor(scope?)`;
   * it may return `{ outcomeError }` when it swallowed a failure itself, so the
   * keys are kept for a retry.
   */
  const run = async (
    orderId: string,
    actionName: string,
    action: (keyFor: (scope?: string) => string) => Promise<unknown>
  ) => {
    const guard = guardRef.current;
    if (!guard.tryAcquire(orderId)) return;
    setBusyIds((prev) => new Set(prev).add(orderId));
    setError("");
    let failure: unknown;
    try {
      const result = await action((scope) =>
        guard.keyFor(orderId, actionName, scope)
      );
      if (result && typeof result === "object" && "outcomeError" in result) {
        failure = (result as { outcomeError: unknown }).outcomeError;
      }
      await load();
    } catch (err) {
      failure = err;
      setError(getErrorMessage(err));
    } finally {
      guard.settle(orderId, actionName, failure);
      guard.release(orderId);
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  };

  const onAccept = (order: RestaurantOrder) => {
    if (order.status !== "PAID") return;
    void run(order.id, "accept", async (keyFor) => {
      await hydrate(order);
      const accepted = await acceptRestaurantOrder(
        restaurantId,
        order.id,
        prepMin * 60,
        keyFor()
      );
      try {
        await acknowledgeKitchenTicket(restaurantId, order.id);
      } catch {
        // acknowledgement is optional once acceptance succeeded
      }
      if (accepted) {
        setOrders((prev) => mergeOrders([prev, [accepted]]));
      }
    });
  };

  const onReject = (order: RestaurantOrder, reason: string) => {
    setRejectingId(null);
    void run(order.id, "reject", (keyFor) =>
      rejectRestaurantOrder(restaurantId, order.id, reason, keyFor())
    );
  };

  const onAdvance = (order: RestaurantOrder, status: "PREPARING" | "READY") => {
    void run(order.id, `advance-${status}`, () =>
      updateRestaurantOrderStatus(
        restaurantId,
        order.id,
        status,
        order.version
      )
    );
  };

  const dispatchReady = async (
    orderId: string,
    keyFor: (scope?: string) => string
  ) => {
    try {
      const wave = await dispatchUntilOffered(orderId, (step) =>
        keyFor(`wave${step}`)
      );
      setReadyNotice(summarizeDispatch(wave));
      return undefined;
    } catch (err) {
      setReadyNotice(`Commande prête. Dispatch : ${getErrorMessage(err)}`);
      return { outcomeError: err };
    }
  };

  const onMarkReady = (order: RestaurantOrder) => {
    void run(order.id, "ready", async (keyFor) => {
      const latest =
        (await getRestaurantOrder(restaurantId, order.id)) ?? order;
      if (latest.status === "COURIER_ASSIGNED" || latest.status === "AT_RESTAURANT") {
        return;
      }
      if (latest.status === "READY") {
        void publishTestInbox([latest]);
        return dispatchReady(latest.id, keyFor);
      }
      if (latest.status === "ACCEPTED") {
        try {
          await updateRestaurantOrderStatus(
            restaurantId,
            latest.id,
            "PREPARING",
            latest.version
          );
        } catch (err) {
          if (
            !(err instanceof ApiError) ||
            (err.problem.code !== "invalid_status_transition" &&
              err.problem.code !== "invalid_transition" &&
              err.problem.code !== "order_transition_invalid")
          ) {
            throw err;
          }
        }
        const mid = (await getRestaurantOrder(restaurantId, latest.id)) ?? latest;
        if (mid.status !== "READY") {
          await updateRestaurantOrderStatus(
            restaurantId,
            mid.id,
            "READY",
            mid.version
          );
        }
        const ready =
          (await getRestaurantOrder(restaurantId, mid.id)) ?? {
            ...mid,
            status: "READY",
          };
        void publishTestInbox([ready]);
        return dispatchReady(ready.id, keyFor);
      }
      await updateRestaurantOrderStatus(
        restaurantId,
        latest.id,
        "READY",
        latest.version
      );
      const ready =
        (await getRestaurantOrder(restaurantId, latest.id)) ?? {
          ...latest,
          status: "READY",
        };
      void publishTestInbox([ready]);
      return dispatchReady(ready.id, keyFor);
    });
  };

  if (loading && orders.length === 0) {
    return (
      <View className="items-center rounded-[22px] border border-cream-border bg-white py-16">
        <ActivityIndicator color="#EE5A24" />
        <Text className="mt-3 text-[15px] font-semibold text-ink-muted">
          Chargement des commandes…
        </Text>
      </View>
    );
  }

  return (
      <View className="gap-4">
      <RestaurantDeliverySettings restaurantId={restaurantId} />
      <View className="rounded-[22px] border border-cream-border bg-white p-5">
        <Text className="text-[18px] font-extrabold text-ink">
          Valider les commandes
        </Text>
        <Text className="mt-1 text-[15px] font-medium leading-5 text-ink-soft">
          Acceptez la commande, préparez-la, puis appuyez sur Terminé. C’est
          seulement à ce moment-là qu’elle apparaît chez le livreur.
        </Text>
        <Text className="mt-3 text-[14px] font-bold uppercase tracking-wide text-ink-muted">
          Temps de préparation
        </Text>
        <View className="mt-2 flex-row flex-wrap gap-2">
          {PREP_PRESETS.map((min) => {
            const selected = prepMin === min;
            return (
              <Pressable
                key={min}
                onPress={() => setPrepMin(min)}
                className={`rounded-full px-3 py-1.5 ${
                  selected ? "bg-ink" : "border border-cream-borderStrong bg-cream-bg"
                }`}
              >
                <Text
                  className={`text-[14px] font-bold ${
                    selected ? "text-white" : "text-ink-soft"
                  }`}
                >
                  {min} min
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <View className="rounded-[16px] border border-red-200 bg-red-50 px-4 py-3">
          <Text className="text-[15px] font-semibold leading-5 text-red-600">
            {error}
          </Text>
        </View>
      ) : null}
      {readyNotice ? (
        <View className="rounded-[16px] border border-success/25 bg-success/10 px-4 py-3">
          <Text className="text-[15px] font-semibold leading-5 text-success">
            {readyNotice}
          </Text>
        </View>
      ) : null}

      <Section title="À valider" count={incoming.length}>
        {incoming.length === 0 ? (
          <Text className="px-1 text-[15px] font-medium text-ink-muted">
            Aucune nouvelle commande à accepter.
          </Text>
        ) : (
          incoming.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              busy={busyIds.has(order.id)}
              primaryLabel={`Accepter · ${prepMin} min`}
              onPrimary={() => onAccept(order)}
              secondaryLabel={rejectingId === order.id ? "Annuler" : "Refuser"}
              onSecondary={() =>
                setRejectingId((current) =>
                  current === order.id ? null : order.id
                )
              }
              rejectReasons={
                rejectingId === order.id
                  ? REJECT_REASONS.map((reason) => ({
                      label: reason.label,
                      onPress: () => onReject(order, reason.label),
                    }))
                  : undefined
              }
              extra={
                <LineAdjust
                  order={order}
                  menu={menu}
                  busy={busyIds.has(order.id)}
                  replacing={
                    replaceTarget?.orderId === order.id ? replaceTarget.lineId : null
                  }
                  onRemove={(line) => {
                    if (line.lineId == null) return;
                    void run(order.id, "adjust", () =>
                      proposeItemAdjustment(restaurantId, order.id, {
                        line_id: line.lineId!,
                        action: "remove",
                      })
                    );
                  }}
                  onReplace={(line) => {
                    if (line.lineId == null) return;
                    setReplaceTarget({ orderId: order.id, lineId: line.lineId });
                  }}
                  onPickReplacement={(itemId) => {
                    if (!replaceTarget) return;
                    const lineId = replaceTarget.lineId;
                    setReplaceTarget(null);
                    void run(order.id, "adjust", () =>
                      proposeItemAdjustment(restaurantId, order.id, {
                        line_id: lineId,
                        action: "replace",
                        replacement_item_id: itemId,
                      })
                    );
                  }}
                />
              }
            />
          ))
        )}
      </Section>

      {awaitingPayment.length ? (
        <Section title="En attente de paiement" count={awaitingPayment.length}>
          {awaitingPayment.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              busy={false}
              footnote="Le paiement n’est pas encore confirmé. Vous pourrez accepter cette commande dès qu’il le sera."
            />
          ))}
        </Section>
      ) : null}

      {kitchen.length ? (
        <Section title="En cuisine" count={kitchen.length}>
          {kitchen.map((order) => {
            const canFinish =
              order.status === "ACCEPTED" || order.status === "PREPARING";
            return (
              <OrderCard
                key={order.id}
                order={order}
                busy={busyIds.has(order.id)}
                error={busyIds.has(order.id) || canFinish ? error : ""}
                footnote={
                  order.status === "READY"
                    ? "Prête. La commande vient d’apparaître chez les livreurs en ligne."
                    : order.status === "COURIER_ASSIGNED" ||
                        order.status === "AT_RESTAURANT"
                      ? "Un livreur est assigné."
                      : "Quand c’est cuit, termine ici : la commande s’affiche alors chez le livreur."
                }
                primaryLabel={
                  canFinish ? "Terminé — prête pour le livreur" : undefined
                }
                onPrimary={canFinish ? () => onMarkReady(order) : undefined}
                secondaryLabel={
                  order.status === "ACCEPTED" ? "Toujours en préparation" : undefined
                }
                onSecondary={
                  order.status === "ACCEPTED"
                    ? () => onAdvance(order, "PREPARING")
                    : undefined
                }
                extra={
                  <>
                    <PickupCode
                      restaurantId={restaurantId}
                      orderId={order.id}
                    />
                    <LineAdjust
                      order={order}
                      menu={menu}
                      busy={busyIds.has(order.id)}
                      replacing={
                        replaceTarget?.orderId === order.id
                          ? replaceTarget.lineId
                          : null
                      }
                      onRemove={(line) => {
                        if (line.lineId == null) return;
                        void run(order.id, "adjust", () =>
                          proposeItemAdjustment(restaurantId, order.id, {
                            line_id: line.lineId!,
                            action: "remove",
                          })
                        );
                      }}
                      onReplace={(line) => {
                        if (line.lineId == null) return;
                        setReplaceTarget({
                          orderId: order.id,
                          lineId: line.lineId,
                        });
                      }}
                      onPickReplacement={(itemId) => {
                        if (!replaceTarget) return;
                        const lineId = replaceTarget.lineId;
                        setReplaceTarget(null);
                        void run(order.id, "adjust", () =>
                          proposeItemAdjustment(restaurantId, order.id, {
                            line_id: lineId,
                            action: "replace",
                            replacement_item_id: itemId,
                          })
                        );
                      }}
                    />
                  </>
                }
              />
            );
          })}
        </Section>
      ) : null}

      {delivered.length ? (
        <Section title="À noter" count={delivered.length}>
          {delivered.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              busy={busyIds.has(order.id)}
              footnote="Note le livreur une fois la commande remise."
              extra={
                <CourierRating
                  busy={busyIds.has(order.id)}
                  onSubmit={(scores) =>
                    void run(order.id, "rate", () =>
                      rateOrderCourier(restaurantId, order.id, scores)
                    )
                  }
                />
              }
            />
          ))}
        </Section>
      ) : null}
    </View>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View className="gap-3">
      <View className="flex-row items-end justify-between px-1">
        <Text className="text-[17px] font-extrabold text-ink">{title}</Text>
        <Text className="text-[14px] font-bold text-ink-muted">{count}</Text>
      </View>
      {children}
    </View>
  );
}

function OrderCard({
  order,
  busy,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  rejectReasons,
  footnote,
  error: cardError,
  extra,
}: {
  order: RestaurantOrder;
  busy: boolean;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  rejectReasons?: { label: string; onPress: () => void }[];
  footnote?: string;
  error?: string;
  extra?: React.ReactNode;
}) {
  return (
    <View className="rounded-[20px] border border-cream-border bg-white p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1">
          <Text className="text-[16px] font-extrabold text-ink">
            {shortOrderNumber(order.id)}
          </Text>
          <Text className="mt-0.5 text-[14px] font-semibold text-ink-muted">
            {orderStatusLabel(order.status)}
            {order.payment_method ? ` · ${order.payment_method}` : ""}
            {(order.escalation_count ?? 0) > 0 ? " · relancée" : ""}
          </Text>
          {order.acceptance_due_at && order.status === "PAID" ? (
            <Text className="mt-1 text-[14px] font-bold text-brand">
              À accepter avant {formatDue(order.acceptance_due_at)}
            </Text>
          ) : null}
        </View>
        {order.total_charged != null ? (
          <Text className="text-[16px] font-extrabold text-brand">
            {formatPrice(order.total_charged)}
          </Text>
        ) : null}
      </View>
      {order.items.length ? (
        <View className="mt-3 gap-1">
          {order.items.map((item, index) => (
            <Text
              key={`${item.name}-${index}`}
              className="text-[15px] font-medium text-ink"
            >
              {item.quantity}× {item.name}
              {item.note ? ` — ${item.note}` : ""}
            </Text>
          ))}
        </View>
      ) : order.item_count ? (
        <Text className="mt-3 text-[15px] font-medium text-ink-muted">
          {order.item_count} article{order.item_count > 1 ? "s" : ""}
        </Text>
      ) : null}
      {order.dropoff_notes ? (
        <Text className="mt-2 text-[14px] font-medium text-ink-soft">
          Note : {order.dropoff_notes}
        </Text>
      ) : null}
      {extra}
      {footnote ? (
        <Text className="mt-2 text-[14px] font-medium text-ink-soft">
          {footnote}
        </Text>
      ) : null}
      {cardError ? (
        <Text className="mt-2 text-[15px] font-semibold text-red-600">
          {cardError}
        </Text>
      ) : null}
      {primaryLabel || secondaryLabel ? (
        <View className="mt-3 gap-2">
          {primaryLabel && onPrimary ? (
            <Button
              label={primaryLabel}
              onPress={onPrimary}
              loading={busy}
              disabled={busy}
            />
          ) : null}
          {secondaryLabel && onSecondary ? (
            <Button
              label={secondaryLabel}
              variant="outline"
              onPress={onSecondary}
              disabled={busy}
            />
          ) : null}
          {rejectReasons?.length ? (
            <View className="flex-row flex-wrap gap-2">
              {rejectReasons.map((reason) => (
                <Pressable
                  key={reason.label}
                  onPress={reason.onPress}
                  disabled={busy}
                  className="rounded-full border border-red-200 bg-red-50 px-3 py-1.5 active:opacity-70"
                >
                  <Text className="text-[14px] font-bold text-red-600">
                    {reason.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function PickupCode({
  restaurantId,
  orderId,
}: {
  restaurantId: string;
  orderId: string;
}) {
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPickupCode(restaurantId, orderId)
      .then((row) => {
        if (!cancelled) setCode(row.code);
      })
      .catch((err) => {
        if (cancelled) return;
        if (
          err instanceof ApiError &&
          (err.problem.code === "pickup_code_not_available" ||
            err.problem.code === "pickup_code_used")
        ) {
          setCode(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [orderId, restaurantId]);

  if (!code) return null;
  return (
    <View className="mt-3 items-center rounded-2xl bg-cream-bg px-3 py-3">
      <Text className="text-[13px] font-bold tracking-wide text-ink-muted">
        CODE DE RETRAIT
      </Text>
      <Text className="mt-1 text-[28px] font-extrabold tracking-[4px] text-ink">
        {code}
      </Text>
      <Text className="mt-1 text-center text-[14px] font-medium text-ink-muted">
        Montre ce code au livreur. Il n’est pas envoyé dans son application.
      </Text>
    </View>
  );
}

function LineAdjust({
  order,
  menu,
  busy,
  replacing,
  onRemove,
  onReplace,
  onPickReplacement,
}: {
  order: RestaurantOrder;
  menu: MenuItem[];
  busy: boolean;
  replacing: number | null;
  onRemove: (line: RestaurantOrderLine) => void;
  onReplace: (line: RestaurantOrderLine) => void;
  onPickReplacement: (itemId: string) => void;
}) {
  const lines = order.items.filter((line) => line.lineId != null);
  if (!lines.length) return null;
  return (
    <View className="mt-3 gap-2">
      {lines.map((line) => (
        <View key={line.lineId} className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            <Pressable
              disabled={busy}
              onPress={() => onRemove(line)}
              className="rounded-full border border-cream-border px-3 py-1.5"
            >
              <Text className="text-[14px] font-bold text-ink">
                Retirer {line.name}
              </Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => onReplace(line)}
              className="rounded-full border border-cream-border px-3 py-1.5"
            >
              <Text className="text-[14px] font-bold text-ink">Remplacer</Text>
            </Pressable>
          </View>
          {replacing === line.lineId ? (
            <View className="flex-row flex-wrap gap-2">
              {menu.map((item) => (
                <Pressable
                  key={item.id}
                  disabled={busy}
                  onPress={() => onPickReplacement(item.id)}
                  className="rounded-full bg-cream-bg px-3 py-1.5"
                >
                  <Text className="text-[14px] font-bold text-ink">{item.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function CourierRating({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (scores: {
    pickupPunctuality: number;
    staffRespect: number;
    procedureCompliance: number;
    orderHandling: number;
    comment?: string;
  }) => void;
}) {
  const [scores, setScores] = useState({
    pickupPunctuality: 5,
    staffRespect: 5,
    procedureCompliance: 5,
    orderHandling: 5,
  });
  const [comment, setComment] = useState("");
  const rows = [
    ["pickupPunctuality", "Ponctualité au retrait"],
    ["staffRespect", "Respect"],
    ["procedureCompliance", "Procédures"],
    ["orderHandling", "Soin de la commande"],
  ] as const;

  return (
    <View className="mt-3 gap-2">
      {rows.map(([key, label]) => (
        <View key={key} className="flex-row items-center justify-between">
          <Text className="text-[14px] font-semibold text-ink">{label}</Text>
          <View className="flex-row gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setScores((prev) => ({ ...prev, [key]: n }))}>
                <Text
                  className={`text-[16px] font-extrabold ${
                    n <= scores[key] ? "text-brand" : "text-ink-faint"
                  }`}
                >
                  {n}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
      <TextInput
        value={comment}
        onChangeText={(value) => setComment(value.slice(0, 1000))}
        placeholder="Commentaire"
        placeholderTextColor="#A79C8D"
        className="h-11 rounded-xl border border-cream-border bg-cream-bg px-3 text-[16px] font-medium text-ink"
      />
      <Button
        label="Noter le livreur"
        size="md"
        loading={busy}
        onPress={() =>
          onSubmit({
            ...scores,
            comment: comment.trim() || undefined,
          })
        }
      />
    </View>
  );
}
