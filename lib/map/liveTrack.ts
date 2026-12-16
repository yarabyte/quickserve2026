/**
 * Suivi en direct côté client : tracé restant, vitesse lissée, décompte.
 *
 * Tout est pur (aucun timer, aucune API React) pour pouvoir être testé sans
 * téléphone. Les hooks et l'écran de suivi ne font que l'appeler.
 */
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import {
  buildRouteIndex,
  locateAlong,
  segmentAtAlong,
  type RouteIndex,
} from "@/lib/nav/geometry";
import { snapToRoute, type SnapHint, type SnapResult } from "@/lib/nav/snap";

// ---------------------------------------------------------------- tracé

export type RouteShape = {
  path: LatLng[];
  /** Longueur annoncée par le serveur, en mètres (0 si absente). */
  distanceMeters: number;
};

const MAX_ROUTE_POINTS = 2000;

/**
 * Lit le tracé renvoyé par `GET /orders/{id}/eta` (`route.coordinates` en
 * `[lng, lat]`). Retourne `null` si le tracé est absent ou inexploitable :
 * l'appelant garde alors la ligne droite de secours.
 */
export function parseEtaRoute(raw: unknown): RouteShape | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as { coordinates?: unknown; distance_meters?: unknown };
  if (!Array.isArray(record.coordinates)) return null;

  const path: LatLng[] = [];
  for (const entry of record.coordinates.slice(0, MAX_ROUTE_POINTS)) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const lng = Number(entry[0]);
    const lat = Number(entry[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const last = path[path.length - 1];
    if (last && last.lat === lat && last.lng === lng) continue;
    path.push({ lat, lng });
  }
  if (path.length < 2) return null;

  const declared = Number(record.distance_meters);
  return {
    path,
    distanceMeters: Number.isFinite(declared) && declared > 0 ? declared : 0,
  };
}

export type RouteProgress = {
  /** Du point de la route le plus proche du livreur jusqu'à l'arrivée. */
  remainingPath: LatLng[];
  remainingMeters: number;
  /** Le livreur est sur la route (écart latéral raisonnable). */
  onRoute: boolean;
  snap: SnapResult;
};

/** Au-delà, le livreur a quitté le tracé : on ne le « colle » plus dessus. */
export const ON_ROUTE_MAX_M = 60;

export function routeProgress(
  index: RouteIndex,
  fix: LatLng,
  hint?: SnapHint | null
): RouteProgress {
  const snap = snapToRoute(index, fix, hint);
  const onRoute = snap.crossTrackMeters <= ON_ROUTE_MAX_M;
  const rest = index.path.slice(snap.segmentIndex + 1);
  return {
    remainingPath: [snap.point, ...rest],
    remainingMeters: Math.max(0, index.totalMeters - snap.alongMeters),
    onRoute,
    snap,
  };
}

/** Index de navigation pour un tracé, ou `null` s'il n'y a rien à indexer. */
export function indexRoute(route: RouteShape | null | undefined): RouteIndex | null {
  if (!route || route.path.length < 2) return null;
  return buildRouteIndex(route.path);
}

export type Glide = { position: LatLng; bearingDeg: number };

/**
 * Position entre deux avancements (en mètres le long du tracé) : le marqueur
 * suit la route, virage compris, au lieu de couper en ligne droite.
 */
export function glideAlongRoute(
  index: RouteIndex,
  fromAlong: number,
  toAlong: number,
  t: number
): Glide {
  const clamped = Math.min(Math.max(t, 0), 1);
  const along = fromAlong + (toAlong - fromAlong) * clamped;
  const located = locateAlong(index, along);
  return { position: located.point, bearingDeg: located.bearingDeg };
}

export type GlidePlan = {
  fromAlong: number;
  toAlong: number;
  /** Écart entre le marqueur et la route au départ ; résorbé pendant le glissement. */
  offset: { lat: number; lng: number };
  /** À repasser comme `hint` au prochain plan, pour que la progression reste monotone. */
  end: SnapResult;
};

/** Reculer d'autant au maximum quand le marqueur est en retard sur sa cible. */
const LAG_ALLOWANCE_M = 120;

/**
 * Prépare un glissement du marqueur le long de la route entre sa position
 * actuelle et la prochaine position GPS. Renvoie `null` quand la route ne
 * s'applique pas (livreur hors tracé, saut trop grand) : le marqueur retombe
 * alors sur le trait droit, comme avant.
 */
export function planRouteGlide(
  index: RouteIndex,
  from: LatLng,
  to: LatLng,
  hint?: SnapHint | null,
  maxTravelMeters = 800
): GlidePlan | null {
  let relaxed: SnapHint | null = null;
  if (hint) {
    const alongMeters = Math.max(0, hint.alongMeters - LAG_ALLOWANCE_M);
    relaxed = { alongMeters, segmentIndex: segmentAtAlong(index, alongMeters) };
  }
  const a = snapToRoute(index, from, relaxed);
  if (a.crossTrackMeters > ON_ROUTE_MAX_M) return null;
  const b = snapToRoute(index, to, a);
  if (b.crossTrackMeters > ON_ROUTE_MAX_M) return null;
  const travelled = b.alongMeters - a.alongMeters;
  if (travelled < 0 || travelled > maxTravelMeters) return null;
  return {
    fromAlong: a.alongMeters,
    toAlong: b.alongMeters,
    offset: { lat: from.lat - a.point.lat, lng: from.lng - a.point.lng },
    end: b,
  };
}

