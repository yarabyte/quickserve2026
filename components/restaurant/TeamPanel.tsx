import { useCallback, useState } from "react";
import { Share, Text, View } from "react-native";
import {
  EmptyNote,
  ManageCard,
  Notice,
  PanelGate,
  Pill,
  type NoticeTone,
} from "@/components/restaurant/ManageUi";
import {
  classifyManageError,
  formatDateTimeFr,
  isPlausibleEmail,
  memberRoleLabel,
  memberStatusLabel,
} from "@/components/restaurant/manageHelpers";
import { useBusy, useIntents, usePanelData } from "@/components/restaurant/usePanelData";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { TextField } from "@/components/ui/TextField";
import { runIntent } from "@/lib/api/intent";
import {
  inviteRestaurantMember,
  listRestaurantMembers,
  setRestaurantMemberStatus,
  type RestaurantInvitation,
  type RestaurantMember,
  type RestaurantMemberRole,
} from "@/lib/api/restaurantPartner";
import { confirmAction } from "@/lib/ui/confirm";

const ROLE_CHOICES: { role: RestaurantMemberRole; label: string }[] = [
  { role: "kitchen", label: "Cuisine" },
  { role: "manager", label: "Gérant" },
  { role: "owner", label: "Propriétaire" },
];

/**
 * Équipe : membres, suspension et réactivation, invitations. Réservé au
 * propriétaire (le serveur répond 403 aux autres rôles).
 * `currentAccountId` : le compte connecté, qu'on ne propose pas de suspendre.
 */
