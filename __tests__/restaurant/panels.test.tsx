import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { ApiError } from "@/lib/api/client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockApi = {
  listRestaurantClosures: jest.fn(),
  createRestaurantClosure: jest.fn(),
  deleteRestaurantClosure: jest.fn(),
  listRestaurantPromotions: jest.fn(),
  upsertRestaurantPromotion: jest.fn(),
  deleteRestaurantPromotion: jest.fn(),
  getRestaurantPerformance: jest.fn(),
  getOperationSettings: jest.fn(),
  updateOperationSettings: jest.fn(),
  listRestaurantMembers: jest.fn(),
  setRestaurantMemberStatus: jest.fn(),
  inviteRestaurantMember: jest.fn(),
};
jest.mock("@/lib/api/restaurantPartner", () => {
  const actual = jest.requireActual("@/lib/api/restaurantPartner");
  // La liste est écrite ici : la fabrique s'exécute avant l'initialisation de `mockApi`.
  const names = [
    "listRestaurantClosures",
    "createRestaurantClosure",
    "deleteRestaurantClosure",
    "listRestaurantPromotions",
    "upsertRestaurantPromotion",
    "deleteRestaurantPromotion",
    "getRestaurantPerformance",
    "getOperationSettings",
    "updateOperationSettings",
    "listRestaurantMembers",
    "setRestaurantMemberStatus",
    "inviteRestaurantMember",
  ];
  const wrapped: Record<string, unknown> = {};
  for (const name of names) {
    wrapped[name] = (...args: unknown[]) =>
      (mockApi as Record<string, jest.Mock>)[name](...args);
  }
  return { ...actual, ...wrapped };
});

const mockConfirm = jest.fn();
jest.mock("@/lib/ui/confirm", () => ({
  confirmAction: (...args: unknown[]) => mockConfirm(...args),
}));

import { ClosuresPanel } from "@/components/restaurant/ClosuresPanel";
import { OperationSettingsPanel } from "@/components/restaurant/OperationSettingsPanel";
import { PerformancePanel } from "@/components/restaurant/PerformancePanel";
import { PromotionsPanel } from "@/components/restaurant/PromotionsPanel";
import { RestaurantManagementTab } from "@/components/restaurant/RestaurantManagementTab";
import { TeamPanel } from "@/components/restaurant/TeamPanel";
import { TextField } from "@/components/ui/TextField";
import { normalizeRestaurantPerformance } from "@/lib/api/restaurantPartner";

const apiError = (status: number, code = "x", userMessage = "Erreur serveur.") =>
  new ApiError({ status, code, userMessage, raw: {} });

const ID = "REST-1";
const plain = (v: unknown) => String(v ?? "").replace(/[\u00a0\u202f]/g, " ");

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function mount(element: React.ReactElement) {
  const renderer = render(element);
  await settle();
  return renderer;
}

function allText(renderer: ReactTestRenderer): string {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === "string") out.push(node);
    else if (node && typeof node === "object" && "children" in node) {
      for (const child of (node as { children: unknown[] }).children ?? []) walk(child);
    }
  };
  walk(renderer.toJSON());
  return plain(out.join(""));
}

const buttons = (r: ReactTestRenderer, label: string) =>
  r.root.findAll(
    (n) =>
      n.props.accessibilityRole === "button" &&
      typeof n.props.onPress === "function" &&
      plain(n.props.accessibilityLabel) === label
  );
const button = (r: ReactTestRenderer, label: string) => {
  const found = buttons(r, label);
  if (found.length === 0) throw new Error(`Bouton introuvable : ${label}`);
  return found[0];
};
const hasButton = (r: ReactTestRenderer, label: string) => buttons(r, label).length > 0;
const isDisabled = (r: ReactTestRenderer, label: string) =>
  button(r, label).props.accessibilityState.disabled === true;
const input = (r: ReactTestRenderer, label: string) => {
  const found = r.root.findAll(
    (n) =>
      plain(n.props.accessibilityLabel) === label && typeof n.props.onChangeText === "function"
  );
  if (found.length === 0) throw new Error(`Champ introuvable : ${label}`);
  return found[0];
};
const type = (r: ReactTestRenderer, label: string, value: string) =>
  act(() => input(r, label).props.onChangeText(value));
