import type { ChatMessage } from "@/lib/api/chat";
import {
  buildRows,
  lastUnreadId,
  mergeMessages,
  messageDraft,
  messageTime,
  unreadCount,
  type PendingMessage,
} from "@/lib/chat/thread";

const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);
const msg = (
  id: string,
  mine: boolean,
  secs: number,
  body = id,
  readAt?: string
): ChatMessage => ({
  id,
  orderId: "O1",
  senderRole: mine ? "client" : "courier",
  body,
  createdAt: new Date(T0 + secs * 1000).toISOString(),
  readAt,
  mine,
});
const pending = (
  key: string,
  body: string,
  knownIds: string[] = [],
  state: PendingMessage["state"] = "sending"
): PendingMessage => ({ key, body, knownIds, state });

describe("mergeMessages", () => {
  it("ajoute les nouveaux messages dans l'ordre d'arrivée", () => {
    const merged = mergeMessages([msg("a", true, 0), msg("c", false, 20)], [msg("b", false, 10)]);
    expect(merged.map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("remplace un message déjà connu (lu entre-temps) au lieu de le dupliquer", () => {
    const merged = mergeMessages([msg("a", true, 0)], [msg("a", true, 0, "a", "2026-12-16T09:01:00Z")]);
    expect(merged).toHaveLength(1);
    expect(merged[0].readAt).toBe("2026-12-16T09:01:00Z");
  });

  it("départage deux messages de la même seconde par identifiant, toujours dans le même ordre", () => {
    const one = mergeMessages([], [msg("b", true, 5), msg("a", false, 5)]);
    const two = mergeMessages([], [msg("a", false, 5), msg("b", true, 5)]);
    expect(one.map((m) => m.id)).toEqual(["a", "b"]);
    expect(two.map((m) => m.id)).toEqual(["a", "b"]);
  });
});

describe("unread", () => {
  it("ne compte que les messages reçus et pas encore lus", () => {
    const items = [msg("a", true, 0), msg("b", false, 1), msg("c", false, 2, "c", "2026-12-16T09:05:00Z"), msg("d", false, 3)];
    expect(unreadCount(items)).toBe(2);
    expect(lastUnreadId(items)).toBe("d");
  });

  it("n'a rien à marquer quand tout est lu ou envoyé par soi", () => {
    expect(unreadCount([msg("a", true, 0)])).toBe(0);
    expect(lastUnreadId([msg("a", true, 0), msg("b", false, 1, "b", "x")])).toBeNull();
    expect(lastUnreadId([])).toBeNull();
  });
});

describe("messageDraft", () => {
  it("refuse le vide et les espaces seuls", () => {
    expect(messageDraft("").ok).toBe(false);
    expect(messageDraft("   \n ").ok).toBe(false);
  });
  it("accepte jusqu'à 500 caractères et signale ce qu'il reste", () => {
    expect(messageDraft("a".repeat(500))).toMatchObject({ ok: true, remaining: 0 });
    expect(messageDraft("a".repeat(501))).toMatchObject({ ok: false, remaining: -1 });
  });
  it("compte les caractères, pas les unités UTF-16 (emoji)", () => {
    expect(messageDraft("😀".repeat(500)).ok).toBe(true);
  });
  it("rogne les espaces autour", () => {
    expect(messageDraft("  Je descends  ").text).toBe("Je descends");
  });
});

describe("buildRows", () => {
  it("affiche l'heure une seule fois par groupe de messages du même auteur", () => {
    const rows = buildRows([msg("a", true, 0), msg("b", true, 30), msg("c", false, 60), msg("d", true, 600)], []);
    const times = rows.map((r) => (r.kind === "message" ? r.showTime : null));
    expect(times).toEqual([false, true, true, true]);
  });

  it("marque « lu » seulement le dernier de mes messages quand il a été lu", () => {
    const read = "2026-12-16T09:03:00Z";
    const rows = buildRows([msg("a", true, 0, "a", read), msg("b", true, 10, "b", read), msg("c", false, 20)], []);
    const seen = rows.map((r) => (r.kind === "message" ? r.seen : null));
    expect(seen).toEqual([false, true, false]);
  });

  it("n'indique pas « lu » quand le dernier message envoyé ne l'est pas encore", () => {
    const rows = buildRows([msg("a", true, 0, "a", "2026-12-16T09:03:00Z"), msg("b", true, 10)], []);
    expect(rows.every((r) => r.kind !== "message" || !r.seen)).toBe(true);
  });

  it("met les messages en cours à la fin, dans l'ordre d'envoi", () => {
    const rows = buildRows([msg("a", false, 0)], [pending("k1", "Je descends", ["a"]), pending("k2", "Merci", ["a"], "failed")]);
    expect(rows.map((r) => r.kind)).toEqual(["message", "pending", "pending"]);
  });

  it("n'affiche pas deux fois un message que le serveur a déjà enregistré pendant l'envoi", () => {
    const served = msg("srv-1", true, 5, "Je descends");
    const rows = buildRows([served], [pending("k1", "Je descends")]);
    expect(rows.filter((r) => r.kind === "message")).toHaveLength(0);
    expect(rows.filter((r) => r.kind === "pending")).toHaveLength(1);
  });

  it("montre le message du serveur dès que l'envoi est confirmé (plus de pending)", () => {
    const rows = buildRows([msg("srv-1", true, 5, "Je descends")], []);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("message");
  });

  it("ne masque qu'un exemplaire par envoi : deux « OK » restent deux messages", () => {
    const first = msg("m1", true, 1, "OK");
    const second = msg("m2", true, 6, "OK");
    const rows = buildRows([first, second], [pending("k2", "OK", ["m1"])]);
    const shown = rows.filter((r) => r.kind === "message").map((r) => (r.kind === "message" ? r.message.id : ""));
    expect(shown).toEqual(["m1"]);
  });

  it("garde affiché un message identique déjà présent quand l'envoi est parti", () => {
    // Le « OK » d'avant ne disparaît pas le temps que le nouveau soit confirmé.
    const old = msg("m0", true, -600, "OK");
    const rows = buildRows([old], [pending("k1", "OK", ["m0"])]);
    expect(rows.filter((r) => r.kind === "message")).toHaveLength(1);
  });

  it("n'utilise pas l'horloge : un serveur en avance ou en retard ne change rien", () => {
    const early = msg("srv-1", true, -3600, "Je descends"); // horodaté une heure avant
    const rows = buildRows([early], [pending("k1", "Je descends")]);
    expect(rows.filter((r) => r.kind === "message")).toHaveLength(0);
  });

  it("un envoi échoué ne masque rien", () => {
    const rows = buildRows([msg("srv-1", true, 5, "Je descends")], [pending("k1", "Je descends", [], "failed")]);
    expect(rows.filter((r) => r.kind === "message")).toHaveLength(1);
  });
});

describe("messageTime", () => {
  it("formate en heure locale sur 24 h", () => {
    const local = new Date(2026, 11, 16, 7, 5, 0).toISOString();
    expect(messageTime(local)).toBe("07:05");
    expect(messageTime("pas une date")).toBe("");
  });
});
