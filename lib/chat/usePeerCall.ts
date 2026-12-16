import { useCallback, useRef, useState } from "react";
import { Alert, Linking } from "react-native";
import { getOrderContact, isChatClosed, isChatUnavailable } from "@/lib/api/chat";
import { telUrl } from "@/lib/chat/contact";

/**
 * Appel de l'autre personne de la commande. Le numéro est demandé au moment du
 * toucher : le serveur le refuse (409) quand la livraison est terminée.
 */
export function usePeerCall(orderId: string | undefined) {
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const call = useCallback(async () => {
    if (!orderId || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const contact = await getOrderContact(orderId);
      const url = telUrl(contact?.phone);
      if (!url) {
        Alert.alert("Appel impossible", "Aucun numéro n’est disponible pour cette personne.");
        return;
      }
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert(
        "Appel impossible",
        isChatClosed(err)
          ? "Le contact est fermé : la livraison est terminée."
          : isChatUnavailable(err)
            ? "L’appel n’est pas disponible pour cette commande."
            : "Impossible de joindre cette personne pour le moment. Réessayez."
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, [orderId]);

  return { call, busy };
}