const radio = (r: ReactTestRenderer, label: string) =>
  r.root.findAll(
    (n) =>
      n.props.accessibilityRole === "radio" &&
      typeof n.props.onPress === "function" &&
      plain(n.props.accessibilityLabel) === label
  )[0];

async function press(r: ReactTestRenderer, label: string) {
  await act(async () => {
    button(r, label).props.onPress();
  });
  await settle();
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  for (const fn of Object.values(mockApi)) fn.mockReset();
  mockConfirm.mockReset();
});

// ---------------------------------------------------------------------------

const CLOSURE = {
  id: "1",
  startsAt: "2030-12-24T08:00:00.000Z",
  endsAt: "2030-12-26T18:00:00.000Z",
  reason: "Congés",
};

describe("ClosuresPanel", () => {
  it("affiche la liste, le motif et l'état", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([CLOSURE]);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(mockApi.listRestaurantClosures).toHaveBeenCalledWith(ID);
    const text = allText(r);
    expect(text).toContain("Congés");
    expect(text).toContain("À venir");
    expect(text).toContain("décembre 2030");
  });

  it("état vide", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Aucune fermeture exceptionnelle prévue.");
  });

  it("chargement : un indicateur, pas de liste", async () => {
    mockApi.listRestaurantClosures.mockReturnValue(new Promise(() => {}));
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(
      r.root.findAll((n) => n.props.accessibilityLabel === "Chargement en cours").length
    ).toBeGreaterThan(0);
    expect(allText(r)).not.toContain("FERMETURES PRÉVUES");
  });

  it("403 : message imposé, sans bouton Réessayer", async () => {
    mockApi.listRestaurantClosures.mockRejectedValue(apiError(403));
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Réservé au compte restaurant de cet établissement.");
    expect(hasButton(r, "Réessayer")).toBe(false);
  });

  it("404 sur la lecture (ancien backend) : section indisponible, Réessayer proposé", async () => {
    mockApi.listRestaurantClosures.mockRejectedValue(apiError(404));
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Cette section n’est pas encore disponible sur le serveur.");
    expect(hasButton(r, "Réessayer")).toBe(true);
  });

  it("erreur : message du serveur et Réessayer relance le chargement", async () => {
    mockApi.listRestaurantClosures.mockRejectedValueOnce(apiError(500, "internal_error", "Panne."));
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Panne.");
    mockApi.listRestaurantClosures.mockResolvedValueOnce([CLOSURE]);
    await press(r, "Réessayer");
    expect(mockApi.listRestaurantClosures).toHaveBeenCalledTimes(2);
    expect(allText(r)).toContain("Congés");
    expect(hasButton(r, "Réessayer")).toBe(false);
  });

  it("supprimer : confirmation d'abord, rien n'est envoyé si on annule", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([CLOSURE]);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    const label = r.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        plain(n.props.accessibilityLabel).startsWith("Supprimer la fermeture")
    )[0];
    expect(label).toBeTruthy();

    mockConfirm.mockResolvedValue(false);
    await act(async () => {
      label.props.onPress();
    });
    await settle();
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockConfirm.mock.calls[0][0]).toMatchObject({
      title: "Supprimer cette fermeture ?",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    expect(mockApi.deleteRestaurantClosure).not.toHaveBeenCalled();
    expect(allText(r)).toContain("Congés");

    mockConfirm.mockResolvedValue(true);
    mockApi.deleteRestaurantClosure.mockResolvedValue(undefined);
    await act(async () => {
      label.props.onPress();
    });
    await settle();
    expect(mockApi.deleteRestaurantClosure).toHaveBeenCalledTimes(1);
    expect(mockApi.deleteRestaurantClosure).toHaveBeenCalledWith(ID, "1", expect.any(String));
    expect(allText(r)).toContain("Fermeture supprimée.");
    expect(allText(r)).toContain("Aucune fermeture exceptionnelle prévue.");
  });

  it("supprimer une fermeture déjà disparue (404) la retire de la liste sans erreur", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([CLOSURE]);
    mockConfirm.mockResolvedValue(true);
    mockApi.deleteRestaurantClosure.mockRejectedValue(apiError(404));
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    const del = r.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        plain(n.props.accessibilityLabel).startsWith("Supprimer la fermeture")
    )[0];
    await act(async () => {
      del.props.onPress();
    });
    await settle();
    expect(allText(r)).toContain("Cette fermeture n’existe plus.");
    expect(allText(r)).toContain("Aucune fermeture exceptionnelle prévue.");
  });

  async function fillValid(r: ReactTestRenderer) {
    type(r, "Début, date", "24/12/2030");
    type(r, "Début, heure", "08:00");
    type(r, "Fin, date", "26/12/2030");
    type(r, "Fin, heure", "18:00");
    type(r, "Motif (facultatif)", "Congés");
  }

  it("refuse un formulaire invalide sans appeler le serveur", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    await press(r, "Ajouter la fermeture");
    expect(mockApi.createRestaurantClosure).not.toHaveBeenCalled();
    expect(allText(r)).toContain("Début invalide");
    expect(allText(r)).toContain("Fin invalide");
  });

  it("crée la fermeture avec le bon corps et l'ajoute à la liste", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    mockApi.createRestaurantClosure.mockResolvedValue({ ...CLOSURE, id: "7" });
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    await fillValid(r);
    await press(r, "Ajouter la fermeture");
    expect(mockApi.createRestaurantClosure).toHaveBeenCalledTimes(1);
    const [id, body, key] = mockApi.createRestaurantClosure.mock.calls[0];
    expect(id).toBe(ID);
    expect(body).toEqual({
      startsAt: new Date(2030, 11, 24, 8, 0).toISOString(),
      endsAt: new Date(2030, 11, 26, 18, 0).toISOString(),
      reason: "Congés",
    });
    expect(key).toEqual(expect.any(String));
    expect(allText(r)).toContain("Fermeture enregistrée.");
    expect(allText(r)).toContain("Congés");
  });

  it("pas de double envoi : second appui ignoré, bouton désactivé pendant l'appel", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    const pending = deferred<typeof CLOSURE>();
    mockApi.createRestaurantClosure.mockReturnValue(pending.promise);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    await fillValid(r);
    const add = button(r, "Ajouter la fermeture");
    await act(async () => {
      add.props.onPress();
      add.props.onPress();
    });
    expect(mockApi.createRestaurantClosure).toHaveBeenCalledTimes(1);
    expect(isDisabled(r, "Ajouter la fermeture")).toBe(true);
    await act(async () => {
      pending.resolve(CLOSURE);
    });
    await settle();
    expect(isDisabled(r, "Ajouter la fermeture")).toBe(false);
  });

  it("après une coupure réseau, le réessai garde la même clé d'idempotence et le même corps", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    mockApi.createRestaurantClosure
      .mockRejectedValueOnce(apiError(0, "network_error", "Connexion impossible."))
      .mockResolvedValueOnce(CLOSURE);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    await fillValid(r);
    await press(r, "Ajouter la fermeture");
    expect(allText(r)).toContain("la demande ne sera pas enregistrée deux fois");
    await press(r, "Ajouter la fermeture");
    const [first, second] = mockApi.createRestaurantClosure.mock.calls;
    expect(second[2]).toBe(first[2]);
    expect(second[1]).toEqual(first[1]);
  });

  it("après un refus définitif (400), le réessai prend une nouvelle clé", async () => {
    mockApi.listRestaurantClosures.mockResolvedValue([]);
    mockApi.createRestaurantClosure
      .mockRejectedValueOnce(apiError(400, "restaurant_closure_invalid"))
      .mockResolvedValueOnce(CLOSURE);
    const r = await mount(<ClosuresPanel restaurantId={ID} />);
    await fillValid(r);
    await press(r, "Ajouter la fermeture");
    expect(allText(r)).toContain("Période invalide");
    await press(r, "Ajouter la fermeture");
    const [first, second] = mockApi.createRestaurantClosure.mock.calls;
    expect(second[2]).not.toBe(first[2]);
  });
});

