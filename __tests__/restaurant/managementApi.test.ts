import { ApiError } from "@/lib/api/client";

const mockRequest = jest.fn();
jest.mock("@/lib/api/client", () => {
  const actual = jest.requireActual("@/lib/api/client");
  return { ...actual, authedRequest: (...a: unknown[]) => mockRequest(...a) };
});

import {
  closureRequestBody,
  createRestaurantClosure,
  deleteRestaurantClosure,
  deleteRestaurantPromotion,
  getOperationSettings,
  getRestaurantPerformance,
  inviteRestaurantMember,
  listRestaurantClosures,
  listRestaurantMembers,
  listRestaurantPromotions,
  normalizeOperationSettings,
  normalizeRestaurantClosure,
  normalizeRestaurantMember,
  normalizeRestaurantPerformance,
  normalizeRestaurantPromotion,
  parseInstant,
  promotionRequestBody,
  setRestaurantMemberStatus,
  updateOperationSettings,
  upsertRestaurantPromotion,
  type RestaurantPromotion,
} from "@/lib/api/restaurantPartner";

const apiError = (status: number, code = "x") =>
  new ApiError({ status, code, userMessage: "x", raw: {} });

beforeEach(() => mockRequest.mockReset());

const call = (n = 0) => mockRequest.mock.calls[n] as [string, Record<string, unknown> | undefined];

describe("parseInstant", () => {
  it("lit les 9 décimales de Go et les 6 de Postgres sans dépendre du moteur JS", () => {
    const base = Date.parse("2026-12-20T08:00:00.123Z");
    expect(parseInstant("2026-12-20T08:00:00.123456789Z")).toBe(base);
    expect(parseInstant("2026-12-20T08:00:00.123456Z")).toBe(base);
    expect(parseInstant("2026-12-20T08:00:00.123Z")).toBe(base);
    expect(parseInstant("2026-12-20T09:00:00.123456+01:00")).toBe(base);
  });

  it("reste lisible avec un moteur strict qui refuse plus de 3 décimales (simulé : Hermes non vérifié)", () => {
    const real = Date.parse;
    const strict = jest.spyOn(Date, "parse").mockImplementation((text: string) =>
      /\.\d{4,}/.test(text) ? Number.NaN : real(text)
    );
    try {
      expect(parseInstant("2026-12-20T08:00:00.123456789Z")).toBe(real("2026-12-20T08:00:00.123Z"));
      expect(normalizeRestaurantClosure({
        id: 1,
        starts_at: "2026-12-20T08:00:00.123456Z",
        ends_at: "2026-12-21T08:00:00.654321Z",
      })).toMatchObject({ startsAt: "2026-12-20T08:00:00.123Z", endsAt: "2026-12-21T08:00:00.654Z" });
    } finally {
      strict.mockRestore();
    }
  });

  it("renvoie undefined pour une date illisible ou absente", () => {
    expect(parseInstant("demain")).toBeUndefined();
    expect(parseInstant("")).toBeUndefined();
    expect(parseInstant(undefined)).toBeUndefined();
    expect(parseInstant(null)).toBeUndefined();
  });
});

