import { useState } from "react";
import { TextInput, View } from "react-native";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { QrScannerModal } from "@/components/courier/QrScannerModal";
import { Banknote, QrCode } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Text } from "@/components/ui/Text";
import { cashChange, parseAmount, quickAmounts } from "@/lib/courier/cash";
import { readDeliveryQr, sanitizeDeliveryCode } from "@/lib/delivery/qr";
import { colors } from "@/lib/design/tokens";
import { formatAmount, formatPrice } from "@/lib/format";
import type { NavHandover, NavPayment } from "@/lib/nav/parse";

export type HandoverSubmit = { code?: string; cashReceived?: number };

type Props = {
  orderId?: string;
  /** Consignes saisies par le client. */
  notes?: string;
  payment?: NavPayment;
  handover?: NavHandover;
  /** Code déjà accepté (ici ou côté serveur) : il ne reste que la clôture. */
  codeAccepted: boolean;
  busy: boolean;
  /** Message de la dernière tentative refusée. */
  error?: string | null;
  onSubmit: (input: HandoverSubmit) => void;
  /** Relit l'état de la remise (le client a pu afficher un nouveau code). */
  onRefresh: () => void;
};

/**
 * Remise au client en un seul écran : consignes, espèces à encaisser, code.
 * Le livreur scanne le QR du client ou tape les 4 caractères, saisit le
 * montant reçu s'il y a des espèces, puis valide une fois : le code est vérifié
 * et la course close dans la foulée.
 */
