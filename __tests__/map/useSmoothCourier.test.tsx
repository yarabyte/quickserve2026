import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import { indexRoute } from "@/lib/map/liveTrack";
import { useSmoothCourier, type CourierTarget, type SmoothCourier } from "@/lib/map/useSmoothCourier";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Route en L : 1 km vers l'est, puis 1 km vers le nord.
const ORIGIN = { lat: 3.85, lng: 11.5 };
const M_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const east = (m: number): LatLng => ({ lat: ORIGIN.lat, lng: ORIGIN.lng + m / M_PER_DEG_LNG });
const corner = east(1000);
const north = (m: number): LatLng => ({ lat: corner.lat + m / 111_320, lng: corner.lng });
const route = indexRoute({ path: [ORIGIN, corner, north(1000)], distanceMeters: 0 })!;

/** Distance du point à la route en L (le plus proche des deux branches). */
function distanceToL(p: LatLng): number {
  const dEast = Math.abs((p.lat - ORIGIN.lat) * 111_320);
  const onEastLeg = p.lng >= ORIGIN.lng && p.lng <= corner.lng;
  const dNorth = Math.abs((p.lng - corner.lng) * M_PER_DEG_LNG);
  const onNorthLeg = p.lat >= corner.lat && p.lat <= north(1000).lat;
  const candidates = [
    onEastLeg ? dEast : Infinity,
    onNorthLeg ? dNorth : Infinity,
    distanceMeters(p, corner),
  ];
  return Math.min(...candidates);
}

const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);

function Harness({
  target,
  roadIndex,
  out,
}: {
  target: CourierTarget | null;
  roadIndex: ReturnType<typeof indexRoute>;
  out: { current: SmoothCourier | null };
}) {
  out.current = useSmoothCourier(target, roadIndex);
  return null;
}

describe("useSmoothCourier le long d'une route", () => {
  let renderer: ReactTestRenderer;
  const out: { current: SmoothCourier | null } = { current: null };
  let clock = T0;

  const feed = (point: LatLng, roadIndex: ReturnType<typeof indexRoute>) => {
    const element = <Harness target={{ ...point, ts: clock }} roadIndex={roadIndex} out={out} />;
    act(() => {
      if (!renderer) renderer = create(element);
      else renderer.update(element);
    });
  };

  /** Avance l'horloge image par image et relève toutes les positions affichées. */
  const play = (ms: number): SmoothCourier[] => {
    const seen: SmoothCourier[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += 16) {
      clock += 16;
      act(() => {
        jest.setSystemTime(clock);
        jest.advanceTimersByTime(16);
      });
      if (out.current) seen.push(out.current);
    }
    return seen;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    clock = T0;
    out.current = null;
    renderer = undefined as unknown as ReactTestRenderer;
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
  });

  it("ne coupe pas le virage quand il a une route", () => {
    feed(east(850), route);
    play(50);
    clock += 2000;
    jest.setSystemTime(clock);
    feed(north(150), route);
    const frames = play(2500);

    // Chaque image reste sur la route, donc passe par le coin au lieu de couper.
    const worst = Math.max(...frames.map((f) => distanceToL(f.position)));
    expect(worst).toBeLessThan(6);
    // Et il arrive bien à la position visée.
    const last = frames[frames.length - 1].position;
    expect(distanceMeters(last, north(150))).toBeLessThan(3);
  });

  it("coupe en ligne droite sans route (comportement d'origine)", () => {
    feed(east(850), null);
    play(50);
    clock += 2000;
    jest.setSystemTime(clock);
    feed(north(150), null);
    const frames = play(2500);
    const worst = Math.max(...frames.map((f) => distanceToL(f.position)));
    expect(worst).toBeGreaterThan(30);
  });

  it("tourne le cap avec la route, sans saut de 90° d'une image à l'autre", () => {
    feed(east(850), route);
    play(50);
    clock += 2000;
    jest.setSystemTime(clock);
    feed(north(150), route);
    const frames = play(2500);
    const headings = frames.map((f) => f.heading);
    let maxStep = 0;
    for (let i = 1; i < headings.length; i++) {
      const d = Math.abs(((headings[i] - headings[i - 1] + 540) % 360) - 180);
      maxStep = Math.max(maxStep, d);
    }
    expect(maxStep).toBeLessThan(25);
    // Au bout du compte, le cap est celui de la branche nord.
    const final = headings[headings.length - 1];
    expect(final < 15 || final > 345).toBe(true);
  });

  it("retombe sur le trait droit si le livreur a quitté la route", () => {
    feed(east(300), route);
    play(50);
    clock += 2000;
    jest.setSystemTime(clock);
    // 400 m au nord de la branche est : très loin du tracé.
    const off = { lat: ORIGIN.lat + 400 / 111_320, lng: east(500).lng };
    feed(off, route);
    const frames = play(2500);
    const last = frames[frames.length - 1].position;
    expect(distanceMeters(last, off)).toBeLessThan(3);
  });
});