export function TeamPanel({
  restaurantId,
  currentAccountId,
}: {
  restaurantId: string;
  currentAccountId?: string | null;
}) {
  const load = useCallback(() => listRestaurantMembers(restaurantId), [restaurantId]);
  const { status, data, message, reload, setData } = usePanelData(load, { ownerOnly: true });
  const { busy, run } = useBusy();
  const intents = useIntents();

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RestaurantMemberRole>("kitchen");
  const [emailError, setEmailError] = useState("");
  const [feedback, setFeedback] = useState<{ tone: NoticeTone; text: string } | null>(null);
  const [invitation, setInvitation] = useState<RestaurantInvitation | null>(null);

  const changeStatus = (member: RestaurantMember, next: "active" | "suspended") => {
    void run(`status:${member.accountId}`, async () => {
      if (next === "suspended") {
        const confirmed = await confirmAction({
          title: `Suspendre ${member.displayName || member.email || "ce compte"} ?`,
          message: "Cette personne sera déconnectée et ne pourra plus utiliser la console.",
          confirmLabel: "Suspendre",
          destructive: true,
        });
        if (!confirmed) return;
      }
      setFeedback(null);
      try {
        await runIntent(
          intents,
          `member:${member.accountId}:${next}`,
          { status: next },
          (intent) => setRestaurantMemberStatus(restaurantId, member.accountId, intent.body.status, intent.key)
        );
        setData((list) =>
          (list ?? []).map((m) => (m.accountId === member.accountId ? { ...m, status: next } : m))
        );
        setFeedback({
          tone: "success",
          text: next === "suspended" ? "Compte suspendu." : "Compte réactivé.",
        });
      } catch (err) {
        const failure = classifyManageError(err, { ownerOnly: true });
        if (failure.kind === "notfound") {
          setFeedback({ tone: "error", text: "Ce membre n’existe plus." });
          await reload();
        } else {
          setFeedback({ tone: "error", text: failure.message });
        }
      }
    });
  };

  const invite = () => {
    const address = email.trim();
    if (!isPlausibleEmail(address)) {
      setEmailError("Adresse e-mail invalide. Exemple : nom@exemple.com.");
      setFeedback(null);
      return;
    }
    setEmailError("");
    void run("invite", async () => {
      setFeedback(null);
      setInvitation(null);
      try {
        const created = await runIntent(
          intents,
          `invite:${address.toLowerCase()}:${role}`,
          { email: address, role },
          (intent) => inviteRestaurantMember(restaurantId, intent.body, intent.key)
        );
        setInvitation(created);
        setEmail("");
        setFeedback({ tone: "success", text: "Invitation créée." });
      } catch (err) {
        const failure = classifyManageError(err, { ownerOnly: true });
        if (failure.code === "invitation_pending") setEmailError(failure.message);
        else setFeedback({ tone: "error", text: failure.message });
      }
    });
  };

  const shareToken = async () => {
    if (!invitation?.token) return;
    try {
      await Share.share({
        message: `Invitation Quick Serve pour ${invitation.email}. Code d’invitation : ${invitation.token}`,
      });
    } catch {
      // Partage annulé ou indisponible : le code reste affiché à l'écran.
    }
  };

  const members = data ?? [];

  return (
    <PanelGate status={status} message={message} hasData={data !== null} onRetry={() => void reload()}>
      {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

      <ManageCard title="MEMBRES">
        {data && members.length === 0 ? (
          <EmptyNote>Aucun membre pour le moment.</EmptyNote>
        ) : (
          <View className="gap-3">
            {members.map((member) => {
              const isSelf = !!currentAccountId && member.accountId === currentAccountId;
              const name = member.displayName || member.email || member.accountId;
              return (
                <View
                  key={member.accountId}
                  className="gap-1.5 rounded-2xl border border-cream-border p-3"
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="flex-1 text-[16px] font-extrabold text-ink">{name}</Text>
                    <Pill
                      label={memberStatusLabel(member.status)}
                      tone={member.status === "active" ? "success" : "muted"}
                    />
                  </View>
                  {member.displayName && member.email ? (
                    <Text className="text-[14px] font-medium text-ink-muted">{member.email}</Text>
                  ) : null}
                  <Text className="text-[15px] font-semibold text-ink-soft">
                    {memberRoleLabel(member.role)}
                    {isSelf ? " · Votre compte" : ""}
                  </Text>
                  {isSelf ? null : member.status === "active" ? (
                    <Button
                      label="Suspendre"
                      accessibilityLabel={`Suspendre ${name}`}
                      variant="outline"
                      size="md"
                      loading={busy === `status:${member.accountId}`}
                      disabled={busy !== null}
                      onPress={() => changeStatus(member, "suspended")}
                    />
                  ) : member.status === "suspended" ? (
                    <Button
                      label="Réactiver"
                      accessibilityLabel={`Réactiver ${name}`}
                      variant="outline"
                      size="md"
                      loading={busy === `status:${member.accountId}`}
                      disabled={busy !== null}
                      onPress={() => changeStatus(member, "active")}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ManageCard>

      <ManageCard title="INVITER UNE PERSONNE">
        <View className="gap-3">
          <Text className="text-[15px] font-medium text-ink-soft">
            L’invitation est personnelle et expire après 72 heures. Transmettez le code affiché
            à la personne invitée.
          </Text>
          <TextField
            label="Adresse e-mail"
            placeholder="nom@exemple.com"
            value={email}
            onChangeText={(v) => {
              setEmail(v);
              if (emailError) setEmailError("");
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            error={emailError}
          />
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Rôle de la personne invitée"
            className="flex-row flex-wrap gap-2"
          >
            {ROLE_CHOICES.map((choice) => (
              <Chip
                key={choice.role}
                label={choice.label}
                selected={role === choice.role}
                accessibilityRole="radio"
                onPress={() => setRole(choice.role)}
              />
            ))}
          </View>
          <Button
            label="Créer l’invitation"
            loading={busy === "invite"}
            disabled={busy !== null}
            onPress={invite}
          />
        </View>
      </ManageCard>

      {invitation ? (
        <ManageCard title="INVITATION CRÉÉE">
          <View className="gap-2">
            <Text className="text-[15px] font-medium text-ink-soft">
              Pour {invitation.email} · {memberRoleLabel(invitation.role)}
              {invitation.expiresAt ? ` · valable jusqu’au ${formatDateTimeFr(invitation.expiresAt)}` : ""}
            </Text>
            {invitation.token ? (
              <>
                <Text
                  selectable
                  accessibilityLabel={`Code d’invitation : ${invitation.token}`}
                  className="rounded-2xl bg-cream-bg px-3 py-3 text-[15px] font-bold text-ink"
                >
                  {invitation.token}
                </Text>
                <Text className="text-[14px] font-medium text-ink-muted">
                  Ce code ne sera plus affiché après fermeture de ce message.
                </Text>
                <Button
                  label="Partager le code"
                  variant="outline"
                  size="md"
                  onPress={() => void shareToken()}
                />
              </>
            ) : (
              <Text className="text-[15px] font-medium text-ink-soft">
                Le serveur n’a pas renvoyé de code pour cette invitation.
              </Text>
            )}
            <Button
              label="Masquer"
              variant="outline"
              size="md"
              onPress={() => setInvitation(null)}
            />
          </View>
        </ManageCard>
      ) : null}
    </PanelGate>
  );
}
