import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { ManageCard, Notice, PanelGate, Pill, type NoticeTone } from "@/components/restaurant/ManageUi";
import {
  SLA_CHOICES,
  classifyManageError,
  formatDateTimeFr,
  formatSla,
} from "@/components/restaurant/manageHelpers";
import { useBusy, useIntents, usePanelData } from "@/components/restaurant/usePanelData";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { runIntent } from "@/lib/api/intent";
import {
  getOperationSettings,
  updateOperationSettings,
} from "@/lib/api/restaurantPartner";

/**
 * Réglages d'exploitation : état de prise de commandes (lecture) et délai
 * d'acceptation (écriture, propriétaire seulement).
 */
export function OperationSettingsPanel({ restaurantId }: { restaurantId: string }) {
  const load = useCallback(() => getOperationSettings(restaurantId), [restaurantId]);
  const { status, data, message, reload, setData } = usePanelData(load);
  const { busy, run } = useBusy();
  const intents = useIntents();

  const [choice, setChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; text: string } | null>(null);

  // Le choix suit le serveur tant que l'utilisateur n'a rien modifié.
  const serverSla = data?.acceptanceSlaSec ?? null;
  useEffect(() => {
    setChoice(serverSla);
  }, [serverSla]);

  const changed = choice !== null && serverSla !== null && choice !== serverSla;

  const save = () => {
    if (choice === null || !changed) return;
    const sla = choice;
    void run("save", async () => {
      setFeedback(null);
      try {
        const next = await runIntent(intents, `sla:${sla}`, { acceptanceSlaSec: sla }, (intent) =>
          updateOperationSettings(restaurantId, intent.body, intent.key)
        );
        setData(next);
        setFeedback({ tone: "success", text: "Délai d’acceptation enregistré." });
      } catch (err) {
        const failure = classifyManageError(err, { ownerOnly: true });
        setFeedback({
          tone: "error",
          text:
            failure.kind === "forbidden"
              ? "Seul le propriétaire peut modifier ce réglage."
              : failure.message,
        });
      }
    });
  };

  const accepting = data?.acceptingOrders;
  const paused = data?.pausedUntil ? formatDateTimeFr(data.pausedUntil) : "";

  return (
    <PanelGate status={status} message={message} hasData={data !== null} onRetry={() => void reload()}>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <ManageCard title="PRISE DE COMMANDES">
        <Pill
          label={accepting === true ? "Ouverte" : accepting === false ? "En pause" : "État inconnu"}
          tone={accepting === true ? "success" : accepting === false ? "warn" : "muted"}
        />
        {accepting === false && paused ? (
          <Text className="mt-2 text-[15px] font-medium text-ink-soft">Jusqu’au {paused}</Text>
        ) : null}
        {accepting === false && data?.pauseReason ? (
          <Text className="mt-1 text-[15px] font-medium text-ink-soft">{data.pauseReason}</Text>
        ) : null}
      </ManageCard>

      <ManageCard title="DÉLAI D’ACCEPTATION">
        <Text className="mb-3 text-[15px] font-medium text-ink-soft">
          Temps dont votre cuisine dispose pour accepter une commande payée. Entre 2 et 5 minutes.
        </Text>
        {serverSla !== null ? (
          <Text className="mb-3 text-[16px] font-bold text-ink">
            Réglage actuel : {formatSla(serverSla)}
          </Text>
        ) : null}
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="Délai d’acceptation"
          className="flex-row flex-wrap gap-2"
        >
          {SLA_CHOICES.map((sec) => (
            <Chip
              key={sec}
              label={formatSla(sec)}
              selected={choice === sec}
              accessibilityRole="radio"
              onPress={() => {
                if (busy === null) setChoice(sec);
              }}
            />
          ))}
        </View>
        <View className="mt-4">
          <Button
            label="Enregistrer le délai"
            loading={busy === "save"}
            disabled={!changed || busy !== null}
            onPress={save}
          />
        </View>
      </ManageCard>
    </PanelGate>
  );
}