describe("fermetures", () => {
  const raw = [
    { id: 2, starts_at: "2026-12-26T08:00:00Z", ends_at: "2026-12-27T08:00:00Z", reason: "Noël" },
    { id: 1, starts_at: "2026-12-20T08:00:00.123456789Z", ends_at: "2026-12-21T08:00:00Z" },
  ];

  it("lit la liste nue ou enveloppée (closures, items, data) et la trie par début", async () => {
    for (const payload of [
      raw,
      { closures: raw },
      { items: raw },
      { data: { closures: raw } },
    ]) {
      mockRequest.mockResolvedValueOnce(payload);
      const list = await listRestaurantClosures("REST-1");
      expect(list.map((c) => c.id)).toEqual(["1", "2"]);
    }
    expect(call()[0]).toBe("/restaurants/REST-1/closures");
    expect(call()[1]).toBeUndefined();
  });

  it("garde l'identifiant numérique du serveur sous forme de chaîne et normalise la date", async () => {
    mockRequest.mockResolvedValueOnce({ closures: raw });
    const [first] = await listRestaurantClosures("REST-1");
    expect(first).toEqual({
      id: "1",
      startsAt: "2026-12-20T08:00:00.123Z",
      endsAt: "2026-12-21T08:00:00.000Z",
      reason: undefined,
    });
  });

  it("écarte les fermetures sans identifiant ou aux dates illisibles, et tolère une liste absente", async () => {
    mockRequest.mockResolvedValueOnce({
      closures: [
        { starts_at: "2026-12-20T08:00:00Z", ends_at: "2026-12-21T08:00:00Z" },
        { id: 3, starts_at: "pas une date", ends_at: "2026-12-21T08:00:00Z" },
        { id: 4, starts_at: "2026-12-20T08:00:00Z" },
        null,
        "texte",
        { id: 5, starts_at: "2026-12-20T08:00:00Z", ends_at: "2026-12-21T08:00:00Z" },
      ],
    });
    expect((await listRestaurantClosures("REST-1")).map((c) => c.id)).toEqual(["5"]);
    mockRequest.mockResolvedValueOnce({});
    expect(await listRestaurantClosures("REST-1")).toEqual([]);
    mockRequest.mockResolvedValueOnce(null);
    expect(await listRestaurantClosures("REST-1")).toEqual([]);
  });

  it("encode l'identifiant du restaurant dans le chemin", async () => {
    mockRequest.mockResolvedValueOnce({ closures: [] });
    await listRestaurantClosures("REST/1 x");
    expect(call()[0]).toBe("/restaurants/REST%2F1%20x/closures");
  });

  it("crée : POST /closures avec starts_at, ends_at, reason et la clé d'idempotence", async () => {
    mockRequest.mockResolvedValueOnce({
      id: 9,
      starts_at: "2026-12-26T08:00:00Z",
      ends_at: "2026-12-27T08:00:00Z",
      reason: "Noël",
    });
    const created = await createRestaurantClosure(
      "REST-1",
      { startsAt: "2026-12-26T09:00:00+01:00", endsAt: "2026-12-27T08:00:00.000Z", reason: "  Noël  " },
      "key-1"
    );
    const [path, options] = call();
    expect(path).toBe("/restaurants/REST-1/closures");
    expect(options).toEqual({
      method: "POST",
      body: {
        starts_at: "2026-12-26T08:00:00.000Z",
        ends_at: "2026-12-27T08:00:00.000Z",
        reason: "Noël",
      },
      idempotencyKey: "key-1",
    });
    expect(created).toMatchObject({ id: "9", reason: "Noël" });
  });

  it("n'envoie pas de motif vide et génère une clé quand on n'en donne pas", async () => {
    mockRequest.mockResolvedValueOnce({});
    const created = await createRestaurantClosure("REST-1", {
      startsAt: "2026-12-26T08:00:00Z",
      endsAt: "2026-12-27T08:00:00Z",
      reason: "   ",
    });
    const options = call()[1] as { body: Record<string, unknown>; idempotencyKey: string };
    expect(options.body).not.toHaveProperty("reason");
    expect(options.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(created).toBeNull();
  });

  it("closureRequestBody laisse une date illisible telle quelle pour que le serveur réponde 400", () => {
    expect(closureRequestBody({ startsAt: "zzz", endsAt: "2026-12-27T08:00:00Z" }).starts_at).toBe("zzz");
  });

  it("supprime : DELETE /closures/{id} avec clé d'idempotence", async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    await deleteRestaurantClosure("REST-1", "42", "key-2");
    expect(call()).toEqual([
      "/restaurants/REST-1/closures/42",
      { method: "DELETE", idempotencyKey: "key-2" },
    ]);
  });

  it("laisse remonter 403, 404 et 405 sans les masquer", async () => {
    for (const status of [403, 404, 405]) {
      mockRequest.mockRejectedValueOnce(apiError(status));
      await expect(listRestaurantClosures("REST-1")).rejects.toMatchObject({
        problem: { status },
      });
    }
  });

  it("normalizeRestaurantClosure accepte l'enveloppe closure et les clés camelCase", () => {
    expect(
      normalizeRestaurantClosure({
        closure: { closure_id: "7", startsAt: "2026-12-20T08:00:00Z", endsAt: "2026-12-21T08:00:00Z" },
      })
    ).toMatchObject({ id: "7" });
  });
});

