import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AppState } from "react-native";
import { ApiError } from "@/lib/api/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// ---- environment -----------------------------------------------------------
const mockDisk = new Map<string, string>();
const mockAuth: {
  value: { session: { accountId: string; role: string } | null };
} = { value: { session: { accountId: "A", role: "courier" } } };
const mockPush: { received?: (n: unknown) => void } = {};
const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => false };

jest.mock("@/context/AuthContext", () => ({ useAuth: () => mockAuth.value }));
jest.mock("@/context/BootstrapContext", () => ({
  useBootstrap: () => ({ coords: { lat: 3.87, lng: 11.51 }, flags: {}, restaurants: [] }),
}));
jest.mock("expo-router", () => ({
  get router() {
    return mockRouter;
  },
  usePathname: () => "/home",
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: (fn: (n: unknown) => void) => {
    mockPush.received = fn;
    return { remove: jest.fn() };
  },
  addNotificationResponseReceivedListener: () => ({ remove: jest.fn() }),
  getLastNotificationResponseAsync: async () => null,
}));
jest.mock("expo-location", () => ({
  Accuracy: { High: 4, Balanced: 3 },
  requestForegroundPermissionsAsync: async () => ({ status: "granted" }),
  getCurrentPositionAsync: async () => ({
    timestamp: Date.now(),
    coords: { latitude: 3.87, longitude: 11.51, accuracy: 10 },
  }),
  watchPositionAsync: async () => ({ remove: () => {} }),
}));
jest.mock("expo-battery", () => ({}));
jest.mock("@/lib/appVariant", () => ({ isCourierApp: true }));
// Lets a test hold back the first read of one key, to reproduce a slow disk.
const mockGate: { key: string | null; hold: Promise<void> | null; remaining: number } = {
  key: null,
  hold: null,
  remaining: 0,
};
jest.mock("@/lib/auth/kvStore", () => ({
  kvGet: async (k: string) => {
    if (mockGate.key === k && mockGate.hold && mockGate.remaining > 0) {
      mockGate.remaining -= 1;
      await mockGate.hold;
    }
    return mockDisk.get(k) ?? null;
  },
  kvSet: async (k: string, v: string) => {
    mockDisk.set(k, v);
  },
  kvDelete: async (k: string) => {
    mockDisk.delete(k);
  },
}));
const mockBg = {
  start: jest.fn(async () => {}),
  stop: jest.fn(async () => {}),
};
jest.mock("@/lib/courier/backgroundLocation", () => ({
  startCourierBackgroundLocation: (...a: unknown[]) => (mockBg.start as jest.Mock)(...a),
  stopCourierBackgroundLocation: (...a: unknown[]) => (mockBg.stop as jest.Mock)(...a),
}));
jest.mock("@/lib/courier/ordersHistory", () => ({
  fetchCourierOrdersHistory: async () => ({ active: [], history: [] }),
}));
jest.mock("@/lib/api/testInbox", () => ({ publishTestInbox: async () => true }));
jest.mock("@/lib/api/dispatch", () => ({
  listTestPoolOrders: async () => [],
  assignDispatchOrder: jest.fn(),
  dispatchUntilOffered: jest.fn(),
  incomingFromDispatchOffer: jest.fn(),
  summarizeDispatch: () => "",
  payFields: () => ({}),
}));
// The order detail is reserved to the customer: the poll falls back to the
// navigation probe, which these tests drive explicitly.
jest.mock("@/lib/api/orders", () => ({
  getOrder: async () => {
    throw new (jest.requireActual("@/lib/api/client").ApiError)({
      status: 403,
      code: "forbidden",
      userMessage: "x",
      raw: {},
    });
  },
}));

