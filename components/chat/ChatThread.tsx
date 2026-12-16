import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageSquare, Send } from "@/components/icons";
import { EmptyState } from "@/components/ui/EmptyState";
import { Text } from "@/components/ui/Text";
import { MAX_MESSAGE_LENGTH } from "@/lib/api/chat";
import { quickReplies } from "@/lib/chat/quickReplies";
import { messageDraft, messageTime, type ThreadRow } from "@/lib/chat/thread";
import type { OrderChat } from "@/lib/chat/useOrderChat";
import { colors } from "@/lib/design/tokens";

type Tone = "light" | "dark";

const THEME = {
  light: {
    page: "bg-cream-bg",
    theirs: "border border-cream-border bg-white",
    theirsText: "text-ink",
    meta: "text-ink-muted",
    bar: "border-t border-cream-border bg-cream-card",
    input: "border-cream-border bg-white text-ink",
    chip: "border-cream-border bg-white",
    chipText: "text-ink",
    banner: "bg-brand-tint",
    bannerText: "text-brand-dark",
    placeholder: colors.inkFaint,
    spinner: colors.brand,
    iconTone: "cream" as const,
    icon: colors.brand,
  },
  dark: {
    page: "bg-night-bg",
    theirs: "border border-night-border bg-night-card",
    theirsText: "text-cloud",
    meta: "text-cloud-muted",
    bar: "border-t border-night-border bg-night-cardAlt",
    input: "border-night-border bg-night-card text-cloud",
    chip: "border-night-border bg-night-card",
    chipText: "text-cloud",
    banner: "bg-night-card",
    bannerText: "text-cloud-muted",
    placeholder: colors.cloudFaint,
    spinner: colors.brand,
    iconTone: "night" as const,
    icon: colors.brand,
  },
} as const;

type Props = {
  chat: OrderChat;
  tone: Tone;
  /** Qui écrit de l'autre côté : « Votre livreur », « Le client ». Lu par les lecteurs d'écran. */
  peerLabel: string;
  /** Barre du haut (retour, titre), posée au-dessus du fil. */
  header: ReactNode;
};

function Bubble({
  row,
  tone,
  peerLabel,
  chat,
}: {
  row: ThreadRow;
  tone: Tone;
  peerLabel: string;
  chat: OrderChat;
}) {
  const theme = THEME[tone];
  if (row.kind === "message") {
    const m = row.message;
    const time = messageTime(m.createdAt);
    return (
      <View
        className={`mb-1 max-w-[82%] ${m.mine ? "items-end self-end" : "items-start self-start"}`}
      >
        <View
          accessible
          accessibilityLabel={`${m.mine ? "Vous" : peerLabel} : ${m.body}${time ? `, ${time}` : ""}`}
          className={`rounded-[20px] px-3.5 py-2.5 ${
            m.mine ? "rounded-br-[6px] bg-brand" : `rounded-bl-[6px] ${theme.theirs}`
          }`}
        >
          <Text
            selectable
            className={`text-[16px] leading-[22px] ${m.mine ? "text-white" : theme.theirsText}`}
          >
            {m.body}
          </Text>
        </View>
        {row.showTime ? (
          <Text className={`mb-2 mt-1 text-[12px] font-medium ${theme.meta}`}>
            {time}
            {row.seen ? " · Lu" : ""}
          </Text>
        ) : null}
      </View>
    );
  }

  const p = row.pending;
  const failed = p.state === "failed";
  return (
    <View className="mb-1 max-w-[82%] items-end self-end">
      <View
        className={`rounded-[20px] rounded-br-[6px] bg-brand px-3.5 py-2.5 ${
          failed ? "opacity-60" : "opacity-80"
        }`}
      >
        <Text className="text-[16px] leading-[22px] text-white">{p.body}</Text>
      </View>
      {failed ? (
        <View className="mb-2 mt-1 flex-row items-center gap-3">
          <Text accessibilityRole="alert" className="text-[12px] font-semibold text-red-500">
            {p.error ?? "Non envoyé."}
          </Text>
          <Pressable
            onPress={() => chat.retry(p.key)}
            accessibilityRole="button"
            accessibilityLabel="Réessayer l’envoi du message"
            hitSlop={10}
            className="min-h-[32px] justify-center"
          >
            <Text className="text-[13px] font-extrabold text-brand">Réessayer</Text>
          </Pressable>
          <Pressable
            onPress={() => chat.discard(p.key)}
            accessibilityRole="button"
            accessibilityLabel="Supprimer le message non envoyé"
            hitSlop={10}
            className="min-h-[32px] justify-center"
          >
            <Text className={`text-[13px] font-bold ${theme.meta}`}>Supprimer</Text>
          </Pressable>
        </View>
      ) : (
        <Text className={`mb-2 mt-1 text-[12px] font-medium ${theme.meta}`}>Envoi…</Text>
      )}
    </View>
  );
}

