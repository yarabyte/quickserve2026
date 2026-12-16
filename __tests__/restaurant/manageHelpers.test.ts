import { ApiError } from "@/lib/api/client";
import {
  EMPTY_CLOSURE_FORM,
  EMPTY_PROMOTION_FORM,
  FORBIDDEN_MESSAGE,
  SLA_CHOICES,
  UNAVAILABLE_MESSAGE,
  classifyManageError,
  closureState,
  combineDateTime,
  discountLabel,
  formatDateTimeFr,
  formatSla,
  isPlausibleEmail,
  parseDateInput,
  parsePercentInput,
  parseTimeInput,
  parseWholeInput,
  percentOf,
  promotionState,
  promotionToForm,
  showPercent,
  usageLabel,
  validateClosureForm,
  validatePromotionForm,
  validityLabel,
} from "@/components/restaurant/manageHelpers";
import type { RestaurantPromotion } from "@/lib/api/restaurantPartner";

const apiError = (status: number, code = "x", userMessage = "Message serveur.", traceId?: string) =>
  new ApiError({ status, code, userMessage, traceId, raw: {} });

describe("classifyManageError", () => {
  it("403 : message imposé, avec la précision propriétaire quand la route l'exige", () => {
    expect(classifyManageError(apiError(403))).toEqual({
      kind: "forbidden",
      message: FORBIDDEN_MESSAGE,
    });
    const owner = classifyManageError(apiError(403), { ownerOnly: true });
    expect(owner.kind).toBe("forbidden");
    expect(owner.message).toBe(
      "Réservé au compte restaurant de cet établissement. Seul le propriétaire y a accès."
    );
  });

  it("404 et 405 en lecture : route absente (ancien backend)", () => {
    expect(classifyManageError(apiError(404), { read: true })).toEqual({
      kind: "unavailable",
      message: UNAVAILABLE_MESSAGE,
    });
    expect(classifyManageError(apiError(405), { read: true }).kind).toBe("unavailable");
  });

  it("404 en écriture : l'élément n'existe plus ; 405 reste « indisponible »", () => {
    expect(classifyManageError(apiError(404)).kind).toBe("notfound");
    expect(classifyManageError(apiError(405)).kind).toBe("unavailable");
  });

  it("traduit les codes connus du backend en français", () => {
    expect(classifyManageError(apiError(409, "last_restaurant_owner")).message).toMatch(
      /dernier propriétaire actif/
    );
    expect(classifyManageError(apiError(409, "promotion_conflict"))).toMatchObject({
      code: "promotion_conflict",
      message: expect.stringMatching(/déjà utilisé/),
    });
    expect(classifyManageError(apiError(400, "acceptance_sla_invalid")).message).toMatch(/2 et 5 minutes/);
    expect(classifyManageError(apiError(400, "restaurant_closure_invalid")).message).toMatch(/la fin/);
    expect(classifyManageError(apiError(409, "invitation_pending")).message).toMatch(/invitation active/);
  });

  it("code inconnu : message du serveur ; 5xx : référence de trace ; réseau coupé en écriture : réessai sans doublon", () => {
    expect(classifyManageError(apiError(422, "autre", "Refusé.")).message).toBe("Refusé.");
    expect(
      classifyManageError(apiError(503, "indispo", "Service indisponible.", "abcdef0123456789")).message
    ).toBe("Service indisponible. (réf. abcdef012345) Réessayez : la demande ne sera pas enregistrée deux fois.");
    const network = classifyManageError(apiError(0, "network_error", "Connexion impossible."));
    expect(network.message).toBe(
      "Connexion impossible. Réessayez : la demande ne sera pas enregistrée deux fois."
    );
    // En lecture, rien n'a pu être écrit : pas de mention de doublon.
    expect(classifyManageError(apiError(0, "network_error", "Connexion impossible."), { read: true }).message).toBe(
      "Connexion impossible."
    );
  });

  it("erreur non API", () => {
    expect(classifyManageError(new Error("boom")).message).toBe("boom");
    expect(classifyManageError("?").message).toBe("Une erreur est survenue.");
  });
});

