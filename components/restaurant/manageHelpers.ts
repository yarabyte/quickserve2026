/**
 * Logique pure de l'onglet « Gestion » : erreurs, dates saisies à la main,
 * validation des formulaires et libellés. Aucun composant ici, tout se teste
 * sans rendu.
 */
import { ApiError } from "@/lib/api/client";
import { isOutcomeUnknown } from "@/lib/api/intent";
import {
  ACCEPTANCE_SLA_MAX_SEC,
  ACCEPTANCE_SLA_MIN_SEC,
  parseInstant,
  type RestaurantClosure,
  type RestaurantPromotion,
} from "@/lib/api/restaurantPartner";
import { formatAmount, formatDateFr } from "@/lib/format";

// ---------------------------------------------------------------------------
// Erreurs
// ---------------------------------------------------------------------------

export type ManageErrorKind = "forbidden" | "unavailable" | "notfound" | "error";

export const FORBIDDEN_MESSAGE = "Réservé au compte restaurant de cet établissement.";
export const OWNER_ONLY_SUFFIX = " Seul le propriétaire y a accès.";
export const UNAVAILABLE_MESSAGE = "Cette section n’est pas encore disponible sur le serveur.";

/** Textes en français pour les codes `code` renvoyés par le backend (RFC 9457). */
const KNOWN_CODES: Record<string, string> = {
  acceptance_sla_invalid: "Le délai doit être compris entre 2 et 5 minutes.",
  restaurant_closure_invalid: "Période invalide : la fin doit être après le début.",
  promotion_conflict: "Ce code est déjà utilisé par un autre établissement. Choisissez-en un autre.",
  promotion_invalid: "Promotion invalide. Vérifiez les montants et les dates.",
  last_restaurant_owner:
    "C’est le dernier propriétaire actif. Invitez d’abord un autre propriétaire avant de suspendre ce compte.",
  invitation_pending: "Une invitation active existe déjà pour cette adresse.",
  membership_role_invalid: "Rôle invalide. Choisissez propriétaire, gérant ou cuisine.",
  membership_status_invalid: "Statut invalide. Choisissez actif ou suspendu.",
  growth_period_invalid: "Période invalide. Choisissez 7, 28 ou 90 jours.",
  request_in_progress: "Une demande identique est déjà en cours. Patientez un instant, puis réessayez.",
  idempotency_key_reused: "La demande a changé depuis le dernier essai. Réessayez.",
};

export type ManageError = { kind: ManageErrorKind; message: string; code?: string };

/**
 * Ramène une erreur d'API à un message affichable.
 * `read` : lecture (GET). Un 404 y signifie « route absente » (ancien backend),
 * alors qu'en écriture il signifie « l'élément n'existe plus ».
 * `ownerOnly` : la route exige le rôle propriétaire (promotions, performance,
 * équipe, réglages en écriture).
 */
export function classifyManageError(
  err: unknown,
  opts: { read?: boolean; ownerOnly?: boolean } = {}
): ManageError {
  if (err instanceof ApiError) {
    const { status, code, userMessage, traceId } = err.problem;
    if (status === 403) {
      return {
        kind: "forbidden",
        message: FORBIDDEN_MESSAGE + (opts.ownerOnly ? OWNER_ONLY_SUFFIX : ""),
      };
    }
    if (status === 405 || (status === 404 && opts.read)) {
      return { kind: "unavailable", message: UNAVAILABLE_MESSAGE };
    }
    if (status === 404) {
      return { kind: "notfound", message: "Cet élément n’existe plus." };
    }
    const known = KNOWN_CODES[code];
    if (known) return { kind: "error", message: known, code };
    let message =
      status >= 500 && traceId ? `${userMessage} (réf. ${traceId.slice(0, 12)})` : userMessage;
    if (!opts.read && isOutcomeUnknown(err)) {
      message += " Réessayez : la demande ne sera pas enregistrée deux fois.";
    }
    return { kind: "error", message, code };
  }
  if (err instanceof Error && err.message) return { kind: "error", message: err.message };
  return { kind: "error", message: "Une erreur est survenue." };
}

// ---------------------------------------------------------------------------
// Dates saisies à la main (aucun sélecteur de date dans les dépendances)
// ---------------------------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, "0");