// ---------------------------------------------------------------------------

const PROMO = {
  code: "NOEL10",
  description: "Fêtes",
  amount: 0,
  rateBps: 1000,
  cap: 2000,
  maxUses: null,
  maxUsesPerUser: 1,
  validFrom: "2026-12-01T00:00:00.000Z",
  validTo: null,
  active: true,
};

describe("PromotionsPanel", () => {
  it("liste les codes avec remise, validité et état", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([PROMO]);
    const r = await mount(<PromotionsPanel restaurantId={ID} />);
    const text = allText(r);
    expect(text).toContain("NOEL10");
    expect(text).toContain("10 %");
    expect(text).toContain("plafond 2 000 XAF");
    expect(text).toContain("Sans date de fin");
  });

  it("403 : réservé au compte restaurant, avec la précision propriétaire", async () => {
    mockApi.listRestaurantPromotions.mockRejectedValue(apiError(403));
    const r = await mount(<PromotionsPanel restaurantId={ID} />);
    expect(allText(r)).toContain(
      "Réservé au compte restaurant de cet établissement. Seul le propriétaire y a accès."
    );
    expect(hasButton(r, "Réessayer")).toBe(false);
  });

  it("supprimer : confirmation, puis DELETE avec le code et une clé", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([PROMO]);
    mockApi.deleteRestaurantPromotion.mockResolvedValue(undefined);
    const r = await mount(<PromotionsPanel restaurantId={ID} />);

    mockConfirm.mockResolvedValue(false);
    await press(r, "Supprimer la promotion NOEL10");
    expect(mockConfirm.mock.calls[0][0]).toMatchObject({ destructive: true, confirmLabel: "Supprimer" });
    expect(mockApi.deleteRestaurantPromotion).not.toHaveBeenCalled();

    mockConfirm.mockResolvedValue(true);
    await press(r, "Supprimer la promotion NOEL10");
    expect(mockApi.deleteRestaurantPromotion).toHaveBeenCalledWith(ID, "NOEL10", expect.any(String));
    expect(allText(r)).toContain("Aucune promotion pour le moment.");
  });

  it("désactiver demande confirmation ; activer n'en demande pas", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([PROMO]);
    mockApi.upsertRestaurantPromotion.mockImplementation(
      async (_id: string, promo: typeof PROMO) => promo
    );
    const r = await mount(<PromotionsPanel restaurantId={ID} />);

    mockConfirm.mockResolvedValue(false);
    await press(r, "Désactiver la promotion NOEL10");
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(mockApi.upsertRestaurantPromotion).not.toHaveBeenCalled();

    mockConfirm.mockResolvedValue(true);
    await press(r, "Désactiver la promotion NOEL10");
    expect(mockApi.upsertRestaurantPromotion).toHaveBeenCalledTimes(1);
    expect(mockApi.upsertRestaurantPromotion.mock.calls[0][1]).toMatchObject({
      code: "NOEL10",
      active: false,
    });
    expect(allText(r)).toContain("Désactivée");

    mockConfirm.mockClear();
    await press(r, "Activer la promotion NOEL10");
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(mockApi.upsertRestaurantPromotion.mock.calls[1][1]).toMatchObject({ active: true });
  });

  it("création : valide avant d'envoyer, puis envoie code en majuscules et 10 % = 1000 points de base", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([]);
    mockApi.upsertRestaurantPromotion.mockImplementation(
      async (_id: string, promo: typeof PROMO) => promo
    );
    const r = await mount(<PromotionsPanel restaurantId={ID} />);
    await press(r, "Nouvelle promotion");
    await press(r, "Enregistrer la promotion");
    expect(mockApi.upsertRestaurantPromotion).not.toHaveBeenCalled();
    expect(allText(r)).toContain("Code de 3 à 24 caractères");

    type(r, "Code", "bienvenue");
    type(r, "Remise en %", "10");
    await press(r, "Enregistrer la promotion");
    expect(mockApi.upsertRestaurantPromotion).toHaveBeenCalledTimes(1);
    expect(mockApi.upsertRestaurantPromotion.mock.calls[0][1]).toMatchObject({
      code: "BIENVENUE",
      rateBps: 1000,
      amount: 0,
      maxUses: null,
      maxUsesPerUser: 1,
      validTo: null,
      active: true,
    });
    expect(allText(r)).toContain("Promotion BIENVENUE enregistrée.");
    expect(allText(r)).toContain("BIENVENUE");
  });

  it("409 promotion_conflict : l'erreur s'affiche sur le champ code et le formulaire reste ouvert", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([]);
    mockApi.upsertRestaurantPromotion.mockRejectedValue(apiError(409, "promotion_conflict"));
    const r = await mount(<PromotionsPanel restaurantId={ID} />);
    await press(r, "Nouvelle promotion");
    type(r, "Code", "TAKEN");
    type(r, "Remise en %", "5");
    await press(r, "Enregistrer la promotion");
    expect(allText(r)).toContain("Ce code est déjà utilisé par un autre établissement.");
    expect(hasButton(r, "Enregistrer la promotion")).toBe(true);
  });

  it("modification : le code n'est pas modifiable et le début de validité est renvoyé tel quel", async () => {
    mockApi.listRestaurantPromotions.mockResolvedValue([PROMO]);
    mockApi.upsertRestaurantPromotion.mockImplementation(
      async (_id: string, promo: typeof PROMO) => promo
    );
    const r = await mount(<PromotionsPanel restaurantId={ID} />);
    await press(r, "Modifier la promotion NOEL10");
    expect(() => input(r, "Code")).toThrow();
    type(r, "Remise en %", "15");
    await press(r, "Enregistrer la promotion");
    expect(mockApi.upsertRestaurantPromotion.mock.calls[0][1]).toMatchObject({
      code: "NOEL10",
      rateBps: 1500,
      validFrom: PROMO.validFrom,
    });
  });
});

