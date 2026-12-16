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
  EMPTY_PROMOTION_FORM,
  PROMOTION_DESCRIPTION_MAX,
  PROMOTION_STATE_LABEL,
  classifyManageError,
  discountLabel,
  promotionState,
  promotionToForm,
  usageLabel,
  validatePromotionForm,
  validityLabel,
  type PromotionErrors,
  type PromotionForm,
  type PromotionState,
} from "@/components/restaurant/manageHelpers";
import { useBusy, useIntents, usePanelData } from "@/components/restaurant/usePanelData";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { TextField } from "@/components/ui/TextField";
import { runIntent } from "@/lib/api/intent";
import {
  deleteRestaurantPromotion,
  listRestaurantPromotions,
  promotionRequestBody,
  upsertRestaurantPromotion,
  type RestaurantPromotion,
} from "@/lib/api/restaurantPartner";
import { confirmAction } from "@/lib/ui/confirm";

const STATE_TONE: Record<PromotionState, PillTone> = {
  running: "success",
  upcoming: "brand",
  expired: "muted",
  inactive: "muted",
};

type Editing = { mode: "create" } | { mode: "edit"; promotion: RestaurantPromotion };

function sortPromotions(list: RestaurantPromotion[]) {
  return [...list].sort((a, b) => a.code.localeCompare(b.code));
}

