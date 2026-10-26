import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { RequireRole } from "@/components/AuthSessionGate";
import { CheckCircle, FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { getErrorMessage, useAuth } from "@/context/AuthContext";
import { useProfile } from "@/context/ProfileContext";
import { ApiError } from "@/lib/api/client";
import {
  submitCourierKyc,
  uploadCourierKycDocument,
} from "@/lib/api/courier";
import {
  loadCourierKycRecord,
  saveCourierKycRecord,
} from "@/lib/auth/courierKycStorage";

type DocSlot = {
  key: string;
  label: string;
  hint: string;
  uri?: string;
  ref?: string;
  uploading?: boolean;
};

const INITIAL_DOCS: DocSlot[] = [
  {
    key: "id",
    label: "Pièce d’identité",
    hint: "Recto ou page photo — JPEG, PNG, WebP ou PDF",
  },
  {
    key: "permit",
    label: "Permis / justificatif",
    hint: "Optionnel — le serveur accepte aussi un dossier vide",
  },
];

/** Short pause after upload so ClamAV can leave `av_status: pending` (§4.3). */
const AV_COOLDOWN_MS = 8_000;

function kycLabel(status: string | null) {
  switch (status) {
    case "validated":
    case "approved":
      return "Dossier validé";
    case "submitted":
      return "Dossier envoyé";
    case "rejected":
      return "Dossier refusé";
    case "pending":
      return "Dossier à envoyer";
    default:
      return null;
  }
}

export default function CourierKycScreen() {
  return (
    <RequireRole role="courier">
      <CourierKycInner />
    </RequireRole>
  );
}

function CourierKycInner() {
  const { session } = useAuth();
  const { profile, updateProfile } = useProfile();
  const [docs, setDocs] = useState<DocSlot[]>(INITIAL_DOCS);
  const [kycStatus, setKycStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [waitingAv, setWaitingAv] = useState(false);
  const [avReadyAt, setAvReadyAt] = useState<number | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [message, setMessage] = useState("");
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const accountId = session?.accountId;
    if (!accountId) return;
    void loadCourierKycRecord(accountId).then((record) => {
      if (!record) return;
      setKycStatus(record.status);
      if (record.documentRefs.length) {
        setDocs((prev) =>
          prev.map((doc, index) => ({
            ...doc,
            ref: record.documentRefs[index] || doc.ref,
          }))
        );
      }
    });
  }, [session?.accountId]);

  useEffect(() => {
    if (!avReadyAt) {
      setCooldownLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((avReadyAt - Date.now()) / 1000));
      setCooldownLeft(left);
      if (left <= 0) {
        setWaitingAv(false);
        if (cooldownTimer.current) {
          clearInterval(cooldownTimer.current);
          cooldownTimer.current = null;
        }
      }
    };
    tick();
    cooldownTimer.current = setInterval(tick, 500);
    return () => {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    };
  }, [avReadyAt]);

  const persistRefs = async (nextDocs: DocSlot[], status = kycStatus) => {
    const accountId = session?.accountId;
    if (!accountId) return;
    const existing = await loadCourierKycRecord(accountId);
    await saveCourierKycRecord(accountId, {
      status: status || existing?.status || "pending",
      documentRefs: nextDocs.map((d) => d.ref).filter((r): r is string => !!r),
      displayName: existing?.displayName,
      vehicle: existing?.vehicle,
    });
  };

  const startAvCooldown = () => {
    setWaitingAv(true);
    setAvReadyAt(Date.now() + AV_COOLDOWN_MS);
    setMessage(
      "Document envoyé. Attends la fin du scan antivirus avant de soumettre."
    );
  };

  const pickAndUpload = async (key: string) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission requise",
        "Autorise l’accès à tes photos pour envoyer ton dossier KYC."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]?.uri) return;

    const asset = result.assets[0];
    setDocs((prev) =>
      prev.map((d) =>
        d.key === key
          ? { ...d, uri: asset.uri, uploading: true, ref: undefined }
          : d
      )
    );
    setMessage("");

    try {
      const uploaded = await uploadCourierKycDocument({
        fileUri: asset.uri,
        mimeType: asset.mimeType ?? "image/jpeg",
        fileName: asset.fileName ?? `${key}.jpg`,
      });
      // Keep `ref` only — never cache the short-lived presigned `url` (§2.5).
      let nextDocs: DocSlot[] = [];
      setDocs((prev) => {
        nextDocs = prev.map((d) =>
          d.key === key
            ? { ...d, uploading: false, ref: uploaded.ref, uri: asset.uri }
            : d
        );
        return nextDocs;
      });
      await persistRefs(nextDocs);
      startAvCooldown();
    } catch (err) {
      setDocs((prev) =>
        prev.map((d) =>
          d.key === key ? { ...d, uploading: false, uri: undefined } : d
        )
      );
      if (err instanceof ApiError) {
        if (err.problem.code === "body_too_large") {
          setMessage("Fichier trop lourd. Compresse l’image (max ~15 Mo).");
          return;
        }
        if (err.problem.code === "file_type_not_allowed") {
          setMessage("Type de fichier refusé. Utilise JPEG, PNG, WebP ou PDF.");
          return;
        }
        if (
          err.problem.code === "media_storage_unavailable" ||
          err.problem.code === "media_upload_failed" ||
          err.problem.code === "antivirus_unavailable"
        ) {
          setMessage("Service d’upload indisponible. Réessaie dans un instant.");
          return;
        }
      }
      setMessage(getErrorMessage(err));
    }
  };

  const submit = async () => {
    const accountId = session?.accountId;
    if (!accountId) return;

    // Empty refs are accepted for couriers (§4.3) — unlike restaurants.
    const refs = docs.map((d) => d.ref).filter((r): r is string => !!r);
    if (refs.length > 0 && cooldownLeft > 0) {
      setMessage(`Scan antivirus en cours — réessaie dans ${cooldownLeft} s.`);
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const courier = await submitCourierKyc(refs);
      await saveCourierKycRecord(accountId, {
        status: courier.kyc_status,
        documentRefs: refs,
        displayName: courier.display_name,
        vehicle: courier.vehicle,
      });
      setKycStatus(courier.kyc_status);
      if (courier.display_name?.trim()) {
        await updateProfile({ name: courier.display_name.trim() });
      }
      setWaitingAv(false);
      setAvReadyAt(null);
      Alert.alert(
        "Dossier envoyé",
        courier.kyc_status === "submitted"
          ? "Ton KYC est en cours de validation. Retente « En ligne » une fois validé — c’est le seul signal officiel."
          : `Statut : ${courier.kyc_status}`,
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.problem.code === "courier_kyc_document_invalid"
      ) {
        startAvCooldown();
        setMessage(
          "Document encore en scan (ou ref invalide). Attends puis réessaie."
        );
      } else {
        setMessage(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const busy = docs.some((d) => d.uploading) || submitting;
  const submitBlockedByAv = docs.some((d) => d.ref) && cooldownLeft > 0;
  const statusLabel = kycLabel(kycStatus);
  const alreadySubmitted =
    kycStatus === "submitted" ||
    kycStatus === "validated" ||
    kycStatus === "approved";

  return (
    <View className="flex-1 bg-night-bg">
      <ScreenHeader title="Vérification KYC" tone="night" />
      <SafeAreaView className="flex-1" edges={["bottom"]}>
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 22, paddingBottom: 32, gap: 14 }}
          showsVerticalScrollIndicator={false}
        >
          <View className="rounded-[22px] border border-night-border bg-night-card p-4">
            <Text className="text-[16px] font-extrabold text-cloud">
              {profile.name || "Dossier livreur"}
            </Text>
            <Text className="mt-0.5 text-[13px] font-medium text-cloud-muted">
              {profile.email || profile.phone || "Compte coursier"}
            </Text>
            <Text className="mt-2 text-[13px] font-medium leading-5 text-cloud-muted">
              Les documents sont optionnels. S’il y en a, attends le scan
              antivirus avant d’envoyer — il n’y a pas de notification serveur.
            </Text>
            {statusLabel ? (
              <View className="mt-3 self-start rounded-full bg-brand/20 px-3 py-1">
                <Text className="text-[12px] font-bold text-brand">
                  {statusLabel}
                </Text>
              </View>
            ) : null}
          </View>

          {docs.map((doc) => (
            <Pressable
              key={doc.key}
              onPress={() => void pickAndUpload(doc.key)}
              disabled={busy}
              className={`rounded-[22px] border p-4 active:opacity-90 ${
                doc.ref
                  ? "border-success/30 bg-success/10"
                  : "border-night-border bg-night-card"
              }`}
            >
              <View className="flex-row items-center gap-3">
                <View className="h-11 w-11 items-center justify-center rounded-[13px] bg-night-well">
                  {doc.uploading ? (
                    <ActivityIndicator color="#EE5A24" />
                  ) : doc.ref ? (
                    <CheckCircle size={22} color="#17B877" />
                  ) : (
                    <FileText size={20} color="#EE5A24" />
                  )}
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[15px] font-extrabold text-cloud">
                    {doc.label}
                  </Text>
                  <Text className="mt-0.5 text-[12px] font-medium text-cloud-muted">
                    {doc.ref
                      ? "Document envoyé — tu peux le remplacer"
                      : doc.hint}
                  </Text>
                </View>
                <Text className="text-[13px] font-bold text-brand">
                  {doc.ref ? "Remplacer" : "Ajouter"}
                </Text>
              </View>
            </Pressable>
          ))}

          {message ? (
            <Text className="text-[13px] font-semibold text-cloud-muted">
              {message}
            </Text>
          ) : null}

          {waitingAv || cooldownLeft > 0 ? (
            <View className="rounded-[16px] bg-amber/15 px-3.5 py-3">
              <Text className="text-[13px] font-extrabold text-cloud">
                Vérification du fichier
              </Text>
              <Text className="mt-0.5 text-[12px] font-medium text-cloud-muted">
                {cooldownLeft > 0
                  ? `Scan antivirus… tu pourras soumettre dans ${cooldownLeft} s.`
                  : "Scan terminé. Tu peux envoyer le dossier."}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <View className="border-t border-night-border px-[22px] pb-3 pt-3.5 gap-2.5">
          <Button
            label={
              submitBlockedByAv
                ? `Scan du document… ${cooldownLeft} s`
                : alreadySubmitted
                  ? "Resoumettre le dossier"
                  : "Soumettre le dossier"
            }
            variant="success"
            loading={submitting}
            onPress={() => void submit()}
            disabled={busy || submitBlockedByAv}
          />
          <Button
            label="Soumettre sans document"
            variant="ghost"
            onPress={() => void submit()}
            disabled={busy || docs.some((d) => d.ref)}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}