// ---------------------------------------------------------------------------

const SERVER_SETTINGS = {
  acceptingOrders: true,
  acceptanceSlaSec: 180,
  pausedUntil: undefined,
  pauseReason: undefined,
  serverTime: undefined,
};

describe("OperationSettingsPanel", () => {
  it("montre le réglage actuel ; Enregistrer reste désactivé tant que rien ne change", async () => {
    mockApi.getOperationSettings.mockResolvedValue(SERVER_SETTINGS);
    const r = await mount(<OperationSettingsPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Réglage actuel : 3 min");
    expect(allText(r)).toContain("Ouverte");
    expect(isDisabled(r, "Enregistrer le délai")).toBe(true);
  });

  it("envoie le délai choisi en secondes", async () => {
    mockApi.getOperationSettings.mockResolvedValue(SERVER_SETTINGS);
    mockApi.updateOperationSettings.mockResolvedValue({ ...SERVER_SETTINGS, acceptanceSlaSec: 240 });
    const r = await mount(<OperationSettingsPanel restaurantId={ID} />);
    await act(async () => radio(r, "4 min").props.onPress());
    expect(isDisabled(r, "Enregistrer le délai")).toBe(false);
    await press(r, "Enregistrer le délai");
    expect(mockApi.updateOperationSettings).toHaveBeenCalledWith(
      ID,
      { acceptanceSlaSec: 240 },
      expect.any(String)
    );
    expect(allText(r)).toContain("Délai d’acceptation enregistré.");
    expect(allText(r)).toContain("Réglage actuel : 4 min");
    expect(isDisabled(r, "Enregistrer le délai")).toBe(true);
  });

  it("403 à l'enregistrement : seul le propriétaire peut modifier", async () => {
    mockApi.getOperationSettings.mockResolvedValue(SERVER_SETTINGS);
    mockApi.updateOperationSettings.mockRejectedValue(apiError(403));
    const r = await mount(<OperationSettingsPanel restaurantId={ID} />);
    await act(async () => radio(r, "2 min").props.onPress());
    await press(r, "Enregistrer le délai");
    expect(allText(r)).toContain("Seul le propriétaire peut modifier ce réglage.");
  });

  it("affiche la pause en cours", async () => {
    mockApi.getOperationSettings.mockResolvedValue({
      ...SERVER_SETTINGS,
      acceptingOrders: false,
      pausedUntil: "2030-12-16T18:00:00.000Z",
      pauseReason: "Rupture de gaz",
    });
    const r = await mount(<OperationSettingsPanel restaurantId={ID} />);
    const text = allText(r);
    expect(text).toContain("En pause");
    expect(text).toContain("Rupture de gaz");
    expect(text).toContain("Jusqu’au");
  });
});

// ---------------------------------------------------------------------------

describe("PerformancePanel", () => {
  it("réponse vide : des tirets partout, jamais de faux 0, de NaN ni de undefined", async () => {
    mockApi.getRestaurantPerformance.mockResolvedValue(normalizeRestaurantPerformance({}));
    const r = await mount(<PerformancePanel restaurantId={ID} />);
    const text = allText(r);
    expect(text).toContain("—");
    expect(text).not.toMatch(/NaN|undefined|null/);
    expect(text).not.toMatch(/(^|\D)0 %/);
    expect(text).not.toContain("Score indicatif");
  });

  it("score en observation, échantillon faible, note masquée sans avis", async () => {
    mockApi.getRestaurantPerformance.mockResolvedValue(
      normalizeRestaurantPerformance({
        period_days: 28,
        score: 52.5,
        score_status: "shadow",
        breakdown: { reliability: 50, rating: 50, conversion: 50, menu_quality: 0 },
        impressions: 3,
        orders: 0,
        rating_average: 0,
        rating_count: 0,
        prep_measured_orders: 0,
        prep_on_time_orders: 0,
        minimum_sample_ready: false,
        recommendations: [{ code: "complete_menu", priority: "high", message: "Ajoutez une photo." }],
      })
    );
    const r = await mount(<PerformancePanel restaurantId={ID} />);
    const text = allText(r);
    expect(text).toContain("53");
    expect(text).toContain("Score indicatif");
    expect(text).toContain("Échantillon encore faible");
    expect(text).toContain("Aucun avis");
    expect(text).not.toContain("0.0 / 5");
    expect(text).toContain("Priorité haute");
    expect(text).toContain("Ajoutez une photo.");
  });

  it("changer de période relance la requête avec days = 7", async () => {
    mockApi.getRestaurantPerformance.mockResolvedValue(normalizeRestaurantPerformance({}));
    const r = await mount(<PerformancePanel restaurantId={ID} />);
    expect(mockApi.getRestaurantPerformance).toHaveBeenLastCalledWith(ID, 28);
    await act(async () => radio(r, "7 jours").props.onPress());
    await settle();
    expect(mockApi.getRestaurantPerformance).toHaveBeenLastCalledWith(ID, 7);
  });

  it("403 : réservé au propriétaire", async () => {
    mockApi.getRestaurantPerformance.mockRejectedValue(apiError(403));
    const r = await mount(<PerformancePanel restaurantId={ID} />);
    expect(allText(r)).toContain("Réservé au compte restaurant de cet établissement.");
  });
});

// ---------------------------------------------------------------------------

const OWNER = { accountId: "REST-1", role: "owner", status: "active", displayName: "Awa", email: "awa@x.cm" };
const COOK = { accountId: "USR-2", role: "kitchen", status: "active", displayName: "Paul", email: "paul@x.cm" };
const OFF = { accountId: "USR-3", role: "manager", status: "suspended", displayName: "Lea", email: "lea@x.cm" };

describe("TeamPanel", () => {
  it("liste les membres ; aucun bouton pour suspendre son propre compte", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER, COOK, OFF]);
    const r = await mount(<TeamPanel restaurantId={ID} currentAccountId="REST-1" />);
    const text = allText(r);
    expect(text).toContain("Propriétaire · Votre compte");
    expect(text).toContain("Suspendu");
    expect(hasButton(r, "Suspendre Awa")).toBe(false);
    expect(hasButton(r, "Suspendre Paul")).toBe(true);
    expect(hasButton(r, "Réactiver Lea")).toBe(true);
  });

  it("403 : réservé au compte restaurant, précision propriétaire, pas de Réessayer", async () => {
    mockApi.listRestaurantMembers.mockRejectedValue(apiError(403));
    const r = await mount(<TeamPanel restaurantId={ID} />);
    expect(allText(r)).toContain("Seul le propriétaire y a accès.");
    expect(hasButton(r, "Réessayer")).toBe(false);
  });

  it("suspendre : confirmation d'abord, PATCH seulement si on confirme", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER, COOK]);
    mockApi.setRestaurantMemberStatus.mockResolvedValue(undefined);
    const r = await mount(<TeamPanel restaurantId={ID} currentAccountId="REST-1" />);

    mockConfirm.mockResolvedValue(false);
    await press(r, "Suspendre Paul");
    expect(mockConfirm.mock.calls[0][0]).toMatchObject({
      title: "Suspendre Paul ?",
      confirmLabel: "Suspendre",
      destructive: true,
    });
    expect(mockApi.setRestaurantMemberStatus).not.toHaveBeenCalled();

    mockConfirm.mockResolvedValue(true);
    await press(r, "Suspendre Paul");
    expect(mockApi.setRestaurantMemberStatus).toHaveBeenCalledWith(
      ID,
      "USR-2",
      "suspended",
      expect.any(String)
    );
    expect(allText(r)).toContain("Compte suspendu.");
    expect(hasButton(r, "Réactiver Paul")).toBe(true);
  });

  it("réactiver ne demande pas de confirmation", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OFF]);
    mockApi.setRestaurantMemberStatus.mockResolvedValue(undefined);
    const r = await mount(<TeamPanel restaurantId={ID} />);
    await press(r, "Réactiver Lea");
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(mockApi.setRestaurantMemberStatus).toHaveBeenCalledWith(ID, "USR-3", "active", expect.any(String));
  });

  it("409 last_restaurant_owner : message clair, le membre reste actif", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([COOK]);
    mockConfirm.mockResolvedValue(true);
    mockApi.setRestaurantMemberStatus.mockRejectedValue(apiError(409, "last_restaurant_owner"));
    const r = await mount(<TeamPanel restaurantId={ID} />);
    await press(r, "Suspendre Paul");
    expect(allText(r)).toContain("dernier propriétaire actif");
    expect(hasButton(r, "Suspendre Paul")).toBe(true);
  });

  it("invitation : adresse invalide refusée sans appel ; valide, le code s'affiche une fois", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER]);
    mockApi.inviteRestaurantMember.mockResolvedValue({
      id: "RIN-1",
      email: "chef@x.cm",
      role: "manager",
      expiresAt: "2030-12-19T10:00:00.000Z",
      token: "TOKEN-SECRET-123",
    });
    const r = await mount(<TeamPanel restaurantId={ID} />);

    type(r, "Adresse e-mail", "pas une adresse");
    await press(r, "Créer l’invitation");
    expect(mockApi.inviteRestaurantMember).not.toHaveBeenCalled();
    expect(allText(r)).toContain("Adresse e-mail invalide");

    type(r, "Adresse e-mail", "chef@x.cm");
    await act(async () => radio(r, "Gérant").props.onPress());
    await press(r, "Créer l’invitation");
    expect(mockApi.inviteRestaurantMember).toHaveBeenCalledWith(
      ID,
      { email: "chef@x.cm", role: "manager" },
      expect.any(String)
    );
    expect(allText(r)).toContain("TOKEN-SECRET-123");
    expect(hasButton(r, "Partager le code")).toBe(true);

    await press(r, "Masquer");
    expect(allText(r)).not.toContain("TOKEN-SECRET-123");
  });

  it("409 invitation_pending : l'erreur est sur le champ e-mail", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER]);
    mockApi.inviteRestaurantMember.mockRejectedValue(apiError(409, "invitation_pending"));
    const r = await mount(<TeamPanel restaurantId={ID} />);
    type(r, "Adresse e-mail", "chef@x.cm");
    await press(r, "Créer l’invitation");
    expect(allText(r)).toContain("Une invitation active existe déjà pour cette adresse.");
  });
});

