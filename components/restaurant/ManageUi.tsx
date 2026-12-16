import type { ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button } from "@/components/ui/Button";
import type { PanelStatus } from "@/components/restaurant/usePanelData";

/** Carte blanche des consoles restaurant. */
export function ManageCard({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <View className="rounded-[22px] border border-cream-border bg-white p-4">
      {title ? (
        <Text
          accessibilityRole="header"
          className="mb-3 text-[14px] font-extrabold tracking-[1px] text-ink-muted"
        >
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export type NoticeTone = "error" | "success" | "info";

const NOTICE_STYLE: Record<NoticeTone, { box: string; text: string }> = {
  error: { box: "border-red-200 bg-red-50", text: "text-red-600" },
  success: { box: "border-success/25 bg-success/10", text: "text-success" },
  info: { box: "border-cream-border bg-cream-card", text: "text-ink-soft" },
};

export function Notice({ tone, children }: { tone: NoticeTone; children: string }) {
  const style = NOTICE_STYLE[tone];
  return (
    <View
      accessibilityLiveRegion="polite"
      accessibilityRole={tone === "error" ? "alert" : undefined}
      className={`rounded-2xl border px-3.5 py-3 ${style.box}`}
    >
      <Text className={`text-[15px] font-semibold leading-5 ${style.text}`}>{children}</Text>
    </View>
  );
}

export type PillTone = "success" | "warn" | "muted" | "brand";

const PILL_STYLE: Record<PillTone, { box: string; text: string }> = {
  success: { box: "bg-success/10", text: "text-success" },
  warn: { box: "bg-brand-tint", text: "text-brand-dark" },
  muted: { box: "bg-cream-bg", text: "text-ink-soft" },
  brand: { box: "bg-brand-tint", text: "text-brand-dark" },
};

export function Pill({ label, tone }: { label: string; tone: PillTone }) {
  const style = PILL_STYLE[tone];
  return (
    <View className={`self-start rounded-full px-2.5 py-1 ${style.box}`}>
      <Text className={`text-[13px] font-bold ${style.text}`}>{label}</Text>
    </View>
  );
}

export function EmptyNote({ children }: { children: string }) {
  return <Text className="text-[15px] font-medium text-ink-muted">{children}</Text>;
}

/**
 * Enveloppe commune des panneaux : chargement, 403, route absente, erreur avec
 * « Réessayer ». Dès que des données sont affichées, une erreur de rechargement
 * devient un bandeau au-dessus du contenu au lieu de le remplacer.
 */
export function PanelGate({
  status,
  message,
  hasData,
  onRetry,
  children,
}: {
  status: PanelStatus;
  message: string;
  hasData: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (!hasData && status === "loading") {
    return <ActivityIndicator accessibilityLabel="Chargement en cours" className="my-4" />;
  }
  if (!hasData && status !== "ready") {
    return (
      <View className="gap-3">
        <Notice tone={status === "error" ? "error" : "info"}>{message}</Notice>
        {status !== "forbidden" ? (
          <Button label="Réessayer" variant="outline" size="md" onPress={onRetry} />
        ) : null}
      </View>
    );
  }
  return (
    <View className="gap-3">
      {status === "error" ? (
        <View className="gap-2">
          <Notice tone="error">{message}</Notice>
          <Button label="Réessayer" variant="outline" size="md" onPress={onRetry} />
        </View>
      ) : null}
      {children}
    </View>
  );
}
