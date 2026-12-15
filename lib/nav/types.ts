import type { LatLng } from "@/lib/map/geo";

/** One turn instruction, as sent by the backend (docs/BACKEND-NAVIGATION-CONTRACT.md). */
export type NavStep = {
  id: number;
  instruction: string;
  /** Text to speak. Falls back to `instruction`. */
  voiceInstruction: string;
  distanceMeters: number;
  durationSeconds: number;
  /** Backend maneuver code, e.g. "straight", "turn-left". Kept as a string on purpose. */
  maneuver: string;
  bearingBefore?: number;
  bearingAfter?: number;
  start: LatLng;
  end: LatLng;
};

export type NavRoute = {
  distanceMeters: number;
  durationSeconds: number;
  /** Polyline as lat/lng points (the backend sends GeoJSON [lng, lat]). */
  path: LatLng[];
  steps: NavStep[];
  provider?: string;
  generatedAt?: string;
};

export type NavigationTarget = "restaurant" | "client";
