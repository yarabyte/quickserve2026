import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import {
  EmptyNote,
  ManageCard,
  Notice,
  PanelGate,
  Pill,
  type NoticeTone,
  type PillTone,
} from "@/components/restaurant/ManageUi";
import {
  CLOSURE_REASON_MAX,
  CLOSURE_STATE_LABEL,
  EMPTY_CLOSURE_FORM,
  classifyManageError,
  closureState,
  formatClosurePeriod,
  validateClosureForm,
  type ClosureForm,
  type ClosureState,
} from "@/components/restaurant/manageHelpers";
import { useBusy, useIntents, usePanelData } from "@/components/restaurant/usePanelData";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { runIntent } from "@/lib/api/intent";
import {
  createRestaurantClosure,
  deleteRestaurantClosure,
  listRestaurantClosures,
  sortRestaurantClosures,
  type RestaurantClosure,
} from "@/lib/api/restaurantPartner";
import { confirmAction } from "@/lib/ui/confirm";

const STATE_TONE: Record<ClosureState, PillTone> = {
  ongoing: "warn",
  upcoming: "brand",
  past: "muted",
};

/** Fermetures exceptionnelles : liste, ajout, suppression avec confirmation. */
export function ClosuresPanel({ restaurantId }: { restaurantId: string }) {
  const load = useCallback(() => listRestaurantClosures(restaurantId), [restaurantId]);
  const { status, data, message, reload, setData } = usePanelData(load);
  const { busy, run } = useBusy();
  const intents = useIntents();

  const [form, setForm] = useState<ClosureForm>(EMPTY_CLOSURE_FORM);
  const [errors, setErrors] = useState<{ start?: string; end?: string }>({});
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; text: string } | null>(null);

  const set = (key: keyof ClosureForm) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = () => {
    const checked = validateClosureForm(form, new Date());
    if (!checked.ok) {
      setErrors(checked.errors);
      setFeedback(null);
      return;
    }
    setErrors({});
    const input = {
      startsAt: checked.startsAt,
      endsAt: checked.endsAt,
      reason: form.reason.trim() || undefined,
    };
    void run("create", async () => {
      setFeedback(null);
      try {
        // Même contenu = même intention : après une coupure réseau, le réessai
        // repart avec la même clé d'idempotence et ne crée pas de doublon.
        const created = await runIntent(
          intents,
          `closure:create:${JSON.stringify(input)}`,
          input,
          (intent) => createRestaurantClosure(restaurantId, intent.body, intent.key)
        );
        setForm(EMPTY_CLOSURE_FORM);
        if (created) {
          setData((list) =>
            sortRestaurantClosures([
              ...(list ?? []).filter((c) => c.id !== created.id),
              created,
            ])
          );
        } else {
          await reload();
        }
        setFeedback({ tone: "success", text: "Fermeture enregistrée." });
      } catch (err) {
        setFeedback({ tone: "error", text: classifyManageError(err).message });
      }
    });
  };

  const remove = (closure: RestaurantClosure) => {
    void run(`delete:${closure.id}`, async () => {
      const confirmed = await confirmAction({
        title: "Supprimer cette fermeture ?",
        message: `${formatClosurePeriod(closure)}. Cette action est définitive.`,
        confirmLabel: "Supprimer",
        destructive: true,
      });
      if (!confirmed) return;
      setFeedback(null);
      try {
        await runIntent(intents, `closure:delete:${closure.id}`, {}, (intent) =>
          deleteRestaurantClosure(restaurantId, closure.id, intent.key)
        );
        setData((list) => (list ?? []).filter((c) => c.id !== closure.id));
        setFeedback({ tone: "success", text: "Fermeture supprimée." });
      } catch (err) {
        const failure = classifyManageError(err);
        if (failure.kind === "notfound") {
          // Déjà supprimée (autre écran, ou première tentative arrivée).
          setData((list) => (list ?? []).filter((c) => c.id !== closure.id));
          setFeedback({ tone: "info", text: "Cette fermeture n’existe plus." });
        } else {
          setFeedback({ tone: "error", text: failure.message });
        }
      }
    });
  };

  const now = new Date();
  const creating = busy === "create";

  return (
    <PanelGate status={status} message={message} hasData={data !== null} onRetry={() => void reload()}>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <ManageCard title="FERMETURES PRÉVUES">
        {data && data.length === 0 ? (
          <EmptyNote>Aucune fermeture exceptionnelle prévue.</EmptyNote>
        ) : (
          <View className="gap-3">
            {(data ?? []).map((closure) => {
              const state = closureState(closure, now);
              return (
                <View
                  key={closure.id}
                  className="gap-2 rounded-2xl border border-cream-border p-3"
                >
                  <Pill label={CLOSURE_STATE_LABEL[state]} tone={STATE_TONE[state]} />
                  <Text className="text-[16px] font-bold text-ink">
                    {formatClosurePeriod(closure)}
                  </Text>
                  {closure.reason ? (
                    <Text className="text-[15px] font-medium text-ink-soft">{closure.reason}</Text>
                  ) : null}
                  <Button
                    label="Supprimer"
                    accessibilityLabel={`Supprimer la fermeture. ${formatClosurePeriod(closure)}`}
                    variant="outline"
                    size="md"
                    loading={busy === `delete:${closure.id}`}
                    disabled={busy !== null}
                    onPress={() => remove(closure)}
                  />
                </View>
              );
            })}
          </View>
        )}
      </ManageCard>

      <ManageCard title="AJOUTER UNE FERMETURE">
        <View className="gap-3">
          <Text className="text-[15px] font-medium text-ink-soft">
            Heures de cet appareil. Format : JJ/MM/AAAA et HH:MM.
          </Text>
          <View className="flex-row gap-2.5">
            <TextField
              containerClassName="flex-[3]"
              label="Début, date"
              placeholder="JJ/MM/AAAA"
              value={form.startDate}
              onChangeText={set("startDate")}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              error={errors.start}
            />
            <TextField
              containerClassName="flex-[2]"
              label="Début, heure"
              placeholder="HH:MM"
              value={form.startTime}
              onChangeText={set("startTime")}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
          <View className="flex-row gap-2.5">
            <TextField
              containerClassName="flex-[3]"
              label="Fin, date"
              placeholder="JJ/MM/AAAA"
              value={form.endDate}
              onChangeText={set("endDate")}
              keyboardType="numbers-and-punctuation"
              maxLength={10}
              error={errors.end}
            />
            <TextField
              containerClassName="flex-[2]"
              label="Fin, heure"
              placeholder="HH:MM"
              value={form.endTime}
              onChangeText={set("endTime")}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
          <TextField
            label="Motif (facultatif)"
            placeholder="Congés, travaux…"
            value={form.reason}
            onChangeText={set("reason")}
            maxLength={CLOSURE_REASON_MAX}
          />
          <Button
            label="Ajouter la fermeture"
            loading={creating}
            disabled={busy !== null}
            onPress={submit}
          />
        </View>
      </ManageCard>
    </PanelGate>
  );
}