export function HandoverPanel({
  orderId,
  notes,
  payment,
  handover,
  codeAccepted,
  busy,
  error,
  onSubmit,
  onRefresh,
}: Props) {
  const [code, setCode] = useState("");
  const [receivedText, setReceivedText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [scanned, setScanned] = useState(false);

  const cashDue =
    payment?.method === "cash" && (payment.amountToCollect ?? 0) > 0
      ? payment.amountToCollect!
      : null;
  const received = parseAmount(receivedText);
  const cashOk = cashDue === null || (received !== null && received >= cashDue);
  const change = cashDue !== null && received !== null ? cashChange(cashDue, received) : 0;
  const missing = cashDue !== null && received !== null && received < cashDue;
  const locked = handover?.locked === true && !codeAccepted;
  const attemptsLeft = handover?.attemptsLeft ?? 5;
  const codeReady = codeAccepted || code.length === 4;
  const canSubmit = !busy && cashOk && !locked && codeReady;

  const submit = (nextCode?: string) => {
    onSubmit({
      code: codeAccepted ? undefined : (nextCode ?? code),
      cashReceived: cashDue !== null && received !== null ? received : undefined,
    });
  };

  const onScanned = (data: string) => {
    const result = readDeliveryQr(data, orderId);
    if (!result.ok) {
      setScanHint(
        result.reason === "wrong_order"
          ? "Ce QR code est celui d’une autre commande."
          : "Ce n’est pas un QR code de remise Quick Serve."
      );
      return;
    }
    setScanHint(null);
    setScanning(false);
    setCode(result.code);
    setScanned(true);
    // Sans espèces à compter, scanner suffit : on valide tout de suite.
    if (cashDue === null && !busy && !locked) submit(result.code);
  };

  return (
    <View className="gap-3">
      {notes ? (
        <NoticeCard tone="neutral" title="Consignes du client" body={notes} />
      ) : null}

      {cashDue !== null ? (
        <View className="rounded-tile border border-night-border bg-night-bg p-4">
          <View className="flex-row items-center gap-2">
            <Banknote size={20} color={colors.amber} />
            <Text className="text-small font-semibold text-cloud-muted">
              Espèces à encaisser
            </Text>
          </View>
          <Text
            className="mt-1 text-display font-extrabold text-cloud"
            accessibilityLabel={`${formatAmount(cashDue)} francs CFA à encaisser`}
          >
            {formatPrice(cashDue)}
          </Text>

          <Text className="mb-1.5 mt-3 text-small font-semibold text-cloud-muted">
            Montant remis par le client
          </Text>
          <View className="mb-2 flex-row flex-wrap gap-2">
            {quickAmounts(cashDue).map((amount) => (
              <Chip
                key={amount}
                tone="night"
                label={amount === cashDue ? `Compte juste` : formatAmount(amount)}
                accessibilityLabel={
                  amount === cashDue
                    ? `Compte juste, ${formatAmount(amount)} francs`
                    : `${formatAmount(amount)} francs`
                }
                selected={received === amount}
                onPress={() => setReceivedText(String(amount))}
              />
            ))}
          </View>
          <TextInput
            value={receivedText}
            onChangeText={(v) => setReceivedText(v.replace(/[^\d\s]/g, ""))}
            keyboardType="number-pad"
            placeholder="Autre montant"
            placeholderTextColor={colors.cloudFaint}
            accessibilityLabel="Montant remis par le client, en francs CFA"
            className="h-[52px] rounded-control border border-night-border bg-night-card px-4 text-heading font-extrabold text-cloud"
          />
          {missing ? (
            <Text
              className="mt-2 text-body font-bold text-red-400"
              accessibilityLiveRegion="polite"
            >
              {`Il manque ${formatPrice(cashDue - (received ?? 0))}.`}
            </Text>
          ) : change > 0 ? (
            <Text
              className="mt-2 text-body font-bold text-amber"
              accessibilityLiveRegion="polite"
            >
              {`Monnaie à rendre : ${formatPrice(change)}`}
            </Text>
          ) : received !== null ? (
            <Text className="mt-2 text-body font-bold text-success" accessibilityLiveRegion="polite">
              Compte juste.
            </Text>
          ) : null}
        </View>
      ) : payment?.method && payment.method !== "cash" ? (
        <Text className="text-caption font-medium text-cloud-faint">
          Commande déjà payée en ligne : rien à encaisser.
        </Text>
      ) : null}

      {codeAccepted ? (
        <Text className="text-caption font-medium text-cloud-faint">
          Le code du client est validé. Il reste à terminer la course.
        </Text>
      ) : locked ? (
        <NoticeCard
          tone="warning"
          title="Code bloqué"
          body="Trop d’essais. Demandez au client d’afficher un nouveau code dans son application, puis revenez ici."
          action={{ label: "Le client a un nouveau code", onPress: onRefresh }}
        />
      ) : (
        <View>
          <Button
            label={scanned ? "Scanner un autre QR code" : "Scanner le QR code du client"}
            variant={scanned ? "night" : "primary"}
            icon={<QrCode size={20} color={colors.white} />}
            disabled={busy}
            onPress={() => {
              setScanHint(null);
              setScanning(true);
            }}
          />
          <Text className="mb-1 mt-3 text-small font-semibold text-cloud-muted">
            Ou code à 4 caractères
          </Text>
          <TextInput
            value={code}
            onChangeText={(v) => {
              setCode(sanitizeDeliveryCode(v));
              setScanned(false);
            }}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={4}
            placeholder="----"
            placeholderTextColor={colors.cloudFaint}
            accessibilityLabel="Code de livraison à 4 caractères"
            className="h-[56px] rounded-control border border-night-border bg-night-bg text-center text-heading font-extrabold tracking-[8px] text-cloud"
          />
          {attemptsLeft < 5 ? (
            <Text className="mt-2 text-caption font-semibold text-amber">
              {`Il vous reste ${attemptsLeft} essai${attemptsLeft > 1 ? "s" : ""}.`}
            </Text>
          ) : null}
          <Text className="mt-2 text-caption font-medium text-cloud-faint">
            Le client n’a plus son code ? Il peut en afficher un nouveau dans son
            application.
          </Text>
        </View>
      )}

      {error ? (
        <Text
          className="text-body font-bold text-red-400"
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {error}
        </Text>
      ) : null}

      <Button
        label={codeAccepted ? "Terminer la course" : "Valider la remise"}
        variant="success"
        loading={busy}
        disabled={!canSubmit}
        onPress={() => submit()}
      />
      {cashDue !== null && !cashOk && received === null ? (
        <Text className="-mt-1 text-center text-caption font-medium text-cloud-faint">
          Indiquez le montant remis par le client pour valider.
        </Text>
      ) : null}

      <QrScannerModal
        visible={scanning}
        hint={scanHint}
        onScanned={onScanned}
        onClose={() => setScanning(false)}
      />
    </View>
  );
}