/** « 24/12/2026 », « 24-12-2026 » ou « 24.12.2026 », sinon null. */
export function parseDateInput(text: string): { y: number; m: number; d: number } | null {
  const match = text.match(/^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})\s*$/);
  if (!match) return null;
  const d = Number(match[1]);
  const m = Number(match[2]);
  const y = Number(match[3]);
  const check = new Date(y, m - 1, d);
  // Refuse le 31/02 : `Date` le reporterait au 3 mars.
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) {
    return null;
  }
  return { y, m, d };
}

/** « 08:30 », « 8:30 », « 8h30 » ou « 8h », sinon null. */
export function parseTimeInput(text: string): { h: number; min: number } | null {
  const match = text.match(/^\s*(\d{1,2})\s*[:hH]\s*(\d{2})?\s*$/);
  if (!match) return null;
  const h = Number(match[1]);
  const min = match[2] === undefined ? 0 : Number(match[2]);
  if (h > 23 || min > 59) return null;
  return { h, min };
}

/** Date et heure saisies, lues dans le fuseau de l'appareil. */
export function combineDateTime(dateText: string, timeText: string): Date | null {
  const date = parseDateInput(dateText);
  const time = parseTimeInput(timeText);
  if (!date || !time) return null;
  return new Date(date.y, date.m - 1, date.d, time.h, time.min, 0, 0);
}