const mockApi = {
  respondToOffer: jest.fn(),
  updateMissionStatus: jest.fn(),
  submitDeliveryProof: jest.fn(),
  getMissionNavigation: jest.fn(),
  getActiveCourierMission: jest.fn(),
  closeCourierShift: jest.fn(),
  getCourierShift: jest.fn(),
  listCourierOffers: jest.fn(),
};
jest.mock("@/lib/api/courier", () => {
  const actual = jest.requireActual("@/lib/api/courier");
  return {
    ...actual,
    respondToOffer: (...a: unknown[]) => mockApi.respondToOffer(...a),
    updateMissionStatus: (...a: unknown[]) => mockApi.updateMissionStatus(...a),
    submitDeliveryProof: (...a: unknown[]) => mockApi.submitDeliveryProof(...a),
    getMissionNavigation: (...a: unknown[]) => mockApi.getMissionNavigation(...a),
    getActiveCourierMission: (...a: unknown[]) => mockApi.getActiveCourierMission(...a),
    closeCourierShift: (...a: unknown[]) => mockApi.closeCourierShift(...a),
    getCourierShift: (...a: unknown[]) => mockApi.getCourierShift(...a),
    getMissionRoutePlan: async () => null,
    getCourierCash: async () => ({ cash_balance: 0, ceiling: 50000, remaining: 50000 }),
    getCourierEarnings: async () => null,
    getCourierRest: async () => null,
    getCourierReputation: async () => null,
    listCourierOffers: (...a: unknown[]) => mockApi.listCourierOffers(...a),
  };
});

import {
  CourierSessionProvider,
  useCourierSession,
} from "@/context/CourierSessionContext";

let session!: ReturnType<typeof useCourierSession>;
function Probe() {
  session = useCourierSession();
  return null;
}

const flush = () => act(async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
});

const apiError = (status: number, code: string) =>
  new ApiError({ status, code, userMessage: code, raw: {} });

function storeMission(accountId: string, status: string) {
  mockDisk.set(
    `qs_courier_active_mission_${accountId}`,
    JSON.stringify({
      mission: { id: "MIS-1", status, order_ids: ["ORD-1"] },
      offer: null,
    })
  );
}

async function mount() {
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(
      <CourierSessionProvider>
        <Probe />
      </CourierSessionProvider>
    );
  });
  await flush();
  return root;
}

beforeEach(() => {
  jest.useFakeTimers();
  mockDisk.clear();
  mockAuth.value = { session: { accountId: "A", role: "courier" } };
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  mockApi.getMissionNavigation.mockResolvedValue({
    mission_id: "MIS-1",
    target: "client",
    lat: 3.86,
    lng: 11.52,
    address: "Bastos",
  });
  mockApi.getActiveCourierMission.mockResolvedValue(null);
  mockApi.closeCourierShift.mockResolvedValue({});
  mockApi.getCourierShift.mockResolvedValue(undefined);
  mockApi.listCourierOffers.mockResolvedValue({ items: [] });
  mockBg.start.mockClear();
  mockBg.stop.mockClear();
  mockRouter.replace.mockReset();
});

afterEach(() => {
  mockGate.key = null;
  mockGate.hold = null;
  mockGate.remaining = 0;
  jest.useRealTimers();
  (AppState as { currentState: string }).currentState = "active";
});

