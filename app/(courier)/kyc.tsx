import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";
import { RequireRole } from "@/components/AuthSessionGate";
import { BackHeader } from "@/components/courier/BackHeader";
import { CourierScreen } from "@/components/courier/CourierScreen";
import { KycBadge, kycState, kycWord } from "@/components/courier/KycBadge";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { SectionHeader } from "@/components/courier/SectionHeader";
import { CheckCircle, FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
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
import { colors } from "@/lib/design/tokens";

type DocSlot = {
  key: string;
  label: string;
  hint: string;
  optional?: boolean;
  uri?: string;
  ref?: string;
  uploading?: boolean;
  failed?: boolean;
};

const INITIAL_DOCS: DocSlot[] = [
  {
    key: "id",
    label: "Pièce d’identité",
    hint: "Recto ou page avec photo. JPEG, PNG, WebP ou PDF.",
    optional: true,
  },
  {
    key: "permit",
    label: "Permis ou justificatif",
    hint: "Facultatif.",
    optional: true,
  },
];

/** Short pause after upload so ClamAV can leave `av_status: pending` (§4.3). */
const AV_COOLDOWN_MS = 8_000;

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
  const [message, setMessageText] = useState("");
  const [messageTone, setMessageTone] = useState<"error" | "info">("error");
  const setMessage = (text: string, tone: "error" | "info" = "error") => {
    setMessageText(text);
    setMessageTone(tone);
  };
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
      "Document envoyé. Attendez la fin du scan antivirus avant d’envoyer le dossier.",
      "info"
    );
  };

  const pickAndUpload = async (key: string) => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Autorisation requise",
        "Autorisez l’accès à vos photos pour envoyer votre dossier."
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
          ? { ...d, uri: asset.uri, uploading: true, ref: undefined, failed: false }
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
          d.key === key ? { ...d, uploading: false, uri: undefined, failed: true } : d
        )
      );
      if (err instanceof ApiError) {
        if (err.problem.code === "body_too_large") {
          setMessage("Fichier trop lourd. Réduisez la taille de l’image (15 Mo maximum).");
          return;
        }
        if (err.problem.code === "file_type_not_allowed") {
          setMessage("Type de fichier refusé. Utilisez JPEG, PNG, WebP ou PDF.");
          return;
        }
        if (
          err.problem.code === "media_storage_unavailable" ||
          err.problem.code === "media_upload_failed" ||
          err.problem.code === "antivirus_unavailable"
        ) {
          setMessage("Envoi momentanément indisponible. Réessayez dans un instant.");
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
      setMessage(`Scan antivirus en cours. Réessayez dans ${cooldownLeft} s.`);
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
          ? "Votre dossier est en cours de vérification. Vous pourrez passer en ligne dès qu’il sera validé."
          : kycWord(courier.kyc_status),
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.problem.code === "courier_kyc_document_invalid"
      ) {
        startAvCooldown();
        setMessage(
          "Le document est encore en cours d’analyse. Patientez un instant puis réessayez."
        );
      } else {
        setMessage(getErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const busy = docs.some((d) => d.uploading) || submitting;
  const hasRef = docs.some((d) => d.ref);
  const submitBlockedByAv = hasRef && cooldownLeft > 0;
  const state = kycState(kycStatus);
  const alreadySubmitted = state === "submitted" || state === "validated";
  const scanning = waitingAv || cooldownLeft > 0;

  const statusBody =
    state === "validated"
      ? "Votre identité est validée. Vous pouvez passer en ligne."
      : state === "submitted"
        ? "Nous examinons vos documents. Vous pourrez passer en ligne dès la validation."
        : state === "rejected"
          ? "Votre dossier a été refusé. Envoyez de nouveaux documents."
          : "Envoyez vos documents pour pouvoir passer en ligne.";

  const steps = [
    {
      label: "Ajouter vos documents",
      status: hasRef ? "Fait" : "À faire",
      done: hasRef,
    },
    {
      label: "Attendre le scan de sécurité",
      status: !hasRef ? "En attente" : cooldownLeft > 0 ? `${cooldownLeft} s` : "Fait",
      done: hasRef && cooldownLeft === 0,
    },
    {
      label: "Envoyer le dossier",
      status: alreadySubmitted ? "Fait" : "À faire",
      done: alreadySubmitted,
    },
  ];

  const primaryLabel = submitBlockedByAv
    ? `Scan en cours… ${cooldownLeft} s`
    : alreadySubmitted
      ? "Renvoyer mon dossier"
      : "Envoyer mon dossier";

  return (
    <CourierScreen
      keyboard
      header={
        <BackHeader
          title="Vérification d’identité"
          subtitle={profile.name || profile.email || profile.phone || undefined}
        />
      }
      footer={
        <View className="gap-1">
          <Button
            label={primaryLabel}
            variant="primary"
            loading={submitting}
            onPress={() => void submit()}
            disabled={busy || submitBlockedByAv || !hasRef}
          />
          {!hasRef ? (
            <Button
              label="Envoyer sans document"
              variant="ghost"
              onPress={() => void submit()}
              disabled={busy}
            />
          ) : null}
        </View>
      }
      gap={14}
    >
      <View className="gap-3 rounded-card border border-night-border bg-night-card p-4">
        <KycBadge status={kycStatus} />
        <Text className="text-body font-medium leading-5 text-cloud-muted">{statusBody}</Text>
      </View>

      <SectionHeader title="Étapes" variant="label" />
      <View className="overflow-hidden rounded-card border border-night-border bg-night-card">
        {steps.map((step, i) => (
          <View
            key={step.label}
            accessible
            accessibilityLabel={`Étape ${i + 1} : ${step.label}. ${step.status}`}
            className={`min-h-[52px] flex-row items-center gap-3 px-4 py-3 ${
              i > 0 ? "border-t border-night-border" : ""
            }`}
          >
            <View
              className={`h-7 w-7 items-center justify-center rounded-full ${
                step.done ? "bg-success/15" : "bg-night-well"
              }`}
            >
              {step.done ? (
                <CheckCircle size={16} color={colors.success} />
              ) : (
                <Text className="text-caption font-extrabold text-cloud-muted">{i + 1}</Text>
              )}
            </View>
            <Text numberOfLines={2} className="min-w-0 flex-1 text-body font-semibold text-cloud">
              {step.label}
            </Text>
            <Text
              className={`text-caption font-bold ${step.done ? "text-success" : "text-cloud-faint"}`}
            >
              {step.status}
            </Text>
          </View>
        ))}
      </View>

      <SectionHeader title="Documents" variant="label" />
      {docs.map((doc) => {
        const filled = !!doc.ref;
        const stateText = doc.uploading
          ? "Envoi en cours…"
          : doc.failed
            ? "L’envoi a échoué. Réessayez."
            : filled
              ? "Document envoyé"
              : doc.hint;
        const border = filled
          ? "border-success/30 bg-success/10"
          : doc.failed
            ? "border-red-400/40 bg-red-500/10"
            : "border-dashed border-night-border bg-night-card";
        const action = doc.uploading ? "" : filled ? "Remplacer" : doc.failed ? "Réessayer" : "Ajouter";
        return (
          <Pressable
            key={doc.key}
            onPress={() => void pickAndUpload(doc.key)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`${doc.label}. ${stateText}. ${action}`}
            accessibilityState={{ disabled: busy, busy: !!doc.uploading }}
            className={`min-h-[84px] flex-row items-center gap-3.5 rounded-card border p-4 active:opacity-85 ${border}`}
          >
            <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-chip bg-night-well">
              {doc.uploading ? (
                <ActivityIndicator color={colors.brand} />
              ) : doc.uri && filled ? (
                <Image source={{ uri: doc.uri }} style={{ width: 56, height: 56 }} contentFit="cover" />
              ) : filled ? (
                <CheckCircle size={24} color={colors.success} />
              ) : (
                <FileText size={22} color={doc.failed ? colors.cloud : colors.brand} />
              )}
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={2} className="text-bodyLg font-extrabold text-cloud">
                {doc.label}
              </Text>
              <Text
                numberOfLines={3}
                className={`mt-0.5 text-caption font-medium ${
                  doc.failed ? "text-red-400" : filled ? "text-success" : "text-cloud-muted"
                }`}
              >
                {stateText}
              </Text>
            </View>
            {action ? <Text className="text-body font-bold text-brand">{action}</Text> : null}
          </Pressable>
        );
      })}

      {scanning ? (
        <NoticeCard
          tone="warning"
          title="Scan de sécurité"
          body={
            cooldownLeft > 0
              ? `Vous pourrez envoyer le dossier dans ${cooldownLeft} s.`
              : "Scan terminé. Vous pouvez envoyer le dossier."
          }
        />
      ) : null}

      {message ? (
        <NoticeCard
          tone={messageTone === "error" ? "warning" : "neutral"}
          title={messageTone === "error" ? "Un problème est survenu" : "Information"}
          body={message}
        />
      ) : null}
    </CourierScreen>
  );
}