describe("saisie de dates", () => {
  it("lit JJ/MM/AAAA avec / - ou . et refuse les dates impossibles", () => {
    expect(parseDateInput("24/12/2026")).toEqual({ y: 2026, m: 12, d: 24 });
    expect(parseDateInput(" 4-1-2027 ")).toEqual({ y: 2027, m: 1, d: 4 });
    expect(parseDateInput("24.12.2026")).toEqual({ y: 2026, m: 12, d: 24 });
    expect(parseDateInput("31/02/2026")).toBeNull();
    expect(parseDateInput("29/02/2027")).toBeNull();
    expect(parseDateInput("29/02/2028")).not.toBeNull();
    expect(parseDateInput("2026-12-24")).toBeNull();
    expect(parseDateInput("24/13/2026")).toBeNull();
    expect(parseDateInput("")).toBeNull();
  });

  it("lit HH:MM, 8h30 et 8h ; refuse 24:00 et 12:60", () => {
    expect(parseTimeInput("08:30")).toEqual({ h: 8, min: 30 });
    expect(parseTimeInput("8h30")).toEqual({ h: 8, min: 30 });
    expect(parseTimeInput("8h")).toEqual({ h: 8, min: 0 });
    expect(parseTimeInput("23:59")).toEqual({ h: 23, min: 59 });
    expect(parseTimeInput("24:00")).toBeNull();
    expect(parseTimeInput("12:60")).toBeNull();
    expect(parseTimeInput("midi")).toBeNull();
  });

  it("combine date et heure dans le fuseau de l'appareil", () => {
    const d = combineDateTime("24/12/2026", "08:30");
    expect(d).not.toBeNull();
    expect([d!.getFullYear(), d!.getMonth(), d!.getDate(), d!.getHours(), d!.getMinutes()]).toEqual([
      2026, 11, 24, 8, 30,
    ]);
    expect(combineDateTime("24/12/2026", "")).toBeNull();
  });

  it("formatDateTimeFr : date en français et heure, vide si illisible", () => {
    const local = new Date(2026, 11, 24, 8, 5).toISOString();
    expect(formatDateTimeFr(local)).toBe("24 décembre 2026 à 08:05");
    expect(formatDateTimeFr("n'importe quoi")).toBe("");
    expect(formatDateTimeFr(undefined)).toBe("");
  });
});

describe("validateClosureForm", () => {
  const now = new Date(2026, 11, 16, 12, 0);
  const form = {
    ...EMPTY_CLOSURE_FORM,
    startDate: "24/12/2026",
    startTime: "08:00",
    endDate: "26/12/2026",
    endTime: "18:00",
  };

  it("accepte une période valide et renvoie de l'ISO UTC", () => {
    const r = validateClosureForm(form, now);
    expect(r).toEqual({
      ok: true,
      startsAt: new Date(2026, 11, 24, 8, 0).toISOString(),
      endsAt: new Date(2026, 11, 26, 18, 0).toISOString(),
    });
  });

  it("refuse les champs vides ou mal formés, côté par côté", () => {
    const r = validateClosureForm(EMPTY_CLOSURE_FORM, now);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.start).toMatch(/Début invalide/);
      expect(r.errors.end).toMatch(/Fin invalide/);
    }
    const half = validateClosureForm({ ...form, endTime: "25:00" }, now);
    expect(half.ok === false && half.errors.start).toBeFalsy();
    expect(half.ok === false && half.errors.end).toMatch(/Fin invalide/);
  });

  it("refuse une fin avant ou égale au début, et une fin déjà passée", () => {
    const same = validateClosureForm({ ...form, endDate: "24/12/2026", endTime: "08:00" }, now);
    expect(same.ok === false && same.errors.end).toBe("La fin doit être après le début.");
    const past = validateClosureForm(
      { ...form, startDate: "01/12/2026", endDate: "02/12/2026" },
      now
    );
    expect(past.ok === false && past.errors.end).toBe("La fin doit être dans le futur.");
  });

  it("accepte un début déjà passé tant que la fin est à venir (fermeture en cours)", () => {
    expect(validateClosureForm({ ...form, startDate: "01/12/2026" }, now).ok).toBe(true);
  });
});