/**
 * Écran de messagerie d'une commande : le fil, les réponses rapides et la
 * saisie. L'état (relève, envoi rejoué, « lu ») vient de `useOrderChat`.
 */
export function ChatThread({ chat, tone, peerLabel, header }: Props) {
  const theme = THEME[tone];
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState("");
  const d = messageDraft(draft);
  // Du plus récent au plus ancien : la liste est inversée pour rester ancrée en bas.
  const data = useMemo(() => [...chat.rows].reverse(), [chat.rows]);
  const replies = quickReplies(chat.role);
  const closed = !chat.canSend && !chat.loading && !chat.unavailable;

  const submit = () => {
    if (chat.send(draft)) setDraft("");
  };

  let body: ReactNode;
  if (chat.loading) {
    body = (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color={theme.spinner} accessibilityLabel="Chargement de la conversation" />
      </View>
    );
  } else if (chat.unavailable) {
    body = (
      <EmptyState
        tone={theme.iconTone}
        icon={<MessageSquare size={26} color={theme.icon} />}
        title="Messagerie indisponible"
        subtitle="La messagerie n’est pas disponible pour cette commande."
      />
    );
  } else if (chat.rows.length === 0) {
    body = (
      <EmptyState
        tone={theme.iconTone}
        icon={<MessageSquare size={26} color={theme.icon} />}
        title="Aucun message"
        subtitle={
          chat.canSend
            ? "Écrivez ici pour joindre la personne qui livre ou reçoit cette commande."
            : "La messagerie ouvre dès qu’un livreur est assigné."
        }
      />
    );
  } else {
    body = (
      <FlatList
        inverted
        data={data}
        keyExtractor={(r) => (r.kind === "message" ? r.message.id : `pending-${r.pending.key}`)}
        renderItem={({ item }) => (
          <Bubble row={item} tone={tone} peerLabel={peerLabel} chat={chat} />
        )}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      className={`flex-1 ${theme.page}`}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {header}

      {chat.error ? (
        <View className={`px-4 py-2 ${theme.banner}`} accessibilityRole="alert">
          <Text className={`text-[13px] font-semibold ${theme.bannerText}`}>{chat.error}</Text>
        </View>
      ) : null}

      <View className="flex-1">{body}</View>

      {closed ? (
        <View
          className={`px-4 pt-3 ${theme.bar}`}
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        >
          <Text className={`text-center text-[14px] font-semibold ${theme.meta}`}>
            La messagerie est fermée : la livraison est terminée. Vous pouvez relire la conversation.
          </Text>
        </View>
      ) : null}

      {chat.canSend ? (
        <View className={theme.bar} style={{ paddingBottom: Math.max(insets.bottom, 10) }}>
          {draft.length === 0 && replies.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}
            >
              {replies.map((text) => (
                <Pressable
                  key={text}
                  onPress={() => void chat.send(text)}
                  accessibilityRole="button"
                  accessibilityLabel={`Envoyer : ${text}`}
                  className={`min-h-[40px] justify-center rounded-full border px-4 active:opacity-70 ${theme.chip}`}
                >
                  <Text className={`text-[14px] font-bold ${theme.chipText}`}>{text}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <View className="flex-row items-end gap-2.5 px-4 pt-2.5">
            <View className="min-w-0 flex-1">
              <TextInput
                value={draft}
                onChangeText={setDraft}
                multiline
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder="Votre message"
                placeholderTextColor={theme.placeholder}
                accessibilityLabel="Votre message"
                textAlignVertical="top"
                className={`max-h-[120px] min-h-[46px] rounded-[22px] border px-4 py-3 text-[16px] ${theme.input}`}
              />
              {d.remaining <= 60 ? (
                <Text
                  className={`mr-2 mt-1 text-right text-[12px] font-semibold ${
                    d.remaining < 0 ? "text-red-500" : theme.meta
                  }`}
                >
                  {d.remaining} caractères restants
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={submit}
              disabled={!d.ok}
              accessibilityRole="button"
              accessibilityLabel="Envoyer le message"
              accessibilityState={{ disabled: !d.ok }}
              className={`h-[46px] w-[46px] items-center justify-center rounded-full ${
                d.ok ? "bg-brand active:bg-brand-dark" : "bg-brand/40"
              }`}
            >
              <Send size={20} color={colors.white} />
            </Pressable>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