describe("promotions", () => {
  const server = {
    code: "BIENVENUE10",
    description: "Dix pour cent",
    amount: 0,
    rate_bps: 1000,
    cap: 2000,
    max_uses: 50,
    max_uses_per_user: 2,
    valid_from: "2026-12-01T00:00:00Z",
    valid_to: "2026-12-31T23:59:00Z",
    active: true,
  };

  it("lit la liste enveloppée {items}, nue ou {promotions}", async () => {
    for (const payload of [{ items: [server] }, [server], { promotions: [server] }]) {
      mockRequest.mockResolvedValueOnce(payload);
      expect(await listRestaurantPromotions("REST-1")).toHaveLength(1);
    }
    expect(call()[0]).toBe("/restaurants/REST-1/promotions");
  });

  it("traduit les champs snake_case du serveur", () => {
    expect(normalizeRestaurantPromotion(server)).toEqual({
      code: "BIENVENUE10",
      description: "Dix pour cent",
      amount: 0,
      rateBps: 1000,
      cap: 2000,
      maxUses: 50,
      maxUsesPerUser: 2,
      validFrom: "2026-12-01T00:00:00.000Z",
      validTo: "2026-12-31T23:59:00.000Z",
      active: true,
    });
  });

  it("champs absents : illimité, un usage par client, jamais active par défaut", () => {
    expect(normalizeRestaurantPromotion({ code: "X1" })).toEqual({
      code: "X1",
      description: undefined,
      amount: 0,
      rateBps: 0,
      cap: 0,
      maxUses: null,
      maxUsesPerUser: 1,
      validFrom: undefined,
      validTo: null,
      active: false,
    });
    expect(normalizeRestaurantPromotion({ amount: 100 })).toBeNull();
    expect(normalizeRestaurantPromotion(null)).toBeNull();
  });

  it("lit les booléens et nombres envoyés en chaîne", () => {
    expect(
      normalizeRestaurantPromotion({ code: "A1", active: "true", rate_bps: "500", valid_to: null })
    ).toMatchObject({ active: true, rateBps: 500, validTo: null });
  });

  const promo: RestaurantPromotion = {
    code: " NOEL ",
    description: " Fêtes ",
    amount: 500.4,
    rateBps: 12_345,
    cap: -3,
    maxUses: 0,
    maxUsesPerUser: 0,
    validFrom: "2026-12-01T01:00:00+01:00",
    validTo: null,
    active: false,
  };

  it("promotionRequestBody : entiers, bornes du serveur, code dans le corps", () => {
    expect(promotionRequestBody(promo)).toEqual({
      code: "NOEL",
      description: "Fêtes",
      amount: 500,
      rate_bps: 10_000,
      cap: 0,
      max_uses: 1,
      max_uses_per_user: 1,
      valid_from: "2026-12-01T00:00:00.000Z",
      valid_to: null,
      active: false,
    });
  });

  it("promotionRequestBody : sans début connu, valid_from est omis (le serveur met maintenant)", () => {
    const body = promotionRequestBody({ ...promo, validFrom: undefined, maxUses: null });
    expect(body).not.toHaveProperty("valid_from");
    expect(body.max_uses).toBeNull();
  });

  it("promotionRequestBody ne produit jamais NaN ni décimal", () => {
    const body = promotionRequestBody({ ...promo, amount: Number.NaN, cap: 10.6 });
    expect(body.amount).toBe(0);
    expect(body.cap).toBe(11);
    expect(Number.isInteger(body.rate_bps)).toBe(true);
  });

  it("upsert : PUT /promotions/{code encodé} avec corps complet et clé", async () => {
    mockRequest.mockResolvedValueOnce(server);
    const saved = await upsertRestaurantPromotion(
      "REST-1",
      { ...promo, code: "A B", rateBps: 1000, amount: 0, cap: 0, maxUses: null, maxUsesPerUser: 1 },
      "key-3"
    );
    const [path, options] = call();
    expect(path).toBe("/restaurants/REST-1/promotions/A%20B");
    expect(options).toMatchObject({ method: "PUT", idempotencyKey: "key-3" });
    expect((options as { body: { code: string } }).body.code).toBe("A B");
    expect(saved?.code).toBe("BIENVENUE10");
  });

  it("upsert : un 409 promotion_conflict remonte avec son code", async () => {
    mockRequest.mockRejectedValueOnce(apiError(409, "promotion_conflict"));
    await expect(upsertRestaurantPromotion("REST-1", promo, "k")).rejects.toMatchObject({
      problem: { status: 409, code: "promotion_conflict" },
    });
  });

  it("supprime : DELETE /promotions/{code} avec clé", async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    await deleteRestaurantPromotion("REST-1", "BIENVENUE10", "key-4");
    expect(call()).toEqual([
      "/restaurants/REST-1/promotions/BIENVENUE10",
      { method: "DELETE", idempotencyKey: "key-4" },
    ]);
  });
});