describe("closureState", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const mk = (s: string, e: string) => ({ id: "1", startsAt: s, endsAt: e });
  it("distingue en cours, à venir et terminée", () => {
    expect(closureState(mk("2026-12-16T08:00:00Z", "2026-12-17T08:00:00Z"), now)).toBe("ongoing");
    expect(closureState(mk("2026-12-20T08:00:00Z", "2026-12-21T08:00:00Z"), now)).toBe("upcoming");
    expect(closureState(mk("2026-12-10T08:00:00Z", "2026-12-16T12:00:00Z"), now)).toBe("past");
  });
});

describe("validatePromotionForm", () => {
  const now = new Date(2026, 11, 16, 12, 0);
  const base = { ...EMPTY_PROMOTION_FORM, code: " bienvenue10 ", percent: "10" };

  it("crée : code en majuscules, 10 % = 1000 points de base, illimité, un usage par client", () => {
    const r = validatePromotionForm(base, { now });
    expect(r).toEqual({
      ok: true,
      promotion: {
        code: "BIENVENUE10",
        description: undefined,
        amount: 0,
        rateBps: 1000,
        cap: 0,
        maxUses: null,
        maxUsesPerUser: 1,
        validFrom: undefined,
        validTo: null,
        active: true,
      },
    });
  });

  it("lit les pourcentages à virgule et les montants avec espaces", () => {
    expect(parsePercentInput("12,5")).toBe(1250);
    expect(parsePercentInput("12.5 %")).toBe(1250);
    expect(parsePercentInput("100")).toBe(10_000);
    expect(parsePercentInput("12,555")).toBeNull();
    expect(parsePercentInput("abc")).toBeNull();
    expect(parseWholeInput("1 500")).toBe(1500);
    expect(parseWholeInput("1 500")).toBe(1500);
    expect(parseWholeInput("15,5")).toBeNull();
    expect(parseWholeInput("-3")).toBeNull();
  });

  it("refuse un code trop court ou avec caractères interdits, sauf en modification", () => {
    const short = validatePromotionForm({ ...base, code: "ab" }, { now });
    expect(short.ok === false && short.errors.code).toMatch(/3 à 24/);
    const accent = validatePromotionForm({ ...base, code: "ÉTÉ 24" }, { now });
    expect(accent.ok).toBe(false);
  });

  it("refuse les valeurs hors bornes, champ par champ", () => {
    const r = validatePromotionForm(
      {
        ...base,
        percent: "101",
        amount: "12,5",
        cap: "abc",
        maxUses: "0",
        maxUsesPerUser: "0",
        endDate: "31/02/2027",
      },
      { now }
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(
        ["amount", "cap", "endDate", "maxUses", "maxUsesPerUser", "percent"].sort()
      );
    }
  });

  it("exige au moins une remise", () => {
    const r = validatePromotionForm({ ...base, percent: "" }, { now });
    expect(r.ok === false && r.errors.percent).toMatch(/pourcentage ou un montant/);
    expect(validatePromotionForm({ ...base, percent: "0", amount: "0" }, { now }).ok).toBe(false);
    expect(validatePromotionForm({ ...base, percent: "", amount: "500" }, { now }).ok).toBe(true);
  });

  it("fin de validité : heure par défaut 23:59, refusée si passée", () => {
    const ok = validatePromotionForm({ ...base, endDate: "31/12/2026" }, { now });
    expect(ok.ok && ok.promotion.validTo).toBe(new Date(2026, 11, 31, 23, 59).toISOString());
    const past = validatePromotionForm({ ...base, endDate: "01/12/2026" }, { now });
    expect(past.ok === false && past.errors.endDate).toBe("La fin doit être dans le futur.");
  });

  const existing: RestaurantPromotion = {
    code: "noel",
    amount: 0,
    rateBps: 1000,
    cap: 0,
    maxUses: null,
    maxUsesPerUser: 1,
    validFrom: new Date(2026, 10, 1).toISOString(),
    validTo: new Date(2026, 10, 30, 23, 59).toISOString(),
    active: true,
  };

  it("modification : le code et le début de validité sont conservés tels quels", () => {
    const form = promotionToForm(existing);
    expect(form).toMatchObject({ code: "noel", percent: "10", endDate: "30/11/2026", endTime: "23:59" });
    const r = validatePromotionForm({ ...form, code: "autre" }, { existing, now });
    expect(r.ok && r.promotion.code).toBe("noel");
    expect(r.ok && r.promotion.validFrom).toBe(existing.validFrom);
  });

  it("modification : une fin déjà passée mais inchangée n'empêche pas d'enregistrer", () => {
    const form = promotionToForm(existing);
    expect(validatePromotionForm({ ...form, active: false }, { existing, now }).ok).toBe(true);
    const moved = validatePromotionForm({ ...form, endDate: "29/11/2026" }, { existing, now });
    expect(moved.ok === false && moved.errors.endDate).toBe("La fin doit être dans le futur.");
  });

  it("refuse une fin avant le début de validité existant", () => {
    const future = { ...existing, validFrom: new Date(2027, 0, 10).toISOString(), validTo: null };
    const r = validatePromotionForm(
      { ...promotionToForm(future), endDate: "05/01/2027", endTime: "10:00" },
      { existing: future, now }
    );
    expect(r.ok === false && r.errors.endDate).toBe("La fin doit être après le début de validité.");
  });
});

