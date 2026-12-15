import { View } from "react-native";
import { CheckCircle, Clock, Shield } from "@/components/icons";
import { Text } from "@/components/ui/Text";
import { colors } from "@/lib/design/tokens";

export type KycState = "validated" | "submitted" | "rejected" | "pending" | "none";

export function kycState(status: string | null | undefined): KycState {
  switch (status) {
    case "validated":
    case "approved":
      return "validated";
    case "submitted":
      return "submitted";
    case "rejected":
      return "rejected";
    case "pending":
      return "pending";
    default:
      return "none";
  }
}

const META: Record<
  KycState,
  { label: string; box: string; text: string; icon: "check" | "clock" | "shield"; color: string }
> = {
  validated: {
    label: "Identité validée",
    box: "bg-success/15",
    text: "text-success",
    icon: "check",
    color: colors.success,
  },
  submitted: {
    label: "En cours de vérification",
    box: "bg-amber/15",
    text: "text-amber",
    icon: "clock",
    color: colors.amber,
  },
  rejected: {
    label: "Dossier refusé",
    box: "bg-red-500/15",
    text: "text-red-400",
    icon: "shield",
    color: colors.cloud,
  },
  pending: {
    label: "Dossier à envoyer",
    box: "bg-brand/15",
    text: "text-brand",
    icon: "shield",
    color: colors.brand,
  },
  none: {
    label: "Dossier à envoyer",
    box: "bg-brand/15",
    text: "text-brand",
    icon: "shield",
    color: colors.brand,
  },
};

export function kycWord(status: string | null | undefined) {
  return META[kycState(status)].label;
}

/** Status pill: icon + word + colour, so the state never relies on colour alone. */
export function KycBadge({ status }: { status: string | null | undefined }) {
  const m = META[kycState(status)];
  const Icon = m.icon === "check" ? CheckCircle : m.icon === "clock" ? Clock : Shield;
  return (
    <View
      accessible
      accessibilityLabel={`Vérification d’identité : ${m.label}`}
      className={`flex-row items-center gap-1.5 self-start rounded-full px-3 py-1.5 ${m.box}`}
    >
      <Icon size={14} color={m.color} />
      <Text numberOfLines={1} className={`text-caption font-bold ${m.text}`}>
        {m.label}
      </Text>
    </View>
  );
}
