/**
 * Turn-by-turn navigation engine: one object per active route.
 *
 *   const nav = createNavigator(route);
 *   const u = nav.onFix({ lat, lng, accuracy }, Date.now());
 *   u.announcements.forEach(speak);
 *   if (u.rerouteRecommended) fetchNewRoute().then(nav.replaceRoute, () => nav.rerouteFailed(Date.now()));
 *
 * Pure TypeScript, no React or native imports. Feed it GPS fixes (optionally
 * smoothed with `createGpsFilter`); it snaps them to the route and derives
 * progress, steps, ETA, off-route status and voice announcements.
 *
 * Contract notes
 * - `now` is in milliseconds and drives ETA sampling and reroute rate limits.
 * - `offRoute` is a status (true for as long as the courier is off route).
 *   `rerouteRecommended` is an event: it is true on the fix where the policy
 *   allows a new attempt, and that attempt is recorded automatically, so the
 *   next recommendation only comes after the backoff. Report the outcome with
 *   `replaceRoute` (success) or `rerouteFailed`.
 * - Announcements are suppressed while off route (the instructions no longer apply).
 */
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import { buildRouteIndex, locateAlong, type RouteIndex } from "@/lib/nav/geometry";
import { snapToRoute, type SnapResult } from "@/lib/nav/snap";
import {
  createOffRouteState,
  isUsableForOffRoute,
  nextOffRouteState,
  type OffRouteState,
} from "@/lib/nav/offRoute";
import {
  createStepProgress,
  distanceToStepEnd,
  updateStepProgress,
  type StepProgressState,
} from "@/lib/nav/steps";
import {
  etaSeconds,
  pushProgressSample,
  remainingDistance,
  speedRatio,
  type ProgressSample,
} from "@/lib/nav/eta";
import {
  createRerouteState,
  recordRerouteAttempt,
  recordRerouteFailure,
  recordRerouteSuccess,
  setOffRouteConfirmed,
  shouldReroute,
  type RerouteState,
} from "@/lib/nav/reroutePolicy";
import type { NavRoute, NavStep } from "@/lib/nav/types";

/** 'alert' announcement threshold: distance to the step end, metres. */
export const ANNOUNCE_ALERT_M = 150;
/** 'pre' announcement threshold. */
export const ANNOUNCE_PRE_M = 30;
/** Arrival radius around the final point. */
export const ARRIVE_RADIUS_M = 30;
/** Arrival also requires this little route left, so loops that pass near the end early do not count. */
const ARRIVE_MAX_REMAINING_M = 100;
/** Minimum spacing of ETA progress samples. */
const SAMPLE_INTERVAL_MS = 2000;
const MAX_SAMPLES = 1000;

export type NavFix = LatLng & { accuracy?: number | null };

export type NavAnnouncement = {
  /** Unique per route and never emitted twice. */
  key: string;
  stepId: number;
  kind: "alert" | "pre" | "arrive";
  text: string;
};

export type NavUpdate = {
  /** Fix projected on the route (progress is monotonic). */
  snapped: SnapResult;
  alongMeters: number;
  crossTrackMeters: number;
  /** Index into `route.steps` (0 when the route has no steps). */
  stepIndex: number;
  currentStep: NavStep | null;
  nextStep: NavStep | null;
  /** Metres along the route to the end of the current step. */
  distanceToStepEnd: number;
  remainingMeters: number;
  /** Seconds to destination (0 once arrived). */
  etaSeconds: number;
  /** Measured actual/planned speed ratio used for the ETA, clamped to [0.6, 1.8]. */
  speedRatio: number;
  offRoute: boolean;
  rerouteRecommended: boolean;
  /** Latches true once within 30 m of the final point. */
  arrived: boolean;
  announcements: NavAnnouncement[];
};

export type Navigator = {
  onFix(fix: NavFix, now: number): NavUpdate;
  /** Installs a freshly fetched route: resets snapping, steps, off-route and emitted announcements; clears the reroute backoff. */
  replaceRoute(route: NavRoute): void;
  /** Reports that the reroute request failed; extends the backoff. */
  rerouteFailed(now: number): void;
  getRoute(): NavRoute;
};

const ARRIVAL_MANEUVER = /arriv|destination/i;
const ARRIVE_DEFAULT_TEXT = "Vous êtes arrivé à destination.";
const STARTS_WITH_DISTANCE =
  /^\s*(?:dans\s+(?:\d|un\b|une\b|quelques\b)|\d+(?:[.,]\d+)?\s*(?:m|km|mètres?|metres?|kilomètres?|kilometres?)\b)/i;

/** Prefixes 'Dans N mètres, ' (N rounded to 10 m, at least 10) unless the text already opens with a distance. */
export function withDistancePrefix(text: string, distanceMeters: number): string {
  if (STARTS_WITH_DISTANCE.test(text)) return text;
  const rounded = Math.max(10, Math.round(distanceMeters / 10) * 10);
  return `Dans ${rounded} mètres, ${text}`;
}