describe("libellés de promotion", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const promo: RestaurantPromotion = {
    code: "X",
    amount: 500,
    rateBps: 1250,
    cap: 2000,
    maxUses: 50,
    maxUsesPerUser: 2,
    validFrom: "2026-12-01T00:00:00.000Z",
    validTo: null,
    active: true,
  };

  it("état : désactivée, expirée, à venir, en cours", () => {
    expect(promotionState({ ...promo, active: false }, now)).toBe("inactive");
    expect(promotionState({ ...promo, validTo: "2026-12-10T00:00:00.000Z" }, now)).toBe("expired");
    expect(promotionState({ ...promo, validFrom: "2026-12-20T00:00:00.000Z" }, now)).toBe("upcoming");
    expect(promotionState(promo, now)).toBe("running");
    // Désactivée prime sur expirée.
    expect(promotionState({ ...promo, active: false, validTo: "2026-12-10T00:00:00.000Z" }, now)).toBe("inactive");
  });

  it("remise : pourcentage et montant s'additionnent, plafond affiché", () => {
    expect(discountLabel(promo)).toBe("12,5 % + 500 XAF (plafond 2 000 XAF)");
    expect(discountLabel({ ...promo, amount: 0, cap: 0 })).toBe("12,5 %");
    expect(discountLabel({ ...promo, rateBps: 0, cap: 0 })).toBe("500 XAF");
    expect(discountLabel({ ...promo, rateBps: 0, amount: 0, cap: 0 })).toBe("Aucune remise");
  });

  it("validité et utilisations", () => {
    expect(validityLabel(promo)).toBe("Sans date de fin");
    expect(usageLabel(promo)).toBe("Utilisations : 50 au total, 2 par client");
    expect(usageLabel({ ...promo, maxUses: null, maxUsesPerUser: 1 })).toBe(
      "Utilisations : illimité au total, 1 par client"
    );
  });
});

describe("réglages et équipe", () => {
  it("propose des délais de 2 à 5 minutes par pas de 30 s, comme les bornes du serveur", () => {
    expect(SLA_CHOICES).toEqual([120, 150, 180, 210, 240, 270, 300]);
    expect(formatSla(120)).toBe("2 min");
    expect(formatSla(150)).toBe("2 min 30");
    expect(formatSla(200)).toBe("3 min 20");
  });

  it("contrôle de forme d'une adresse e-mail", () => {
    expect(isPlausibleEmail(" chef@exemple.com ")).toBe(true);
    for (const bad of ["", "chef", "chef@", "@exemple.com", "chef@exemple", "chef @exemple.com"]) {
      expect(isPlausibleEmail(bad)).toBe(false);
    }
  });
});

describe("performance", () => {
  it("percentOf : null sans échantillon, jamais un faux 0 %", () => {
    expect(percentOf(5, 6)).toBe(83);
    expect(percentOf(0, 6)).toBe(0);
    expect(percentOf(0, 0)).toBeNull();
    expect(percentOf(null, 6)).toBeNull();
    expect(percentOf(6, null)).toBeNull();
    expect(percentOf(9, 6)).toBe(100);
    expect(showPercent(null)).toBe("—");
    expect(showPercent(83)).toBe("83 %");
  });
});
