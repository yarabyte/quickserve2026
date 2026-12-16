import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

type Props = {
  visible: boolean;
  /** Called once per scan, with the raw text of the QR code. */
  onScanned: (data: string) => void;
  onClose: () => void;
  /** Short line shown under the frame, e.g. why a scan was rejected. */
  hint?: string | null;
};

const FRAME = 240;

/**
 * Full-screen QR scanner. Asks for the camera only when opened, reports one
 * scan at a time (the camera fires the same code many times a second) and
 * leaves the decision to the caller, which can show a hint and keep scanning.
 */
export function QrScannerModal({ visible, onScanned, onClose, hint }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const locked = useRef(false);

  useEffect(() => {
    if (!visible) {
      locked.current = false;
      setTorch(false);
      return;
    }
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // A rejected scan unlocks after a moment so the courier can try again
  // without the same wrong code firing in a loop.
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => {
      locked.current = false;
    }, 1500);
    return () => clearTimeout(t);
  }, [hint]);

  const granted = permission?.granted === true;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View className="flex-1 bg-night-bg">
        {granted ? (
          <CameraView
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              if (locked.current) return;
              locked.current = true;
              onScanned(data);
            }}
          />
        ) : null}

        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center"
        >
          {granted ? (
            <View
              style={{ width: FRAME, height: FRAME }}
              className="rounded-sheet border-4 border-white/90"
            />
          ) : null}
        </View>

        <View
          className="absolute left-0 right-0 items-center px-screen"
          style={{ top: insets.top + 16 }}
        >
          <Text className="rounded-full bg-night-bg/80 px-4 py-2 text-body font-bold text-cloud">
            Scannez le QR code affiché chez le client
          </Text>
        </View>

        {granted ? (
          <View
            className="absolute left-0 right-0 items-center px-screen"
            style={{ top: "50%", marginTop: FRAME / 2 + 20 }}
          >
            <Text
              className={`text-center text-body font-semibold ${hint ? "text-amber" : "text-cloud"}`}
              accessibilityLiveRegion="polite"
            >
              {hint ?? "Cadrez le code dans le carré."}
            </Text>
          </View>
        ) : (
          <View className="flex-1 items-center justify-center gap-4 px-screen">
            <Text className="text-center text-heading font-extrabold text-cloud">
              Caméra nécessaire
            </Text>
            <Text className="text-center text-body font-medium text-cloud-muted">
              {permission && !permission.canAskAgain
                ? "L’accès à la caméra est refusé. Autorisez-le dans les réglages, ou saisissez le code à la main."
                : "Autorisez la caméra pour scanner le QR code du client, ou saisissez le code à la main."}
            </Text>
            {permission && !permission.canAskAgain ? (
              <Button
                label="Ouvrir les réglages"
                variant="night"
                onPress={() => void Linking.openSettings()}
              />
            ) : (
              <Button
                label="Autoriser la caméra"
                variant="primary"
                onPress={() => void requestPermission()}
              />
            )}
          </View>
        )}

        <View
          className="absolute bottom-0 left-0 right-0 flex-row gap-3 px-screen"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        >
          {granted && Platform.OS !== "web" ? (
            <Pressable
              onPress={() => setTorch((v) => !v)}
              accessibilityRole="switch"
              accessibilityState={{ checked: torch }}
              accessibilityLabel="Lampe torche"
              className="min-h-[52px] flex-1 items-center justify-center rounded-control border border-night-border bg-night-card active:opacity-80"
            >
              <Text className="text-body font-bold text-cloud">
                {torch ? "Éteindre la lampe" : "Allumer la lampe"}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Fermer le scanner et saisir le code"
            className="min-h-[52px] flex-1 items-center justify-center rounded-control bg-brand active:opacity-80"
          >
            <Text className="text-body font-extrabold text-white">Saisir le code</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
