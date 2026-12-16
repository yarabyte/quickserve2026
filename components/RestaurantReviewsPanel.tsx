import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Text, TextInput, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import { ApiError } from "@/lib/api/client";
import {
  getOperatingStatus,
  listRestaurantReviews,
  replyToReview,
  type OperatingStatus,
  type RestaurantReview,
} from "@/lib/api/restaurantPartner";

function explain(err: unknown) {
  if (err instanceof ApiError && (err.problem.status === 403 || err.problem.status === 404)) {
    return "Réservé au compte restaurant de cet établissement.";
  }
  return getErrorMessage(err);
}

/** Console restaurant : état d'ouverture + avis clients avec réponse. */
export function RestaurantReviewsPanel({ restaurantId }: { restaurantId: string }) {
  const [status, setStatus] = useState<OperatingStatus | null>(null);
  const [reviews, setReviews] = useState<RestaurantReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const [st, rv] = await Promise.allSettled([
      getOperatingStatus(restaurantId),
      listRestaurantReviews(restaurantId),
    ]);
    if (st.status === "fulfilled") setStatus(st.value);
    if (rv.status === "fulfilled") setReviews(rv.value);
    if (st.status === "rejected" && rv.status === "rejected") {
      setError(explain(rv.reason));
    }
    setLoading(false);
  }, [restaurantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async (orderId: string) => {
    const text = (drafts[orderId] ?? "").trim();
    if (!text) return;
    setSending(orderId);
    setError("");
    try {
      await replyToReview(restaurantId, orderId, text);
      setReviews((list) =>
        list.map((r) => (r.orderId === orderId ? { ...r, reply: text } : r))
      );
      setDrafts((d) => ({ ...d, [orderId]: "" }));
    } catch (err) {
      setError(explain(err));
    } finally {
      setSending(null);
    }
  };

  const open = status?.open;
  const average =
    reviews.filter((r) => r.rating != null).length > 0
      ? reviews.reduce((sum, r) => sum + (r.rating ?? 0), 0) /
        reviews.filter((r) => r.rating != null).length
      : null;

  return (
    <View className="gap-3">
      <View className="rounded-[22px] border border-cream-border bg-white p-4">
        <Text className="text-[14px] font-extrabold tracking-[1px] text-ink-muted">
          ÉTAT D’OUVERTURE
        </Text>
        {loading && !status ? (
          <ActivityIndicator className="mt-2" />
        ) : (
          <Text
            className={`mt-1 text-[18px] font-extrabold ${
              open === true ? "text-success" : open === false ? "text-brand" : "text-ink"
            }`}
          >
            {open === true ? "Ouvert" : open === false ? "Fermé" : "Statut indisponible"}
          </Text>
        )}
        {status?.label || status?.reason ? (
          <Text className="mt-0.5 text-[15px] font-medium text-ink-muted">
            {[status.label, status.reason].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </View>

      <View className="rounded-[22px] border border-cream-border bg-white p-4">
        <Text className="text-[14px] font-extrabold tracking-[1px] text-ink-muted">
          AVIS CLIENTS
        </Text>
        {average != null ? (
          <Text className="mt-1 text-[18px] font-extrabold text-ink">
            {average.toFixed(1)} / 5 · {reviews.length} avis
          </Text>
        ) : null}

        {error ? (
          <Text className="mt-2 text-[15px] font-semibold text-brand">{error}</Text>
        ) : null}

        {loading && reviews.length === 0 ? (
          <ActivityIndicator className="mt-3" />
        ) : reviews.length === 0 && !error ? (
          <Text className="mt-2 text-[15px] font-medium text-ink-muted">
            Aucun avis pour le moment.
          </Text>
        ) : (
          reviews.map((r) => (
            <View key={r.orderId} className="mt-3 border-t border-cream-border pt-3">
              <Text className="text-[16px] font-bold text-ink">
                {r.rating != null ? `${"★".repeat(Math.round(r.rating))} ${r.rating}/5` : "Sans note"}
              </Text>
              {r.comment ? (
                <Text className="mt-0.5 text-[15px] font-medium text-ink-soft">{r.comment}</Text>
              ) : null}
              {r.reply ? (
                <Text className="mt-1.5 text-[14px] font-semibold text-ink-muted">
                  Votre réponse : {r.reply}
                </Text>
              ) : (
                <View className="mt-2 gap-2">
                  <TextInput
                    value={drafts[r.orderId] ?? ""}
                    onChangeText={(v) => setDrafts((d) => ({ ...d, [r.orderId]: v }))}
                    placeholder="Répondre à cet avis"
                    placeholderTextColor="#8C8279"
                    multiline
                    className="min-h-[44px] rounded-2xl border border-cream-border px-3 py-2 text-[15px] text-ink"
                  />
                  <Button
                    label="Envoyer la réponse"
                    loading={sending === r.orderId}
                    disabled={sending !== null || !(drafts[r.orderId] ?? "").trim()}
                    onPress={() => void send(r.orderId)}
                  />
                </View>
              )}
            </View>
          ))
        )}

        <View className="mt-3">
          <Button label="Actualiser" variant="outline" onPress={() => void load()} />
        </View>
      </View>
    </View>
  );
}
