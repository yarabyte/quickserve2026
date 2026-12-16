import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import { useRouteIndex, useTrimmedRoute } from "@/lib/map/useRouteIndex";
import type { RouteIndex } from "@/lib/nav/geometry";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ORIGIN = { lat: 3.85, lng: 11.5 };
const M_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const east = (m: number): LatLng => ({ lat: ORIGIN.lat, lng: ORIGIN.lng + m / M_PER_DEG_LNG });
const corner = east(1000);
const north = (m: number): LatLng => ({ lat: corner.lat + m / 111_320, lng: corner.lng });
const makePath = () => [ORIGIN, corner, north(1000)];

type Out = { index: RouteIndex | null; trimmed: LatLng[] | null };

function Harness({
  path,
  position,
  out,
}: {
  path: LatLng[] | null;
  position: LatLng | null;
  out: Out;
}) {
  const index = useRouteIndex(path);
  out.index = index;
  out.trimmed = useTrimmedRoute(index, position);
  return null;
}

describe("useRouteIndex / useTrimmedRoute", () => {
  let renderer: ReactTestRenderer;
  const out: Out = { index: null, trimmed: null };

  const render = (path: LatLng[] | null, position: LatLng | null) => {
    const element = <Harness path={path} position={position} out={out} />;
    act(() => {
      if (!renderer) renderer = create(element);
      else renderer.update(element);
    });
  };

  beforeEach(() => {
    renderer = undefined as unknown as ReactTestRenderer;
    out.index = null;
    out.trimmed = null;
  });
  afterEach(() => act(() => renderer?.unmount()));

  it("ne reconstruit pas l'index quand le même tracé arrive dans un nouveau tableau", () => {
    render(makePath(), null);
    const first = out.index;
    expect(first).not.toBeNull();
    render(makePath(), null);
    expect(out.index).toBe(first);
  });

  it("reconstruit l'index quand le tracé change", () => {
    render(makePath(), null);
    const first = out.index;
    render([ORIGIN, east(500), north(300)], null);
    expect(out.index).not.toBe(first);
  });

  it("n'a pas d'index sans tracé ou avec un seul point", () => {
    render(null, null);
    expect(out.index).toBeNull();
    expect(out.trimmed).toBeNull();
    render([ORIGIN], null);
    expect(out.index).toBeNull();
  });

  it("garde le tracé entier tant que le véhicule n'a pas de position", () => {
    render(makePath(), null);
    expect(out.trimmed).toHaveLength(3);
  });

  it("efface la partie déjà parcourue", () => {
    render(makePath(), east(600));
    expect(out.trimmed!.length).toBe(3);
    expect(distanceMeters(out.trimmed![0], east(600))).toBeLessThan(3);
    expect(out.trimmed![1]).toEqual(corner);
  });

  it("ne redessine pas pour moins de 15 m d'avancée", () => {
    render(makePath(), east(600));
    const drawn = out.trimmed;
    render(makePath(), east(608));
    expect(out.trimmed).toBe(drawn);
    render(makePath(), east(640));
    expect(out.trimmed).not.toBe(drawn);
  });

  it("garde le tracé affiché quand le véhicule quitte la route", () => {
    render(makePath(), east(600));
    const drawn = out.trimmed;
    render(makePath(), { lat: ORIGIN.lat + 0.01, lng: east(700).lng });
    expect(out.trimmed).toBe(drawn);
  });
});