// -------------------------------------------------------------- vitesse

export type SpeedSample = {
  lat: number;
  lng: number;
  ts: number;
  /** Vitesse mesurée par le GPS (m/s), préférée à celle déduite des positions. */
  mps?: number | null;
};
export type SpeedState = {
  last: SpeedSample | null;
  /** Vitesse lissée en m/s ; `null` tant qu'aucune mesure fiable n'existe. */
  mps: number | null;
};

export const INITIAL_SPEED: SpeedState = { last: null, mps: null };

const MIN_DT_S = 0.4;
const STALE_DT_S = 30;
/** 200 km/h : au-delà, c'est un saut de GPS, pas un livreur. */
const MAX_MPS = 55;
const EMA_ALPHA = 0.4;
/** En dessous, le livreur est à l'arrêt (bruit de GPS). */
const STILL_MPS = 0.8;

/** `ts` en secondes ou en millisecondes, comme le serveur peut envoyer l'un ou l'autre. */
export function tsToMs(ts: number): number {
  return ts < 1e12 ? ts * 1000 : ts;
}

function reportedSpeed(mps: number | null | undefined): number | null {
  return typeof mps === "number" && Number.isFinite(mps) && mps >= 0 && mps <= MAX_MPS
    ? mps
    : null;
}

/**
 * Vitesse lissée par moyenne mobile exponentielle. Elle vient du GPS quand
 * l'appareil la donne, sinon de la distance entre deux positions successives.
 * Une mesure aberrante est ignorée ; un trou de plus de 30 s repart de zéro au
 * lieu de moyenner un trajet qu'on n'a pas vu.
 */
export function advanceSpeed(state: SpeedState, sample: SpeedSample): SpeedState {
  const ms = tsToMs(sample.ts);
  if (!Number.isFinite(ms) || !Number.isFinite(sample.lat) || !Number.isFinite(sample.lng)) {
    return state;
  }
  const next: SpeedSample = { lat: sample.lat, lng: sample.lng, ts: ms };
  const reported = reportedSpeed(sample.mps);
  const last = state.last;
  if (!last) return { last: next, mps: reported ?? state.mps };

  const dt = (ms - last.ts) / 1000;
  if (dt < MIN_DT_S) return state;
  if (dt > STALE_DT_S) return { last: next, mps: reported };

  const raw = reported ?? distanceMeters(last, next) / dt;
  if (!Number.isFinite(raw) || raw > MAX_MPS) return { last: next, mps: state.mps };

  const mps = state.mps == null ? raw : state.mps + EMA_ALPHA * (raw - state.mps);
  return { last: next, mps };
}

/** Vitesse affichée en km/h (entier), 0 à l'arrêt, `null` si inconnue. */
export function speedKmh(mps: number | null): number | null {
  if (mps == null || !Number.isFinite(mps)) return null;
  if (mps < STILL_MPS) return 0;
  return Math.round(mps * 3.6);
}

// --------------------------------------------------------------- décompte

export type EtaBase = {
  /** Secondes restantes annoncées par le serveur au moment de la relève. */
  remainingSec: number;
  /** Longueur restante du tracé à ce moment-là, en mètres (0 si inconnue). */
  remainingMeters: number;
  fetchedAtMs: number;
};

/**
 * Secondes restantes maintenant. Avec un tracé, le décompte suit
 * l'avancement réel : il baisse quand le livreur avance, et tient quand il est
 * coincé. Sans tracé, il baisse avec l'horloge. Il ne remonte jamais au-dessus
 * de la dernière relève du serveur.
 */
export function remainingSeconds(
  base: EtaBase,
  nowMs: number,
  currentRemainingMeters?: number | null
): number {
  const elapsed = Math.max(0, (nowMs - base.fetchedAtMs) / 1000);
  const byClock = Math.max(0, base.remainingSec - elapsed);
  if (
    currentRemainingMeters == null ||
    !Number.isFinite(currentRemainingMeters) ||
    base.remainingMeters <= 0 ||
    base.remainingSec <= 0
  ) {
    return byClock;
  }
  const ratio = Math.max(0, currentRemainingMeters / base.remainingMeters);
  return Math.min(base.remainingSec, base.remainingSec * ratio);
}

/** « 12 min », « Moins d'1 min » ou « Arrivée imminente ». */
export function formatCountdown(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds < 20) return "Arrivée imminente";
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) return "Moins d'1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return `${h} h ${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Heure d'arrivée locale, « 14:32 ». Elle part de la minute en cours et ajoute
 * les minutes affichées par `formatCountdown` : « 8 min » et « 14:08 » se
 * lisent toujours ensemble, sans écart d'une minute.
 */
export function arrivalClock(nowMs: number, remainingSec: number): string {
  const start = new Date(nowMs);
  start.setSeconds(0, 0);
  const minutes = Math.ceil(Math.max(0, remainingSec) / 60);
  const at = new Date(start.getTime() + minutes * 60_000);
  const hh = String(at.getHours()).padStart(2, "0");
  const mm = String(at.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
