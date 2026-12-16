import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AppState } from "react-native";
import { ApiError } from "@/lib/api/client";
import type { ChatMessage, ChatRole, ChatThreadResponse } from "@/lib/api/chat";
import {
  CHAT_POLL_IDLE_MS,
  CHAT_POLL_OPEN_MS,
  useOrderChat,
  type ChatApi,
  type OrderChat,
} from "@/lib/chat/useOrderChat";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// ---- doubles ---------------------------------------------------------------
const mockLog = jest.fn();
jest.mock("@/lib/logDev", () => ({ logDev: (...a: unknown[]) => mockLog(...a) }));

let appStateListener: ((state: string) => void) | null = null;
const mockRemove = jest.fn();

function makeApi() {
  return {
    list: jest.fn<Promise<ChatThreadResponse>, [string, AbortSignal | undefined]>(),
    send: jest.fn<Promise<ChatMessage>, [string, string, string, ChatRole | null | undefined]>(),
    markRead: jest.fn<Promise<unknown>, [string]>(),
  };
}
type FakeApi = ReturnType<typeof makeApi>;

function message(id: string, over: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    orderId: "ORD-1",
    senderRole: "courier",
    body: `message ${id}`,
    createdAt: `2026-12-16T10:00:${id.padStart(2, "0").slice(-2)}Z`,
    mine: false,
    ...over,
  };
}

const thread = (items: ChatMessage[], canSend = true): ChatThreadResponse => ({
  items,
  canSend,
  role: "client",
});

const apiError = (status: number, code: string) =>
  new ApiError({ status, code, userMessage: code, raw: {} });

let chat!: OrderChat;
function Probe(props: { orderId?: string; api: FakeApi; enabled?: boolean }) {
  chat = useOrderChat(props.orderId, { api: props.api as unknown as ChatApi, enabled: props.enabled });
  return null;
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });

async function mount(api: FakeApi, orderId: string | undefined | "" = "ORD-1", enabled?: boolean) {
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(<Probe orderId={orderId} api={api} enabled={enabled} />);
  });
  await flush();
  return root;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockLog.mockReset();
  mockRemove.mockReset();
  appStateListener = null;
  (AppState as { currentState: string }).currentState = "active";
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation(((_: string, fn: (state: string) => void) => {
      appStateListener = fn;
      return { remove: mockRemove };
    }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  (AppState as { currentState: string }).currentState = "active";
});

// ---- tests -----------------------------------------------------------------
describe("useOrderChat · chargement", () => {
  it("charge le fil, l'état d'envoi et le rôle", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([message("1")]));
    api.markRead.mockResolvedValue({});
    const root = await mount(api);
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(api.list.mock.calls[0][0]).toBe("ORD-1");
    expect(chat.items.map((m) => m.id)).toEqual(["1"]);
    expect(chat.canSend).toBe(true);
    expect(chat.role).toBe("client");
    expect(chat.loading).toBe(false);
    expect(chat.unavailable).toBe(false);
    act(() => root.unmount());
  });

  it("n'appelle rien sans commande ni quand il est désactivé", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([]));
    const a = await mount(api, ""); // pas de commande
    const b = await mount(api, "ORD-1", false);
    await advance(60_000);
    expect(api.list).not.toHaveBeenCalled();
    act(() => a.unmount());
    act(() => b.unmount());
  });

  it("ne duplique pas un message renvoyé à chaque relève", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([message("1"), message("2")]));
    api.markRead.mockResolvedValue({});
    const root = await mount(api);
    await advance(CHAT_POLL_OPEN_MS);
    await advance(CHAT_POLL_OPEN_MS);
    expect(api.list.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(chat.items.map((m) => m.id)).toEqual(["1", "2"]);
    act(() => root.unmount());
  });

  it("une messagerie absente du serveur (404) est signalée sans erreur", async () => {
    const api = makeApi();
    api.list.mockRejectedValue(apiError(404, "not_found"));
    const root = await mount(api);
    expect(chat.unavailable).toBe(true);
    expect(chat.loading).toBe(false);
    expect(chat.error).toBeNull();
    act(() => root.unmount());
  });

  it("une coupure réseau garde les messages déjà affichés", async () => {
    const api = makeApi();
    api.list.mockResolvedValueOnce(thread([message("1")]));
    api.markRead.mockResolvedValue({});
    const root = await mount(api);
    api.list.mockRejectedValue(new Error("réseau"));
    await advance(CHAT_POLL_OPEN_MS);
    expect(chat.items.map((m) => m.id)).toEqual(["1"]);
    expect(chat.error).toMatch(/injoignable/i);
    expect(chat.unavailable).toBe(false);
    // Le réseau revient : l'erreur disparaît.
    api.list.mockResolvedValue(thread([message("1"), message("2")]));
    await advance(CHAT_POLL_OPEN_MS);
    expect(chat.error).toBeNull();
    expect(chat.items).toHaveLength(2);
    act(() => root.unmount());
  });

  it("repart de zéro quand on change de commande", async () => {
    const api = makeApi();
    api.list.mockImplementation(async (orderId: string) =>
      thread([message(orderId === "ORD-1" ? "1" : "9", { orderId })])
    );
    api.markRead.mockResolvedValue({});
    let root!: ReactTestRenderer;
    await act(async () => {
      root = create(<Probe orderId="ORD-1" api={api} />);
    });
    await flush();
    expect(chat.items.map((m) => m.id)).toEqual(["1"]);
    await act(async () => {
      root.update(<Probe orderId="ORD-2" api={api} />);
    });
    await flush();
    expect(api.list.mock.calls.some((c) => c[0] === "ORD-2")).toBe(true);
    expect(chat.items.map((m) => m.id)).toEqual(["9"]);
    act(() => root.unmount());
  });
});