describe("performance", () => {
  it("demande 28 jours par défaut et la période choisie sinon", async () => {
    mockRequest.mockResolvedValue({});
    await getRestaurantPerformance("REST-1");
    await getRestaurantPerformance("REST-1", 7);
    await getRestaurantPerformance("REST-1", 90);
    expect(mockRequest.mock.calls.map((c) => c[0])).toEqual([
      "/restaurants/REST-1/performance?days=28",
      "/restaurants/REST-1/performance?days=7",
      "/restaurants/REST-1/performance?days=90",
    ]);
  });

  it("réponse vide : tous les chiffres sont null, jamais un faux 0", () => {
    const p = normalizeRestaurantPerformance({});
    expect(p.score).toBeNull();
    expect(p.orders).toBeNull();
    expect(p.ratingAverage).toBeNull();
    expect(p.breakdown).toEqual({ reliability: null, rating: null, conversion: null, menuQuality: null });
    expect(p.activePromotion).toBeNull();
    expect(p.minimumSampleReady).toBeNull();
    expect(p.recommendations).toEqual([]);
    expect(normalizeRestaurantPerformance(null).score).toBeNull();
    expect(normalizeRestaurantPerformance("n'importe quoi").orders).toBeNull();
  });

  it("lit la réponse du serveur, nue ou enveloppée", () => {
    const server = {
      restaurant_id: "REST-1",
      period_days: 28,
      score: 61.5,
      score_status: "shadow",
      breakdown: { reliability: 80, rating: 50, conversion: 50, menu_quality: 40 },
      impressions: 120,
      menu_views: 60,
      add_to_carts: 20,
      quotes: 10,
      orders: 8,
      delivered_orders: 7,
      on_time_orders: 6,
      prep_measured_orders: 6,
      prep_on_time_orders: 5,
      average_prep_sec: 612.4,
      rating_average: 4.5,
      rating_count: 6,
      menu_items: 10,
      complete_menu_items: 4,
      active_promotion: false,
      minimum_sample_ready: true,
      recommendations: [
        { code: "complete_menu", priority: "high", message: "Ajoutez une photo." },
        { code: "sans_message", priority: "low" },
      ],
    };
    for (const payload of [server, { performance: server }, { data: server }]) {
      const p = normalizeRestaurantPerformance(payload);
      expect(p).toMatchObject({
        periodDays: 28,
        score: 61.5,
        scoreStatus: "shadow",
        impressions: 120,
        menuViews: 60,
        addToCarts: 20,
        quotes: 10,
        deliveredOrders: 7,
        onTimeOrders: 6,
        prepMeasuredOrders: 6,
        prepOnTimeOrders: 5,
        averagePrepSec: 612.4,
        ratingAverage: 4.5,
        ratingCount: 6,
        menuItems: 10,
        completeMenuItems: 4,
        activePromotion: false,
        minimumSampleReady: true,
      });
      expect(p.breakdown.menuQuality).toBe(40);
      expect(p.recommendations).toEqual([
        { code: "complete_menu", priority: "high", message: "Ajoutez une photo." },
      ]);
    }
  });

  it("une valeur 0 envoyée par le serveur reste 0 (différent d'absent)", () => {
    expect(normalizeRestaurantPerformance({ orders: 0, score: 0 })).toMatchObject({
      orders: 0,
      score: 0,
    });
  });

  it("laisse remonter un 400 growth_period_invalid", async () => {
    mockRequest.mockRejectedValueOnce(apiError(400, "growth_period_invalid"));
    await expect(getRestaurantPerformance("REST-1", 28)).rejects.toMatchObject({
      problem: { code: "growth_period_invalid" },
    });
  });
});

