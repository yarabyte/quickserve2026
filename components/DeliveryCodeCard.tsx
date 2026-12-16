import { useState } from "react";
import { Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Button } from "@/components/ui/Button";
import { getErrorMessage } from "@/context/AuthContext";
import { ApiError } from "@/lib/api/client";
import { refreshDeliveryCode, type DeliveryCode } from "@/lib/api/orders";
import { softShadow } from "@/lib/shadows";

type Props = {
  orderId: string;
  /** Code courant, ou null quand il a expiré. */
  code: DeliveryCode | null;
  expired?: boolean;
  /** Appelé avec le nouveau code après une régénération. */
  onChange: (next: DeliveryCode) => void;
};

/** Même format que le serveur : le QR marche aussi avec un serveur plus ancien. */
function qrValue(code: DeliveryCode) {
  return code.qr_payload || `QS1.${code.order_id}.${code.code}`;
}

function untilLabel(iso: string) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Remise de la commande : le client montre ce QR code au livreur, ou lui donne
 * les 4 caractères. Un code bloqué (5 essais ratés), expiré ou perdu se
 * remplace d'un geste, trois fois au plus.
 */
export function DeliveryCodeCard({ orderId, code, expired = false, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!code && !expired) return null;

  const locked = code?.locked === true;
  const refreshesLeft = code?.refreshes_left ?? (expired ? 3 : undefined);
  const canRefresh = refreshesLeft === undefined || refreshesLeft > 0;
  const needsRefresh = locked || !code;

  const refresh = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await refreshDeliveryCode(orderId, code?.expires_at));
    } catch (err) {
      setError(
        err instanceof ApiError && err.problem.status === 404
          ? "Le code n’est pas encore disponible. Il apparaît quand le livreur est arrivé."
          : getErrorMessage(err)
      );
    } finally {
      setBusy(false);
    }
  };

  const spoken = code ? code.code.split("").join(" ") : "";
  const until = code ? untilLabel(code.expires_at) : null;

  return (
    <View
      style={softShadow}
      className="mb-4 items-center rounded-[20px] border border-cream-border bg-cream-card px-4 py-5"
    >
      <Text className="text-[14px] font-bold tracking-wide text-ink-muted">
        CODE DE REMISE
      </Text>

      {code && !locked ? (
        <>
          <View
            className="mt-3 rounded-2xl bg-white p-3"
            accessible
            accessibilityRole="image"
            accessibilityLabel={`QR code de remise. Code : ${spoken}.`}
          >
            <QRCode
              value={qrValue(code)}
              size={176}
              color="#211C18"
              backgroundColor="#FFFFFF"
              ecl="M"
            />
          </View>
          <Text
            className="mt-3 text-[32px] font-extrabold tracking-[6px] text-ink"
            accessibilityLabel={`Code : ${spoken}`}
          >
            {code.code}
          </Text>
          <Text className="mt-1 text-center text-[14px] font-medium text-ink-muted">
            Montrez ce QR code au livreur, ou donnez-lui ce code, pour confirmer la
            livraison.
          </Text>
          {until ? (
            <Text className="mt-1 text-[13px] font-medium text-ink-muted">
              {`Valable jusqu’à ${until}.`}
            </Text>
          ) : null}
        </>
      ) : (
        <>
          <Text className="mt-2 text-center text-[17px] font-extrabold text-ink">
            {locked ? "Code bloqué" : "Code expiré"}
          </Text>
          <Text className="mt-1 text-center text-[14px] font-medium text-ink-muted">
            {locked
              ? "Le livreur a saisi trop de codes incorrects. Générez-en un nouveau pour finir la livraison."
              : "Le code n’est plus valable. Générez-en un nouveau pour finir la livraison."}
          </Text>
        </>
      )}

      {error ? (
        <Text
          className="mt-3 text-center text-[14px] font-semibold text-red-600"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}

      {canRefresh ? (
        <View className="mt-3 w-full">
          <Button
            label="Générer un nouveau code"
            variant={needsRefresh ? "primary" : "outline"}
            size={needsRefresh ? "lg" : "md"}
            loading={busy}
            onPress={() => void refresh()}
          />
        </View>
      ) : (
        <Text className="mt-3 text-center text-[13px] font-medium text-ink-muted">
          Vous avez déjà généré trois codes. Contactez le support si le livreur ne
          peut toujours pas valider.
        </Text>
      )}
    </View>
  );
}