/** Codes promotionnels du restaurant : création, modification, désactivation, suppression. */
export function PromotionsPanel({ restaurantId }: { restaurantId: string }) {
  const load = useCallback(() => listRestaurantPromotions(restaurantId), [restaurantId]);
  const { status, data, message, reload, setData } = usePanelData(load, { ownerOnly: true });
  const { busy, run } = useBusy();
  const intents = useIntents();

  const [editing, setEditing] = useState<Editing | null>(null);
  const [form, setForm] = useState<PromotionForm>(EMPTY_PROMOTION_FORM);
  const [errors, setErrors] = useState<PromotionErrors>({});
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; text: string } | null>(null);

  const set = <K extends keyof PromotionForm>(key: K) => (value: PromotionForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const openCreate = () => {
    setEditing({ mode: "create" });
    setForm(EMPTY_PROMOTION_FORM);
    setErrors({});
    setFeedback(null);
  };
  const openEdit = (promotion: RestaurantPromotion) => {
    setEditing({ mode: "edit", promotion });
    setForm(promotionToForm(promotion));
    setErrors({});
    setFeedback(null);
  };
  const closeForm = () => {
    setEditing(null);
    setErrors({});
  };

  /** PUT = remplacement complet. Même contenu = même clé d'idempotence au réessai. */
  const save = async (promotion: RestaurantPromotion) => {
    const body = promotionRequestBody(promotion);
    const saved = await runIntent(
      intents,
      `promo:upsert:${JSON.stringify(body)}`,
      promotion,
      (intent) => upsertRestaurantPromotion(restaurantId, intent.body, intent.key)
    );
    const next = saved ?? promotion;
    setData((list) => sortPromotions([...(list ?? []).filter((p) => p.code !== next.code), next]));
    return next;
  };

  const submit = () => {
    const checked = validatePromotionForm(form, {
      existing: editing?.mode === "edit" ? editing.promotion : undefined,
      now: new Date(),
    });
    if (!checked.ok) {
      setErrors(checked.errors);
      setFeedback(null);
      return;
    }
    setErrors({});
    void run("save", async () => {
      setFeedback(null);
      try {
        const next = await save(checked.promotion);
        setEditing(null);
        setFeedback({ tone: "success", text: `Promotion ${next.code} enregistrée.` });
      } catch (err) {
        const failure = classifyManageError(err);
        if (failure.code === "promotion_conflict") {
          setErrors({ code: failure.message });
        } else {
          setFeedback({ tone: "error", text: failure.message });
        }
      }
    });
  };

  const toggleActive = (promotion: RestaurantPromotion) => {
    void run(`toggle:${promotion.code}`, async () => {
      if (promotion.active) {
        const confirmed = await confirmAction({
          title: `Désactiver ${promotion.code} ?`,
          message: "Les clients ne pourront plus utiliser ce code. Vous pourrez le réactiver.",
          confirmLabel: "Désactiver",
          destructive: true,
        });
        if (!confirmed) return;
      }
      setFeedback(null);
      try {
        const next = await save({ ...promotion, active: !promotion.active });
        setFeedback({
          tone: "success",
          text: next.active ? `Promotion ${next.code} activée.` : `Promotion ${next.code} désactivée.`,
        });
      } catch (err) {
        setFeedback({ tone: "error", text: classifyManageError(err).message });
      }
    });
  };

  const remove = (promotion: RestaurantPromotion) => {
    void run(`delete:${promotion.code}`, async () => {
      const confirmed = await confirmAction({
        title: `Supprimer ${promotion.code} ?`,
        message: "Le code sera supprimé définitivement. Les clients ne pourront plus l’utiliser.",
        confirmLabel: "Supprimer",
        destructive: true,
      });
      if (!confirmed) return;
      setFeedback(null);
      try {
        await runIntent(intents, `promo:delete:${promotion.code}`, {}, (intent) =>
          deleteRestaurantPromotion(restaurantId, promotion.code, intent.key)
        );
        setData((list) => (list ?? []).filter((p) => p.code !== promotion.code));
        if (editing?.mode === "edit" && editing.promotion.code === promotion.code) closeForm();
        setFeedback({ tone: "success", text: `Promotion ${promotion.code} supprimée.` });
      } catch (err) {
        const failure = classifyManageError(err);
        if (failure.kind === "notfound") {
          setData((list) => (list ?? []).filter((p) => p.code !== promotion.code));
          setFeedback({ tone: "info", text: "Cette promotion n’existe plus." });
        } else {
          setFeedback({ tone: "error", text: failure.message });
        }
      }
    });
  };

  const now = new Date();
  const saving = busy === "save";

  return (
    <PanelGate status={status} message={message} hasData={data !== null} onRetry={() => void reload()}>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <ManageCard title="VOS CODES PROMO">
        {data && data.length === 0 ? (
          <EmptyNote>Aucune promotion pour le moment.</EmptyNote>
        ) : (
          <View className="gap-3">
            {(data ?? []).map((promotion) => {
              const state = promotionState(promotion, now);
              return (
                <View
                  key={promotion.code}
                  className="gap-1.5 rounded-2xl border border-cream-border p-3"
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="flex-1 text-[17px] font-extrabold text-ink">
                      {promotion.code}
                    </Text>
                    <Pill label={PROMOTION_STATE_LABEL[state]} tone={STATE_TONE[state]} />
                  </View>
                  {promotion.description ? (
                    <Text className="text-[15px] font-medium text-ink-soft">
                      {promotion.description}
                    </Text>
                  ) : null}
                  <Text className="text-[15px] font-bold text-ink">{discountLabel(promotion)}</Text>
                  <Text className="text-[14px] font-medium text-ink-muted">
                    {validityLabel(promotion)}
                  </Text>
                  <Text className="text-[14px] font-medium text-ink-muted">
                    {usageLabel(promotion)}
                  </Text>
                  <View className="mt-1.5 flex-row flex-wrap gap-2">
                    <Button
                      label="Modifier"
                      accessibilityLabel={`Modifier la promotion ${promotion.code}`}
                      variant="outline"
                      size="md"
                      disabled={busy !== null}
                      onPress={() => openEdit(promotion)}
                    />
                    <Button
                      label={promotion.active ? "Désactiver" : "Activer"}
                      accessibilityLabel={`${promotion.active ? "Désactiver" : "Activer"} la promotion ${promotion.code}`}
                      variant="outline"
                      size="md"
                      loading={busy === `toggle:${promotion.code}`}
                      disabled={busy !== null}
                      onPress={() => toggleActive(promotion)}
                    />
                    <Button
                      label="Supprimer"
                      accessibilityLabel={`Supprimer la promotion ${promotion.code}`}
                      variant="outline"
                      size="md"
                      loading={busy === `delete:${promotion.code}`}
                      disabled={busy !== null}
                      onPress={() => remove(promotion)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
        {!editing ? (
          <View className="mt-3">
            <Button label="Nouvelle promotion" onPress={openCreate} disabled={busy !== null} />
          </View>
        ) : null}
      </ManageCard>

      {editing ? (
        <ManageCard
          title={editing.mode === "create" ? "NOUVELLE PROMOTION" : `MODIFIER ${editing.promotion.code}`}
        >
          <View className="gap-3">
            {editing.mode === "create" ? (
              <TextField
                label="Code"
                placeholder="BIENVENUE10"
                value={form.code}
                onChangeText={set("code")}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={24}
                error={errors.code}
              />
            ) : (
              <Text className="text-[15px] font-medium text-ink-soft">
                Le code ne peut pas être modifié. Supprimez la promotion pour en créer une autre.
              </Text>
            )}
            <TextField
              label="Description (facultatif)"
              value={form.description}
              onChangeText={set("description")}
              maxLength={PROMOTION_DESCRIPTION_MAX}
            />
            <Text className="text-[15px] font-medium text-ink-soft">
              Les deux remises s’additionnent si vous remplissez les deux.
            </Text>
            <View className="flex-row gap-2.5">
              <TextField
                containerClassName="flex-1"
                label="Remise en %"
                placeholder="10"
                value={form.percent}
                onChangeText={set("percent")}
                keyboardType="decimal-pad"
                maxLength={6}
                error={errors.percent}
              />
              <TextField
                containerClassName="flex-1"
                label="Remise fixe en XAF"
                placeholder="500"
                value={form.amount}
                onChangeText={set("amount")}
                keyboardType="number-pad"
                maxLength={9}
                error={errors.amount}
              />
            </View>
            <TextField
              label="Plafond de la remise en XAF (facultatif)"
              placeholder="2000"
              value={form.cap}
              onChangeText={set("cap")}
              keyboardType="number-pad"
              maxLength={9}
              error={errors.cap}
            />
            <View className="flex-row gap-2.5">
              <TextField
                containerClassName="flex-1"
                label="Utilisations au total (facultatif)"
                value={form.maxUses}
                onChangeText={set("maxUses")}
                keyboardType="number-pad"
                maxLength={7}
                error={errors.maxUses}
              />
              <TextField
                containerClassName="flex-1"
                label="Utilisations par client"
                value={form.maxUsesPerUser}
                onChangeText={set("maxUsesPerUser")}
                keyboardType="number-pad"
                maxLength={4}
                error={errors.maxUsesPerUser}
              />
            </View>
            <View className="flex-row gap-2.5">
              <TextField
                containerClassName="flex-[3]"
                label="Fin de validité, date (facultatif)"
                placeholder="JJ/MM/AAAA"
                value={form.endDate}
                onChangeText={set("endDate")}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                error={errors.endDate}
              />
              <TextField
                containerClassName="flex-[2]"
                label="Fin de validité, heure"
                placeholder="23:59"
                value={form.endTime}
                onChangeText={set("endTime")}
                keyboardType="numbers-and-punctuation"
                maxLength={5}
              />
            </View>
            <Checkbox
              checked={form.active}
              onToggle={() => set("active")(!form.active)}
              label="Promotion active"
            />
            <View className="gap-2">
              <Button
                label="Enregistrer la promotion"
                loading={saving}
                disabled={busy !== null}
                onPress={submit}
              />
              <Button
                label="Annuler"
                variant="outline"
                disabled={busy !== null}
                onPress={closeForm}
              />
            </View>
          </View>
        </ManageCard>
      ) : null}
    </PanelGate>
  );
}