describe("réglages d'exploitation", () => {
  const server = {
    restaurant_id: "REST-1",
    accepting_orders: false,
    paused_until: "2026-12-16T18:00:00.5Z",
    pause_reason: "Rupture de gaz",
    acceptance_sla_sec: 180,
    server_time: "2026-12-16T10:00:00Z",
  };

  it("lit les réglages, nus ou enveloppés", () => {
    for (const payload of [server, { settings: server }, { data: server }]) {
      expect(normalizeOperationSettings(payload)).toEqual({
        acceptingOrders: false,
        pausedUntil: "2026-12-16T18:00:00.500Z",
        pauseReason: "Rupture de gaz",
        acceptanceSlaSec: 180,
        serverTime: "2026-12-16T10:00:00.000Z",
      });
    }
  });

  it("champs absents : null plutôt qu'une valeur inventée", () => {
    expect(normalizeOperationSettings({})).toEqual({
      acceptingOrders: null,
      pausedUntil: undefined,
      pauseReason: undefined,
      acceptanceSlaSec: null,
      serverTime: undefined,
    });
    expect(normalizeOperationSettings({ accepting_orders: true, paused_until: null })).toMatchObject({
      acceptingOrders: true,
      pausedUntil: undefined,
    });
  });

  it("GET /operation-settings", async () => {
    mockRequest.mockResolvedValueOnce(server);
    const settings = await getOperationSettings("REST-1");
    expect(call()).toEqual(["/restaurants/REST-1/operation-settings"]);
    expect(settings.acceptanceSlaSec).toBe(180);
  });

  it("PATCH /operation-settings avec acceptance_sla_sec entier et une clé", async () => {
    mockRequest.mockResolvedValueOnce({ ...server, acceptance_sla_sec: 240 });
    const next = await updateOperationSettings("REST-1", { acceptanceSlaSec: 239.6 }, "key-5");
    expect(call()).toEqual([
      "/restaurants/REST-1/operation-settings",
      { method: "PATCH", body: { acceptance_sla_sec: 240 }, idempotencyKey: "key-5" },
    ]);
    expect(next.acceptanceSlaSec).toBe(240);
  });

  it("laisse remonter 403 (non propriétaire) et 400 acceptance_sla_invalid", async () => {
    mockRequest.mockRejectedValueOnce(apiError(403));
    await expect(updateOperationSettings("REST-1", { acceptanceSlaSec: 180 }, "k")).rejects.toMatchObject({
      problem: { status: 403 },
    });
    mockRequest.mockRejectedValueOnce(apiError(400, "acceptance_sla_invalid"));
    await expect(updateOperationSettings("REST-1", { acceptanceSlaSec: 60 }, "k")).rejects.toMatchObject({
      problem: { code: "acceptance_sla_invalid" },
    });
  });
});