export function createNavigator(initialRoute: NavRoute): Navigator {
  let route: NavRoute;
  let index: RouteIndex;
  let snap: SnapResult | null;
  let offRoute: OffRouteState;
  let stepState: StepProgressState;
  let reroute: RerouteState = createRerouteState();
  let emitted: Set<string>;
  let arrived: boolean;
  let samples: ProgressSample[];
  let last: NavUpdate | null;

  const load = (next: NavRoute) => {
    route = next;
    index = buildRouteIndex(next.path);
    snap = null;
    offRoute = createOffRouteState();
    stepState = createStepProgress();
    emitted = new Set();
    arrived = false;
    samples = [];
    last = null;
  };
  load(initialRoute);

  const finalPoint = (): LatLng => index.path[index.path.length - 1];

  /** The final step is the arrival step when its maneuver says so ("arrive", "destination"...). */
  const isArrivalStep = (stepIdx: number) => {
    const step = route.steps[stepIdx];
    return !!step && stepIdx === route.steps.length - 1 && ARRIVAL_MANEUVER.test(step.maneuver);
  };

  const keyFor = (kind: NavAnnouncement["kind"], stepIdx: number) =>
    `${kind}:${stepIdx}:${route.steps[stepIdx]?.id ?? 0}`;

  /** Records the key and returns the announcement, or null if it was already emitted. */
  const emit = (
    kind: NavAnnouncement["kind"],
    stepIdx: number,
    text: string
  ): NavAnnouncement | null => {
    const key = keyFor(kind, stepIdx);
    if (emitted.has(key)) return null;
    emitted.add(key);
    return { key, stepId: route.steps[stepIdx]?.id ?? 0, kind, text };
  };

  const collectAnnouncements = (distToEnd: number): NavAnnouncement[] => {
    const out: NavAnnouncement[] = [];
    const push = (a: NavAnnouncement | null) => {
      if (a) out.push(a);
    };

    if (arrived) {
      const lastIdx = Math.max(route.steps.length - 1, 0);
      push(
        emit(
          "arrive",
          lastIdx,
          isArrivalStep(lastIdx) ? route.steps[lastIdx].voiceInstruction : ARRIVE_DEFAULT_TEXT
        )
      );
      return out;
    }
    if (offRoute.offRoute) return out;

    // Only the current step is ever announced, so passed steps stay silent.
    const stepIdx = stepState.stepIndex;
    const step = route.steps[stepIdx];
    if (!step || isArrivalStep(stepIdx)) return out;

    if (distToEnd <= ANNOUNCE_PRE_M) {
      // Reaching 'pre' directly (e.g. after a GPS gap) supersedes the 'alert'.
      emitted.add(keyFor("alert", stepIdx));
      push(emit("pre", stepIdx, step.voiceInstruction));
    } else if (distToEnd <= ANNOUNCE_ALERT_M) {
      push(emit("alert", stepIdx, withDistancePrefix(step.voiceInstruction, distToEnd)));
    }
    return out;
  };

  const buildUpdate = (
    snapped: SnapResult,
    ratio: number,
    rerouteRecommended: boolean,
    announcements: NavAnnouncement[]
  ): NavUpdate => {
    const stepIndex = stepState.stepIndex;
    const along = snapped.alongMeters;
    return {
      snapped,
      alongMeters: along,
      crossTrackMeters: snapped.crossTrackMeters,
      stepIndex,
      currentStep: route.steps[stepIndex] ?? null,
      nextStep: route.steps[stepIndex + 1] ?? null,
      distanceToStepEnd: distanceToStepEnd(route, index, stepIndex, along),
      remainingMeters: remainingDistance(index, along),
      etaSeconds: arrived ? 0 : etaSeconds(route, index, along, stepIndex, ratio),
      speedRatio: ratio,
      offRoute: offRoute.offRoute,
      rerouteRecommended,
      arrived,
      announcements,
    };
  };

  const idleUpdate = (): NavUpdate => {
    if (last) return { ...last, rerouteRecommended: false, announcements: [] };
    const start = locateAlong(index, 0);
    const snapped: SnapResult = {
      alongMeters: 0,
      crossTrackMeters: 0,
      point: start.point,
      segmentIndex: start.segmentIndex,
      bearingDeg: start.bearingDeg,
    };
    return buildUpdate(snapped, 1, false, []);
  };

  return {
    onFix(fix, now) {
      if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return idleUpdate();

      const snapped = snapToRoute(index, fix, snap);
      snap = snapped;

      offRoute = nextOffRouteState(offRoute, {
        crossTrackMeters: snapped.crossTrackMeters,
        accuracy: fix.accuracy,
      });
      reroute = setOffRouteConfirmed(reroute, offRoute.offRoute);

      stepState = updateStepProgress(route, index, stepState, snapped.alongMeters, snapped.point);

      const remaining = remainingDistance(index, snapped.alongMeters);
      if (
        !arrived &&
        isUsableForOffRoute(fix.accuracy) &&
        remaining <= ARRIVE_MAX_REMAINING_M &&
        distanceMeters(fix, finalPoint()) <= ARRIVE_RADIUS_M
      ) {
        arrived = true;
      }

      if (!offRoute.offRoute) {
        const tail = samples[samples.length - 1];
        if (!tail || now - tail.ts >= SAMPLE_INTERVAL_MS) {
          samples = pushProgressSample(samples, { alongMeters: snapped.alongMeters, ts: now });
          if (samples.length > MAX_SAMPLES) samples = samples.slice(-MAX_SAMPLES);
        }
      }
      const ratio = speedRatio(route, index, samples);

      const distToEnd = distanceToStepEnd(route, index, stepState.stepIndex, snapped.alongMeters);
      const announcements = collectAnnouncements(distToEnd);

      let rerouteRecommended = false;
      if (!arrived && offRoute.offRoute && shouldReroute(reroute, now)) {
        reroute = recordRerouteAttempt(reroute, now);
        rerouteRecommended = true;
      }

      last = buildUpdate(snapped, ratio, rerouteRecommended, announcements);
      return last;
    },

    replaceRoute(next) {
      load(next);
      reroute = recordRerouteSuccess(setOffRouteConfirmed(reroute, false));
    },

    rerouteFailed(now) {
      reroute = recordRerouteFailure(reroute, now);
    },

    getRoute() {
      return route;
    },
  };

}