export const formatDateInput = (d: Date) =>
  `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
export const formatTimeInput = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/** « 24 décembre 2026 à 08:30 », heure de l'appareil. */
export function formatDateTimeFr(iso?: string | null): string {
  const ms = parseInstant(iso);
  if (ms === undefined) return "";
  const d = new Date(ms);
  return `${formatDateFr(d.toISOString())} à ${formatTimeInput(d)}`;
}

// ---------------------------------------------------------------------------
// Fermetures
// ---------------------------------------------------------------------------

export type ClosureForm = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  reason: string;
};

export const EMPTY_CLOSURE_FORM: ClosureForm = {
  startDate: "",
  startTime: "",
  endDate: "",
  endTime: "",
  reason: "",
};

export const CLOSURE_REASON_MAX = 200;

export type ClosureValidation =
  | { ok: true; startsAt: string; endsAt: string }
  | { ok: false; errors: { start?: string; end?: string } };

export function validateClosureForm(form: ClosureForm, now: Date): ClosureValidation {
  const errors: { start?: string; end?: string } = {};
  const start = combineDateTime(form.startDate, form.startTime);
  const end = combineDateTime(form.endDate, form.endTime);
  if (!start) errors.start = "Début invalide. Exemple : 24/12/2026 et 08:00.";
  if (!end) errors.end = "Fin invalide. Exemple : 26/12/2026 et 18:00.";
  if (start && end) {
    if (end.getTime() <= start.getTime()) errors.end = "La fin doit être après le début.";
    else if (end.getTime() <= now.getTime()) errors.end = "La fin doit être dans le futur.";
  }
  if (!start || !end || errors.start || errors.end) return { ok: false, errors };
  return { ok: true, startsAt: start.toISOString(), endsAt: end.toISOString() };
}

export type ClosureState = "ongoing" | "upcoming" | "past";

export function closureState(c: RestaurantClosure, now: Date): ClosureState {
  const t = now.getTime();
  if (Date.parse(c.endsAt) <= t) return "past";
  if (Date.parse(c.startsAt) > t) return "upcoming";
  return "ongoing";
}

export const CLOSURE_STATE_LABEL: Record<ClosureState, string> = {
  ongoing: "En cours",
  upcoming: "À venir",
  past: "Terminée",
};

export const formatClosurePeriod = (c: RestaurantClosure) =>
  `Du ${formatDateTimeFr(c.startsAt)} au ${formatDateTimeFr(c.endsAt)}`;

// ---------------------------------------------------------------------------
// Promotions
// ---------------------------------------------------------------------------

export type PromotionForm = {
  code: string;
  description: string;
  /** Pourcentage saisi (« 10 », « 12,5 »). */
  percent: string;
  /** Remise fixe en XAF. */
  amount: string;
  /** Plafond en XAF, vide = aucun. */
  cap: string;
  /** Utilisations au total, vide = illimité. */
  maxUses: string;
  maxUsesPerUser: string;
  endDate: string;
  endTime: string;
  active: boolean;
};

export const EMPTY_PROMOTION_FORM: PromotionForm = {
  code: "",
  description: "",
  percent: "",
  amount: "",
  cap: "",
  maxUses: "",
  maxUsesPerUser: "1",
  endDate: "",
  endTime: "",
  active: true,
};

/** Côté client seulement : le serveur n'impose qu'un code non vide, sensible à la casse. */
export const PROMOTION_CODE_PATTERN = /^[A-Z0-9_-]{3,24}$/;
export const PROMOTION_DESCRIPTION_MAX = 200;

const formatPercentValue = (bps: number) => String(bps / 100).replace(".", ",");

export function promotionToForm(p: RestaurantPromotion): PromotionForm {
  const end = p.validTo ? new Date(p.validTo) : null;
  return {
    code: p.code,
    description: p.description ?? "",
    percent: p.rateBps > 0 ? formatPercentValue(p.rateBps) : "",
    amount: p.amount > 0 ? String(p.amount) : "",
    cap: p.cap > 0 ? String(p.cap) : "",
    maxUses: p.maxUses != null ? String(p.maxUses) : "",
    maxUsesPerUser: String(p.maxUsesPerUser),
    endDate: end ? formatDateInput(end) : "",
    endTime: end ? formatTimeInput(end) : "",
    active: p.active,
  };
}

/** Entier positif ou nul saisi avec ou sans espaces (« 1 500 »), sinon null. */
export function parseWholeInput(text: string): number | null {
  const cleaned = text.replace(/[\s  ]/g, "");
  if (!/^\d{1,12}$/.test(cleaned)) return null;
  return Number(cleaned);
}

/** Pourcentage à 2 décimales au plus, en points de base (« 12,5 » → 1250), sinon null. */
export function parsePercentInput(text: string): number | null {
  const cleaned = text.replace(/[\s  %]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

export type PromotionErrors = Partial<Record<keyof PromotionForm, string>>;

export type PromotionValidation =
  | { ok: true; promotion: RestaurantPromotion }
  | { ok: false; errors: PromotionErrors };

const sameMinute = (a: number, b: number) => Math.floor(a / 60000) === Math.floor(b / 60000);

export function validatePromotionForm(
  form: PromotionForm,
  ctx: { existing?: RestaurantPromotion; now: Date }
): PromotionValidation {
  const errors: PromotionErrors = {};
  const { existing, now } = ctx;

  const code = existing ? existing.code : form.code.trim().toUpperCase();
  if (!existing && !PROMOTION_CODE_PATTERN.test(code)) {
    errors.code = "Code de 3 à 24 caractères : lettres, chiffres, tiret ou tiret bas.";
  }

  let rateBps = 0;
  if (form.percent.trim()) {
    const parsed = parsePercentInput(form.percent);
    if (parsed === null || parsed > 10_000) {
      errors.percent = "Pourcentage entre 0 et 100, deux décimales au plus.";
    } else rateBps = parsed;
  }

  let amount = 0;
  if (form.amount.trim()) {
    const parsed = parseWholeInput(form.amount);
    if (parsed === null) errors.amount = "Montant entier en XAF.";
    else amount = parsed;
  }
  if (!errors.percent && !errors.amount && rateBps === 0 && amount === 0) {
    errors.percent = "Indiquez un pourcentage ou un montant de remise.";
  }

  let cap = 0;
  if (form.cap.trim()) {
    const parsed = parseWholeInput(form.cap);
    if (parsed === null) errors.cap = "Plafond entier en XAF, ou laissez vide.";
    else cap = parsed;
  }

  let maxUses: number | null = null;
  if (form.maxUses.trim()) {
    const parsed = parseWholeInput(form.maxUses);
    if (parsed === null || parsed < 1) {
      errors.maxUses = "Nombre entier d’au moins 1, ou laissez vide.";
    } else maxUses = parsed;
  }

  let maxUsesPerUser = 1;
  const perUser = form.maxUsesPerUser.trim() ? parseWholeInput(form.maxUsesPerUser) : null;
  if (perUser === null || perUser < 1) errors.maxUsesPerUser = "Nombre entier d’au moins 1.";
  else maxUsesPerUser = perUser;

  let validTo: string | null = null;
  if (form.endDate.trim() || form.endTime.trim()) {
    const end = combineDateTime(form.endDate, form.endTime.trim() || "23:59");
    if (!end) {
      errors.endDate = "Fin invalide. Exemple : 31/12/2026 et 23:59.";
    } else {
      // Une nouvelle promotion démarre à l'enregistrement : seul « dans le futur » compte.
      const from = parseInstant(existing?.validFrom);
      const unchanged =
        existing?.validTo != null && sameMinute(Date.parse(existing.validTo), end.getTime());
      if (from !== undefined && end.getTime() <= from) {
        errors.endDate = "La fin doit être après le début de validité.";
      } else if (!unchanged && end.getTime() <= now.getTime()) {
        errors.endDate = "La fin doit être dans le futur.";
      } else validTo = end.toISOString();
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    promotion: {
      code,
      description: form.description.trim() || undefined,
      amount,
      rateBps,
      cap,
      maxUses,
      maxUsesPerUser,
      validFrom: existing?.validFrom,
      validTo,
      active: form.active,
    },
  };
}

export type PromotionState = "inactive" | "expired" | "upcoming" | "running";

export function promotionState(p: RestaurantPromotion, now: Date): PromotionState {
  const t = now.getTime();
  if (!p.active) return "inactive";
  if (p.validTo && Date.parse(p.validTo) <= t) return "expired";
  if (p.validFrom && Date.parse(p.validFrom) > t) return "upcoming";
  return "running";
}

export const PROMOTION_STATE_LABEL: Record<PromotionState, string> = {
  inactive: "Désactivée",
  expired: "Expirée",
  upcoming: "À venir",
  running: "En cours",
};

/** « 10 % + 500 XAF (plafond 2 000 XAF) » : les deux remises se cumulent côté serveur. */
export function discountLabel(p: RestaurantPromotion): string {
  const parts: string[] = [];
  if (p.rateBps > 0) parts.push(`${formatPercentValue(p.rateBps)} %`);
  if (p.amount > 0) parts.push(`${formatAmount(p.amount)} XAF`);
  const base = parts.length > 0 ? parts.join(" + ") : "Aucune remise";
  return p.cap > 0 ? `${base} (plafond ${formatAmount(p.cap)} XAF)` : base;
}

export function validityLabel(p: RestaurantPromotion): string {
  return p.validTo ? `Jusqu’au ${formatDateTimeFr(p.validTo)}` : "Sans date de fin";
}

export function usageLabel(p: RestaurantPromotion): string {
  const total = p.maxUses != null ? `${p.maxUses} au total` : "illimité au total";
  return `Utilisations : ${total}, ${p.maxUsesPerUser} par client`;
}

// ---------------------------------------------------------------------------
// Réglages d'exploitation
// ---------------------------------------------------------------------------

/** Pas de 30 s entre les bornes du serveur (120 à 300 s). */
export const SLA_CHOICES: number[] = (() => {
  const out: number[] = [];
  for (let s = ACCEPTANCE_SLA_MIN_SEC; s <= ACCEPTANCE_SLA_MAX_SEC; s += 30) out.push(s);
  return out;
})();

/** 180 → « 3 min », 150 → « 2 min 30 », 200 → « 3 min 20 ». */
export function formatSla(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const min = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? `${min} min` : `${min} min ${rest}`;
}

// ---------------------------------------------------------------------------
// Équipe
// ---------------------------------------------------------------------------

export function memberRoleLabel(role: string): string {
  switch (role) {
    case "owner":
      return "Propriétaire";
    case "manager":
      return "Gérant";
    case "kitchen":
      return "Cuisine";
    default:
      return role || "Rôle inconnu";
  }
}

export function memberStatusLabel(status: string): string {
  switch (status) {
    case "active":
      return "Actif";
    case "suspended":
      return "Suspendu";
    default:
      return status || "Statut inconnu";
  }
}

/** Contrôle de forme seulement : le serveur ne valide pas l'adresse. */
export function isPlausibleEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());
}

// ---------------------------------------------------------------------------
// Performance
// ---------------------------------------------------------------------------

/** a / b en pourcentage entier, ou null sans échantillon (jamais un faux 0 %). */
export function percentOf(a: number | null, b: number | null): number | null {
  if (a === null || b === null || b <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((a / b) * 100)));
}

export const DASH = "—";

export function showCount(n: number | null): string {
  return n === null ? DASH : formatAmount(n);
}

export function showPercent(n: number | null): string {
  return n === null ? DASH : `${n} %`;
}

export const PRIORITY_LABEL: Record<string, string> = {
  high: "Priorité haute",
  medium: "Priorité moyenne",
  low: "Priorité faible",
};