describe("équipe", () => {
  const member = {
    id: "RM-1",
    restaurant_id: "REST-1",
    account_id: "REST-1",
    role: "Owner",
    status: "ACTIVE",
    display_name: "Awa",
    email: "awa@example.com",
    created_at: "2026-12-01T10:00:00.123456Z",
  };

  it("lit {items} ou une liste nue, normalise rôle et statut en minuscules", async () => {
    for (const payload of [{ items: [member] }, [member], { members: [member] }]) {
      mockRequest.mockResolvedValueOnce(payload);
      const [m] = await listRestaurantMembers("REST-1");
      expect(m).toEqual({
        accountId: "REST-1",
        role: "owner",
        status: "active",
        displayName: "Awa",
        email: "awa@example.com",
        createdAt: "2026-12-01T10:00:00.123Z",
      });
    }
    expect(call()[0]).toBe("/restaurants/REST-1/members");
  });

  it("écarte un membre sans account_id", async () => {
    mockRequest.mockResolvedValueOnce({ items: [{ role: "kitchen" }, member] });
    expect(await listRestaurantMembers("REST-1")).toHaveLength(1);
    expect(normalizeRestaurantMember({ role: "kitchen" })).toBeNull();
  });

  it("PATCH /members/{account_id} avec { status } et une clé", async () => {
    mockRequest.mockResolvedValueOnce(undefined);
    await setRestaurantMemberStatus("REST-1", "USR-9/x", "suspended", "key-6");
    expect(call()).toEqual([
      "/restaurants/REST-1/members/USR-9%2Fx",
      { method: "PATCH", body: { status: "suspended" }, idempotencyKey: "key-6" },
    ]);
  });

  it("un 409 last_restaurant_owner remonte avec son code", async () => {
    mockRequest.mockRejectedValueOnce(apiError(409, "last_restaurant_owner"));
    await expect(setRestaurantMemberStatus("REST-1", "A", "suspended", "k")).rejects.toMatchObject({
      problem: { status: 409, code: "last_restaurant_owner" },
    });
  });

  it("invite : POST /invitations { email, role }, jeton lu dans la réponse", async () => {
    mockRequest.mockResolvedValueOnce({
      id: "RIN-123",
      email: "chef@example.com",
      role: "kitchen",
      expires_at: "2026-12-19T10:00:00Z",
      token: "abc123",
    });
    const invitation = await inviteRestaurantMember(
      "REST-1",
      { email: "  Chef@Example.com ", role: "kitchen" },
      "key-7"
    );
    expect(call()).toEqual([
      "/restaurants/REST-1/invitations",
      { method: "POST", body: { email: "Chef@Example.com", role: "kitchen" }, idempotencyKey: "key-7" },
    ]);
    expect(invitation).toEqual({
      id: "RIN-123",
      email: "chef@example.com",
      role: "kitchen",
      expiresAt: "2026-12-19T10:00:00.000Z",
      token: "abc123",
    });
  });

  it("invite : réponse vide, on retombe sur l'adresse et le rôle envoyés, sans jeton", async () => {
    mockRequest.mockResolvedValueOnce(null);
    const invitation = await inviteRestaurantMember("REST-1", { email: "a@b.cc", role: "manager" }, "k");
    expect(invitation).toMatchObject({ email: "a@b.cc", role: "manager", token: undefined });
  });

  it("invite : un 409 invitation_pending remonte", async () => {
    mockRequest.mockRejectedValueOnce(apiError(409, "invitation_pending"));
    await expect(
      inviteRestaurantMember("REST-1", { email: "a@b.cc", role: "owner" }, "k")
    ).rejects.toMatchObject({ problem: { code: "invitation_pending" } });
  });
});