describe("useOrderChat · cadence", () => {
  it("relève toutes les 4 s quand on peut écrire", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([], true));
    const root = await mount(api);
    expect(api.list).toHaveBeenCalledTimes(1);
    await advance(CHAT_POLL_OPEN_MS - 1);
    expect(api.list).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(api.list).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });

  it("ralentit à 15 s tant que la messagerie n'est pas ouverte", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([], false));
    const root = await mount(api);
    await advance(CHAT_POLL_OPEN_MS * 3);
    expect(api.list).toHaveBeenCalledTimes(1);
    await advance(CHAT_POLL_IDLE_MS - CHAT_POLL_OPEN_MS * 3);
    expect(api.list).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });

  it("s'arrête hors écran et reprend aussitôt au retour", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([], true));
    const root = await mount(api);
    expect(api.list).toHaveBeenCalledTimes(1);
    act(() => appStateListener?.("background"));
    await advance(60_000);
    expect(api.list).toHaveBeenCalledTimes(1);
    await act(async () => {
      appStateListener?.("active");
    });
    await flush();
    expect(api.list).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });

  it("se nettoie au démontage : plus d'appel, requête annulée, écouteur retiré", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([], true));
    const root = await mount(api);
    const signal = api.list.mock.calls[0][1] as AbortSignal;
    expect(signal.aborted).toBe(false);
    act(() => root.unmount());
    expect(signal.aborted).toBe(true);
    expect(mockRemove).toHaveBeenCalledTimes(1);
    await advance(60_000);
    expect(api.list).toHaveBeenCalledTimes(1);
  });
});

describe("useOrderChat · lu", () => {
  it("marque lu une seule fois par arrivée de message", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([message("1")]));
    api.markRead.mockResolvedValue({});
    const root = await mount(api);
    await advance(CHAT_POLL_OPEN_MS);
    await advance(CHAT_POLL_OPEN_MS);
    expect(api.markRead).toHaveBeenCalledTimes(1);
    expect(api.markRead).toHaveBeenCalledWith("ORD-1");
    api.list.mockResolvedValue(thread([message("1"), message("2")]));
    await advance(CHAT_POLL_OPEN_MS);
    expect(api.markRead).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });

  it("ne marque rien quand tout est lu ou écrit par soi", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(
      thread([message("1", { readAt: "2026-12-16T10:05:00Z" }), message("2", { mine: true, senderRole: "client" })])
    );
    const root = await mount(api);
    expect(api.markRead).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("réessaie le marquage à la relève suivante s'il a échoué", async () => {
    const api = makeApi();
    api.list.mockResolvedValue(thread([message("1")]));
    api.markRead.mockRejectedValueOnce(new Error("réseau")).mockResolvedValue({});
    const root = await mount(api);
    expect(api.markRead).toHaveBeenCalledTimes(1);
    await advance(CHAT_POLL_OPEN_MS);
    expect(api.markRead).toHaveBeenCalledTimes(2);
    await advance(CHAT_POLL_OPEN_MS);
    expect(api.markRead).toHaveBeenCalledTimes(2);
    act(() => root.unmount());
  });
});