describe("CourierSessionProvider · course en cours", () => {
  it("reprend depuis le serveur la course que le téléphone a perdue", async () => {
    mockApi.getActiveCourierMission.mockResolvedValue({
      id: "MIS-9",
      status: "delivering",
      order_ids: ["ORD-9"],
    });
    await mount();
    await flush();
    expect(session.mission?.id).toBe("MIS-9");
    expect(mockApi.getMissionNavigation).toHaveBeenCalledWith("MIS-9", "client");
    // The redirect is queued as a microtask, which Jest's fake timers hold.
    act(() => jest.runAllTicks());
    expect(mockRouter.replace).toHaveBeenCalledWith("/(courier)/dropoff");
    // Kept on the phone so the next launch does not depend on the network.
    expect(JSON.parse(mockDisk.get("qs_courier_active_mission_A") ?? "{}").mission?.id).toBe("MIS-9");
  });

  it("préfère la course du téléphone et reste à l'accueil sans course", async () => {
    storeMission("A", "to_pickup");
    const first = await mount();
    expect(mockApi.getActiveCourierMission).not.toHaveBeenCalled();
    expect(session.mission?.id).toBe("MIS-1");
    act(() => jest.runAllTicks());
    expect(mockRouter.replace).toHaveBeenCalledWith("/(courier)/pickup");
    act(() => first.unmount());

    mockDisk.clear();
    mockRouter.replace.mockReset();
    mockAuth.value = { session: { accountId: "B", role: "courier" } };
    mockApi.getActiveCourierMission.mockResolvedValue(undefined);
    await mount();
    await flush();
    expect(mockApi.getActiveCourierMission).toHaveBeenCalledTimes(1);
    expect(session.mission).toBeNull();
    act(() => jest.runAllTicks());
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("ne renvoie pas le code client après une preuve acceptée et une fin de course échouée", async () => {
    storeMission("A", "near_client");
    const root = await mount();
    expect(session.mission?.status).toBe("near_client");

    mockApi.submitDeliveryProof.mockResolvedValue({ id: "P1" });
    mockApi.updateMissionStatus
      .mockResolvedValueOnce({ id: "MIS-1", status: "at_client", order_ids: ["ORD-1"] })
      .mockRejectedValueOnce(apiError(0, "timeout"));

    await act(async () => {
      await expect(session.submitDeliveryCode("k7x4")).rejects.toThrow();
    });
    // near_client → at_client → completed: the server refuses a skipped step.
    expect(mockApi.updateMissionStatus.mock.calls.map((c) => c[1].status)).toEqual([
      "at_client",
      "completed",
    ]);
    expect(session.deliveryProofSent).toBe(true);
    expect(session.mission?.status).toBe("at_client");

    // The app is killed and reopened: the accepted proof is remembered.
    act(() => root.unmount());
    const reopened = await mount();
    expect(session.mission?.status).toBe("at_client");
    expect(session.deliveryProofSent).toBe(true);

    // The courier types the code again: only the completion is retried.
    mockApi.updateMissionStatus.mockResolvedValueOnce({
      id: "MIS-1",
      status: "completed",
      order_ids: ["ORD-1"],
    });
    await act(async () => {
      await session.submitDeliveryCode("k7x4");
    });
    expect(mockApi.submitDeliveryProof).toHaveBeenCalledTimes(1);
    // The retry of "completed" replays the same key and the same body.
    const [failed, retried] = mockApi.updateMissionStatus.mock.calls.slice(1);
    expect(retried[1].status).toBe("completed");
    expect(failed[1].status).toBe("completed");
    expect(session.mission).toBeNull();
    act(() => reopened.unmount());
  });

  it("rejoue la même clé et le même corps quand la fin de course a expiré", async () => {
    storeMission("A", "at_client");
    const root = await mount();
    mockApi.submitDeliveryProof.mockResolvedValue({ id: "P1" });
    mockApi.updateMissionStatus
      .mockRejectedValueOnce(apiError(0, "timeout"))
      .mockResolvedValueOnce({ id: "MIS-1", status: "completed", order_ids: ["ORD-1"] });
    await act(async () => {
      await expect(session.submitDeliveryCode("K7X4")).rejects.toThrow();
    });
    await act(async () => {
      await session.finishDelivery();
    });
    const [failed, retried] = mockApi.updateMissionStatus.mock.calls;
    expect(retried[2]).toBe(failed[2]);
    expect(retried[1]).toEqual(failed[1]);
    expect(mockApi.submitDeliveryProof).toHaveBeenCalledTimes(1);
    expect(session.mission).toBeNull();
    act(() => root.unmount());
  });

  it("envoie le montant reçu avec la fin de course, et un montant corrigé repart avec une nouvelle clé", async () => {
    storeMission("A", "at_client");
    const root = await mount();
    mockApi.submitDeliveryProof.mockResolvedValue({ id: "P1" });
    mockApi.updateMissionStatus
      .mockRejectedValueOnce(apiError(422, "cash_insufficient"))
      .mockRejectedValueOnce(apiError(0, "timeout"))
      .mockResolvedValueOnce({ id: "MIS-1", status: "completed", order_ids: ["ORD-1"] });

    await act(async () => {
      await expect(session.submitDeliveryCode("K7X4", 15000)).rejects.toThrow();
    });
    // Refus définitif du serveur : le montant corrigé est une nouvelle demande.
    await act(async () => {
      await expect(session.finishDelivery(20000)).rejects.toThrow();
    });
    // Délai dépassé : on ne sait pas si le serveur a appliqué, on rejoue à l'identique.
    await act(async () => {
      await session.finishDelivery(20000);
    });

    const [first, second, replay] = mockApi.updateMissionStatus.mock.calls;
    expect(first[1]).toMatchObject({ status: "completed", cash_received: 15000 });
    expect(second[1]).toMatchObject({ status: "completed", cash_received: 20000 });
    expect(second[2]).not.toBe(first[2]);
    expect(replay[1]).toEqual(second[1]);
    expect(replay[2]).toBe(second[2]);
    // Le code n'a servi qu'une fois malgré trois tentatives de clôture.
    expect(mockApi.submitDeliveryProof).toHaveBeenCalledTimes(1);
    expect(session.mission).toBeNull();
    act(() => root.unmount());
  });

  it("n'envoie aucun montant quand la commande n'est pas payée en espèces", async () => {
    storeMission("A", "at_client");
    const root = await mount();
    mockApi.submitDeliveryProof.mockResolvedValue({ id: "P1" });
    mockApi.updateMissionStatus.mockResolvedValueOnce({
      id: "MIS-1",
      status: "completed",
      order_ids: ["ORD-1"],
    });
    await act(async () => {
      await session.submitDeliveryCode("K7X4");
    });
    expect(mockApi.updateMissionStatus.mock.calls[0][1].cash_received).toBeUndefined();
    act(() => root.unmount());
  });

  it("garde la course quand l'offre acceptée expire, la quitte quand le serveur dit 409", async () => {
    storeMission("A", "delivering");
    const root = await mount();
    expect(session.mission?.id).toBe("MIS-1");

    await act(async () => {
      mockPush.received?.({
        request: { content: { data: { event: "offer_expired", offer_id: "F1" } } },
      });
    });
    await flush();
    expect(session.mission?.id).toBe("MIS-1");

    mockApi.getMissionNavigation.mockRejectedValue(apiError(409, "mission_closed"));
    await act(async () => {
      mockPush.received?.({
        request: { content: { data: { event: "order_cancelled", order_id: "ORD-1" } } },
      });
    });
    await flush();
    expect(session.mission).toBeNull();
    act(() => root.unmount());
  });

  it("n'envoie pas de refus pendant une acceptation en cours", async () => {
    const root = await mount();
    await act(async () => {
      mockPush.received?.({
        request: {
          content: {
            data: {
              event: "offer",
              offer_id: "F1",
              mission_id: "MIS-9",
              order_ids: ["ORD-9"],
              expires_at: new Date(Date.now() + 60_000).toISOString(),
            },
          },
        },
      });
    });
    expect(session.incomingOffer?.id).toBe("F1");

    let resolveAccept!: (v: unknown) => void;
    mockApi.respondToOffer.mockImplementation(
      (_id: string, accept: boolean) =>
        accept ? new Promise((r) => (resolveAccept = r)) : Promise.resolve({})
    );
    let accepting!: Promise<void>;
    await act(async () => {
      accepting = session.acceptOffer();
    });
    // Countdown ends or a second tap lands while the accept is in flight.
    await act(async () => {
      await session.refuseOffer();
      await session.acceptOffer();
    });
    expect(mockApi.respondToOffer).toHaveBeenCalledTimes(1);
    expect(mockApi.respondToOffer.mock.calls[0][1]).toBe(true);

    await act(async () => {
      resolveAccept({ mission_id: "MIS-9", status: "assigned", order_ids: ["ORD-9"] });
      await accepting;
    });
    expect(session.mission?.id).toBe("MIS-9");
    act(() => root.unmount());
  });

  it("vide la session quand un autre compte se connecte", async () => {
    storeMission("A", "to_pickup");
    const root = await mount();
    expect(session.mission?.id).toBe("MIS-1");

    mockAuth.value = { session: { accountId: "B", role: "courier" } };
    await act(async () => {
      root.update(
        <CourierSessionProvider>
          <Probe />
        </CourierSessionProvider>
      );
    });
    await flush();
    expect(session.mission).toBeNull();
    expect(session.incomingOffer).toBeNull();
    act(() => root.unmount());
  });

  it("refuse de passer hors ligne pendant une course", async () => {
    storeMission("A", "at_restaurant");
    const root = await mount();
    await act(async () => {
      await expect(session.goOffline()).rejects.toMatchObject({
        problem: { code: "mission_active" },
      });
    });
    act(() => root.unmount());
  });
});

// ---- persistence after the app was closed -----------------------------------
const MIN = 60_000;
const HOUR = 60 * MIN;

function storeShift(accountId: string, startedAgo: number, seenAgo: number | null) {
  mockDisk.set(`qs_courier_shift_open_${accountId}`, String(Date.now() - startedAgo));
  if (seenAgo != null) {
    mockDisk.set(`qs_courier_shift_seen_${accountId}`, String(Date.now() - seenAgo));
  }
}

describe("CourierSessionProvider · après une fermeture de l'app", () => {
  it("reprend le service quand l'app était vivante il y a quelques minutes", async () => {
    storeShift("A", 3 * HOUR, 2 * MIN);
    const root = await mount();
    expect(session.online).toBe(true);
    expect(mockBg.start).toHaveBeenCalledTimes(1);
    expect(mockApi.closeCourierShift).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("ne remet pas en ligne un service abandonné depuis des heures", async () => {
    storeShift("A", 14 * HOUR, 10 * HOUR);
    const root = await mount();
    expect(session.online).toBe(false);
    expect(mockBg.start).not.toHaveBeenCalled();
    expect(mockBg.stop).toHaveBeenCalledTimes(1);
    expect(mockApi.closeCourierShift).toHaveBeenCalledTimes(1);
    expect(mockDisk.has("qs_courier_shift_open_A")).toBe(false);
    expect(mockDisk.has("qs_courier_shift_seen_A")).toBe(false);
    act(() => root.unmount());
  });

  it("garde le service d'un coursier dont la course tourne encore", async () => {
    storeShift("A", 14 * HOUR, 10 * HOUR);
    storeMission("A", "delivering");
    const root = await mount();
    expect(session.online).toBe(true);
    expect(mockApi.closeCourierShift).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  describe("quand le serveur a fermé la session pendant l'absence", () => {
    const setDev = (value: boolean) => {
      (globalThis as { __DEV__?: boolean }).__DEV__ = value;
    };
    beforeEach(() => setDev(false)); // comportement de production
    afterEach(() => setDev(true));

    const settle = async () => {
      await flush();
      await flush();
      await flush();
    };

    it("passe hors ligne quand le serveur n'a plus de session", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      mockApi.getCourierShift.mockResolvedValue(null);
      const root = await mount();
      await settle();
      expect(mockApi.getCourierShift).toHaveBeenCalledTimes(1);
      expect(session.online).toBe(false);
      expect(session.shiftStartedAt).toBeNull();
      expect(mockBg.stop).toHaveBeenCalledTimes(1);
      // Le serveur l'a déjà fermée : rien à lui renvoyer.
      expect(mockApi.closeCourierShift).not.toHaveBeenCalled();
      expect(mockDisk.has("qs_courier_shift_open_A")).toBe(false);
      act(() => root.unmount());
    });

    it("reste en ligne quand le serveur confirme la session", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      mockApi.getCourierShift.mockResolvedValue({
        id: 1,
        courier_id: "A",
        zone_id: "",
        started_at: new Date(Date.now() - 3 * HOUR).toISOString(),
      });
      const root = await mount();
      await settle();
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      expect(mockDisk.has("qs_courier_shift_open_A")).toBe(true);
      act(() => root.unmount());
    });

    it("reste en ligne quand la réponse est inconnue (ancien backend)", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      mockApi.getCourierShift.mockResolvedValue(undefined);
      const root = await mount();
      await settle();
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      act(() => root.unmount());
    });

    it("reste en ligne quand la requête échoue (réseau coupé)", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      mockApi.getCourierShift.mockRejectedValue(apiError(503, "unavailable"));
      const root = await mount();
      await settle();
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      expect(mockDisk.has("qs_courier_shift_open_A")).toBe(true);
      act(() => root.unmount());
    });

    it("ne coupe pas un coursier dont la course tourne, même sans session côté serveur", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      storeMission("A", "delivering");
      mockApi.getCourierShift.mockResolvedValue(null);
      const root = await mount();
      await settle();
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      act(() => root.unmount());
    });

    it("regarde la course enregistrée sur le téléphone, même si sa restauration est encore en cours", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      storeMission("A", "delivering");
      mockApi.getCourierShift.mockResolvedValue(null);
      let release!: () => void;
      mockGate.key = "qs_courier_active_mission_A";
      mockGate.hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      mockGate.remaining = 1; // seule la lecture de la restauration de course attend
      const root = await mount();
      await settle();
      expect(session.mission).toBeNull(); // la course n'est pas encore chargée en mémoire
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      await act(async () => {
        release();
      });
      await settle();
      expect(session.mission?.id).toBe("MIS-1");
      expect(session.online).toBe(true);
      act(() => root.unmount());
    });

    it("laisse les builds de test locaux en ligne sans session serveur", async () => {
      setDev(true);
      storeShift("A", 3 * HOUR, 2 * MIN);
      mockApi.getCourierShift.mockResolvedValue(null);
      const root = await mount();
      await settle();
      expect(session.online).toBe(true);
      expect(mockBg.stop).not.toHaveBeenCalled();
      act(() => root.unmount());
    });

    it("ignore la réponse si le coursier est passé hors ligne entre-temps", async () => {
      storeShift("A", 3 * HOUR, 2 * MIN);
      let answer!: (value: null) => void;
      mockApi.getCourierShift.mockReturnValue(
        new Promise<null>((resolve) => {
          answer = resolve;
        })
      );
      const root = await mount();
      expect(session.online).toBe(true);
      await act(async () => {
        await session.goOffline();
      });
      expect(session.online).toBe(false);
      expect(mockBg.stop).toHaveBeenCalledTimes(1);
      await act(async () => {
        answer(null);
      });
      await settle();
      // Une seule coupure : celle du coursier. La réponse tardive n'en ajoute pas.
      expect(mockBg.stop).toHaveBeenCalledTimes(1);
      expect(session.online).toBe(false);
      act(() => root.unmount());
    });
  });

  it("n'interroge pas les offres quand l'app n'est pas à l'écran", async () => {
    storeShift("A", 3 * HOUR, 2 * MIN);
    (AppState as { currentState: string }).currentState = "background";
    const root = await mount();
    expect(session.online).toBe(true);
    mockApi.listCourierOffers.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(30_000);
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(mockApi.listCourierOffers).not.toHaveBeenCalled();
    (AppState as { currentState: string }).currentState = "active";
    await act(async () => {
      jest.advanceTimersByTime(8_000);
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
    expect(mockApi.listCourierOffers).toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("écrit un signe de vie tant que l'app tourne en ligne", async () => {
    storeShift("A", 3 * HOUR, 2 * MIN);
    const root = await mount();
    const before = Number(mockDisk.get("qs_courier_shift_seen_A"));
    await act(async () => {
      jest.advanceTimersByTime(65_000);
    });
    expect(Number(mockDisk.get("qs_courier_shift_seen_A"))).toBeGreaterThan(before);
    act(() => root.unmount());
  });
});

describe("CourierSessionProvider · sonde de la course", () => {
  const alive = { id: "MIS-1", status: "delivering", order_ids: ["ORD-1"] };

  const mountWithMission = async () => {
    storeMission("A", "delivering");
    const root = await mount();
    mockApi.getMissionNavigation.mockClear();
    mockApi.getActiveCourierMission.mockClear();
    return root;
  };
  const advance = (ms: number) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });

  it("interroge la route de course active, pas la navigation", async () => {
    const root = await mountWithMission();
    mockApi.getActiveCourierMission.mockResolvedValue(alive);
    await advance(8_000); // the order is reserved (403 at mount): probe
    expect(mockApi.getActiveCourierMission).toHaveBeenCalled();
    expect(mockApi.getMissionNavigation).not.toHaveBeenCalled();
    expect(session.mission?.id).toBe("MIS-1");
    act(() => root.unmount());
  });

  it("quitte la course quand le serveur répond deux fois qu'elle n'existe plus", async () => {
    const root = await mountWithMission();
    mockApi.getActiveCourierMission.mockResolvedValue(null);
    await advance(8_000); // first "gone": still held
    expect(session.mission?.id).toBe("MIS-1");
    await advance(8_000); // confirmed
    expect(session.mission).toBeNull();
    act(() => root.unmount());
  });

  it("garde la course quand une seule réponse dit qu'elle a disparu", async () => {
    const root = await mountWithMission();
    mockApi.getActiveCourierMission.mockResolvedValueOnce(null);
    mockApi.getActiveCourierMission.mockResolvedValue(alive);
    await advance(8_000); // "gone" once
    await advance(8_000); // alive again: the count starts over
    await advance(8_000);
    await advance(8_000);
    expect(session.mission?.id).toBe("MIS-1");
    act(() => root.unmount());
  });

  it("retombe sur la navigation quand le backend n'a pas la route", async () => {
    const root = await mountWithMission();
    mockApi.getActiveCourierMission.mockResolvedValue(undefined);
    await advance(8_000);
    expect(mockApi.getMissionNavigation).toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("ne sonde rien quand l'app n'est pas à l'écran", async () => {
    const root = await mountWithMission();
    (AppState as { currentState: string }).currentState = "background";
    await advance(120_000);
    expect(mockApi.getActiveCourierMission).not.toHaveBeenCalled();
    expect(mockApi.getMissionNavigation).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