// ---------------------------------------------------------------------------

describe("RestaurantManagementTab", () => {
  beforeEach(() => {
    mockApi.listRestaurantClosures.mockResolvedValue([CLOSURE]);
    mockApi.listRestaurantPromotions.mockResolvedValue([PROMO]);
    mockApi.getRestaurantPerformance.mockResolvedValue(normalizeRestaurantPerformance({}));
    mockApi.getOperationSettings.mockResolvedValue(SERVER_SETTINGS);
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER]);
  });

  const header = (r: ReactTestRenderer, title: string) => button(r, title);
  const expanded = (r: ReactTestRenderer, title: string) =>
    header(r, title).props.accessibilityState.expanded;

  it("ouvre Fermetures par défaut et n'interroge que la section ouverte", async () => {
    const r = await mount(<RestaurantManagementTab restaurantId={ID} />);
    expect(expanded(r, "Fermetures")).toBe(true);
    for (const title of ["Promotions", "Performance", "Réglages", "Équipe"]) {
      expect(expanded(r, title)).toBe(false);
    }
    expect(mockApi.listRestaurantClosures).toHaveBeenCalledTimes(1);
    expect(mockApi.listRestaurantPromotions).not.toHaveBeenCalled();
    expect(mockApi.getRestaurantPerformance).not.toHaveBeenCalled();
    expect(mockApi.getOperationSettings).not.toHaveBeenCalled();
    expect(mockApi.listRestaurantMembers).not.toHaveBeenCalled();
  });

  it("une seule section ouverte à la fois ; rouvrir la même la replie", async () => {
    const r = await mount(<RestaurantManagementTab restaurantId={ID} currentAccountId="REST-1" />);
    await press(r, "Promotions");
    expect(expanded(r, "Promotions")).toBe(true);
    expect(expanded(r, "Fermetures")).toBe(false);
    expect(allText(r)).toContain("NOEL10");
    expect(allText(r)).not.toContain("FERMETURES PRÉVUES");
    expect(mockApi.listRestaurantPromotions).toHaveBeenCalledTimes(1);

    await press(r, "Équipe");
    expect(expanded(r, "Équipe")).toBe(true);
    expect(expanded(r, "Promotions")).toBe(false);
    expect(mockApi.listRestaurantMembers).toHaveBeenCalledTimes(1);

    await press(r, "Équipe");
    expect(expanded(r, "Équipe")).toBe(false);
    for (const title of ["Fermetures", "Promotions", "Performance", "Réglages"]) {
      expect(expanded(r, title)).toBe(false);
    }
  });

  it("accessibilité : chaque champ a un libellé, chaque bouton un nom et une zone d'au moins 44 px", async () => {
    mockApi.listRestaurantMembers.mockResolvedValue([OWNER, COOK]);
    const r = await mount(<RestaurantManagementTab restaurantId={ID} />);
    for (const title of ["Fermetures", "Promotions", "Performance", "Réglages", "Équipe"]) {
      if (!expanded(r, title)) await press(r, title);
      if (title === "Promotions") await press(r, "Nouvelle promotion");
      // `TextField` lui-même reçoit `label`, pas `accessibilityLabel` : c'est le TextInput
      // qu'il rend qui porte le libellé lu par les lecteurs d'écran.
      const unlabeled = r.root.findAll(
        (n) =>
          n.type !== TextField &&
          (typeof n.props.onChangeText === "function" || n.props.accessibilityRole === "button") &&
          !plain(n.props.accessibilityLabel)
      );
      expect(unlabeled.map((n) => n.props.placeholder ?? n.type)).toEqual([]);
      const small = r.root.findAll((n) => {
        if (typeof n.type === "string" || n.props.accessibilityRole !== "button") return false;
        const style = ([] as { minHeight?: number }[]).concat(n.props.style ?? []).flat();
        return !style.some((s) => (s?.minHeight ?? 0) >= 44);
      });
      expect(small.map((n) => n.props.accessibilityLabel)).toEqual([]);
    }
  });
});