describe("useOrderChat · envoi", () => {
  async function ready(api: FakeApi) {
    api.list.mockResolvedValue(thread([message("1")]));
    api.markRead.mockResolvedValue({});
    return mount(api);
  }

  it("envoie le texte nettoyé avec une clé et le rôle, puis le montre une fois", async () => {
    const api = makeApi();
    const root = await ready(api);
    api.send.mockResolvedValue(message("2", { mine: true, senderRole: "client", body: "Je descends" }));
    let accepted = false;
    await act(async () => {
      accepted = chat.send("  Je descends  ");
    });
    await flush();
    expect(accepted).toBe(true);
    expect(api.send).toHaveBeenCalledTimes(1);
    const [orderId, body, key, role] = api.send.mock.calls[0];
    expect([orderId, body, role]).toEqual(["ORD-1", "Je descends", "client"]);
    expect(key).toBeTruthy();
    expect(chat.rows.filter((r) => r.kind === "pending")).toHaveLength(0);
    expect(chat.items.map((m) => m.id)).toEqual(["1", "2"]);
    act(() => root.unmount());
  });

  it("refuse un texte vide, trop long, ou quand la messagerie est fermée", async () => {
    const api = makeApi();
    const root = await ready(api);
    expect(chat.send("   ")).toBe(false);
    expect(chat.send("x".repeat(501))).toBe(false);
    expect(api.send).not.toHaveBeenCalled();
    api.list.mockResolvedValue(thread([message("1")], false));
    await advance(CHAT_POLL_OPEN_MS);
    expect(chat.canSend).toBe(false);
    expect(chat.send("Bonjour")).toBe(false);
    expect(api.send).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("un envoi échoué reste affiché, et « réessayer » rejoue la même clé et le même texte", async () => {
    const api = makeApi();
    const root = await ready(api);
    api.send.mockRejectedValueOnce(new Error("délai dépassé"));
    await act(async () => {
      chat.send("Je suis devant");
    });
    await flush();
    const failed = chat.rows.find((r) => r.kind === "pending");
    expect(failed && failed.kind === "pending" && failed.pending.state).toBe("failed");
    const firstKey = api.send.mock.calls[0][2];

    api.send.mockResolvedValue(message("5", { mine: true, senderRole: "client", body: "Je suis devant" }));
    await act(async () => {
      chat.retry(firstKey);
    });
    await flush();
    expect(api.send).toHaveBeenCalledTimes(2);
    expect(api.send.mock.calls[1][2]).toBe(firstKey);
    expect(api.send.mock.calls[1][1]).toBe("Je suis devant");
    expect(chat.rows.filter((r) => r.kind === "pending")).toHaveLength(0);
    expect(chat.items.map((m) => m.id)).toEqual(["1", "5"]);
    act(() => root.unmount());
  });

  it("deux appuis rapides sur « réessayer » n'envoient qu'une fois", async () => {
    const api = makeApi();
    const root = await ready(api);
    api.send.mockRejectedValueOnce(new Error("réseau"));
    await act(async () => {
      chat.send("Bonjour");
    });
    await flush();
    const key = api.send.mock.calls[0][2];
    let release!: (m: ChatMessage) => void;
    api.send.mockReturnValue(new Promise<ChatMessage>((resolve) => (release = resolve)));
    await act(async () => {
      chat.retry(key);
      chat.retry(key);
    });
    await flush();
    expect(api.send).toHaveBeenCalledTimes(2); // l'essai initial et un seul réessai
    await act(async () => {
      release(message("7", { mine: true, senderRole: "client", body: "Bonjour" }));
    });
    await flush();
    expect(chat.rows.filter((r) => r.kind === "pending")).toHaveLength(0);
    act(() => root.unmount());
  });

  it("« supprimer » retire un envoi échoué, mais pas un envoi en cours", async () => {
    const api = makeApi();
    const root = await ready(api);
    api.send.mockRejectedValueOnce(new Error("réseau"));
    await act(async () => {
      chat.send("À supprimer");
    });
    await flush();
    const key = api.send.mock.calls[0][2];
    await act(async () => {
      chat.discard(key);
    });
    expect(chat.rows.filter((r) => r.kind === "pending")).toHaveLength(0);

    api.send.mockReturnValue(new Promise<ChatMessage>(() => {}));
    await act(async () => {
      chat.send("En cours");
    });
    const sendingKey = api.send.mock.calls[1][2];
    await act(async () => {
      chat.discard(sendingKey);
    });
    expect(chat.rows.filter((r) => r.kind === "pending")).toHaveLength(1);
    act(() => root.unmount());
  });

  it("une messagerie fermée pendant l'envoi bloque la saisie et explique pourquoi", async () => {
    const api = makeApi();
    const root = await ready(api);
    api.send.mockRejectedValue(apiError(409, "chat_closed"));
    await act(async () => {
      chat.send("Trop tard");
    });
    await flush();
    expect(chat.canSend).toBe(false);
    const row = chat.rows.find((r) => r.kind === "pending");
    expect(row && row.kind === "pending" && row.pending.error).toMatch(/fermée/i);
    act(() => root.unmount());
  });
});
