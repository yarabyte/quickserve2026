import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { LiveArrival } from "@/components/tracking/LiveArrival";
import type { EtaDetail } from "@/context/OrderTrackingContext";
import type { CourierPosition } from "@/lib/api/orders";
import { indexRoute } from "@/lib/map/liveTrack";

jest.mock("react-native-reanimated", () => require("../../test-utils/reanimated"));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Route en L : 1 km vers l'est, puis 1 km vers le nord.
const ORIGIN = { lat: 3.85, lng: 11.5 };
const M_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const east = (m: number) => ({ lat: ORIGIN.lat, lng: ORIGIN.lng + m / M_PER_DEG_LNG });
const corner = east(1000);
const north = (m: number) => ({ lat: corner.lat + m / 111_320, lng: corner.lng });
const ROUTE = { path: [ORIGIN, corner, north(1000)], distanceMeters: 2000 };

const T0 = new Date(2026, 11, 16, 14, 0, 0).getTime();

function texts(renderer: ReactTestRenderer): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (node == null) return;
    if (typeof node === "string") {
      out.push(node);
      return;
    }
    const n = node as { children?: unknown[] };
    n.children?.forEach(walk);
  };
  walk(renderer.toJSON());
  return out;
}

function chips(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAll((n) => typeof n.props.accessibilityLabel === "string" && n.props.className?.includes("rounded-full"))
    .map((n) => n.props.accessibilityLabel as string);
}

describe("LiveArrival", () => {
  let renderer: ReactTestRenderer;
  const detail = (over: Partial<EtaDetail> = {}): EtaDetail => ({
    route: ROUTE,
    base: { remainingSec: 600, remainingMeters: 2000, fetchedAtMs: T0 },
    ...over,
  });
  const fix = (point: { lat: number; lng: number }, secs: number): CourierPosition => ({
    ...point,
    ts: T0 + secs * 1000,
  });

  const render = (props: Partial<React.ComponentProps<typeof LiveArrival>> = {}) => {
    const element = (
      <LiveArrival
        live
        hidden={false}
        fallbackLabel="20–30 min"
        statusLabel="En livraison"
        detail={detail()}
        courier={fix(east(400), 0)}
        {...props}
      />
    );
    act(() => {
      if (!renderer) renderer = create(element);
      else renderer.update(element);
    });
  };

  // advanceTimersByTime fait aussi avancer Date.now() : pas de setSystemTime en plus.
  const tick = (ms: number) => {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    renderer = undefined as unknown as ReactTestRenderer;
  });
  afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
  });

  it("montre la fourchette du serveur tant que la commande n'est pas en route", () => {
    render({ live: false, detail: null, courier: null });
    expect(texts(renderer)).toContain("20–30 min");
    expect(chips(renderer)).toEqual([]);
  });

  it("affiche un tiret quand la commande est livrée, échouée ou le livreur arrivé", () => {
    render({ hidden: true });
    expect(texts(renderer)).toContain("—");
    expect(chips(renderer)).toEqual([]);
  });

  it("calcule l'arrivée d'après l'avancement sur le tracé", () => {
    // 400 m faits sur 2000 : il reste 1600 m, donc 80 % des 600 s annoncées.
    render();
    expect(texts(renderer)).toContain("8 min");
    expect(texts(renderer)).toContain("Vers 14:08");
    expect(chips(renderer)).toContain("À 1,6 km");
  });

  it("fait baisser l'arrivée quand le livreur avance", () => {
    render();
    tick(2000);
    render({ courier: fix(east(1000), 60) });
    expect(texts(renderer)).toContain("5 min");
    expect(chips(renderer)).toContain("À 1 km");
  });

  it("décompte avec l'horloge quand le serveur n'a pas donné de tracé", () => {
    render({ detail: detail({ route: null, base: { remainingSec: 600, remainingMeters: 0, fetchedAtMs: T0 } }) });
    expect(texts(renderer)).toContain("10 min");
    tick(150_000);
    expect(texts(renderer)).toContain("8 min");
    expect(chips(renderer).some((c) => c.startsWith("À "))).toBe(false);
  });

  it("ne remonte pas quand le livreur est coincé ou que le GPS dérive", () => {
    render({ courier: fix(east(1000), 0) });
    const before = texts(renderer).find((t) => /min$/.test(t));
    tick(5000);
    render({ courier: fix(east(900), 5) });
    expect(texts(renderer).find((t) => /min$/.test(t))).toBe(before);
  });

  it("ne remonte pas quand le livreur quitte le tracé (le calcul repasse sur l'horloge)", () => {
    render({ courier: fix(east(1000), 0) });
    expect(texts(renderer)).toContain("5 min");
    tick(2000);
    // 300 m au nord de la branche est : hors tracé, donc plus d'avancement mesurable.
    render({ courier: fix({ lat: ORIGIN.lat + 300 / 111_320, lng: east(700).lng }, 2) });
    expect(texts(renderer)).toContain("5 min");
    expect(chips(renderer).some((c) => c.startsWith("À "))).toBe(false);
  });

  it("affiche la vitesse du livreur, puis la retire sans nouvelle position", () => {
    render({ courier: fix(east(400), 0) });
    expect(chips(renderer).some((c) => c.endsWith("km/h"))).toBe(false);
    tick(2000);
    render({ courier: fix(east(420), 2) });
    expect(chips(renderer)).toContain("36 km/h");
    tick(16_000);
    expect(chips(renderer).some((c) => c.endsWith("km/h"))).toBe(false);
  });

  it("indique « À l'arrêt » plutôt que du bruit de GPS", () => {
    render({ courier: fix(east(400), 0) });
    tick(3000);
    render({ courier: fix(east(401), 3) });
    expect(chips(renderer)).toContain("À l’arrêt");
  });

  it("annonce « Arrivée imminente » à moins de 20 secondes", () => {
    render({ detail: detail({ route: null, base: { remainingSec: 30, remainingMeters: 0, fetchedAtMs: T0 } }) });
    tick(15_000);
    expect(texts(renderer)).toContain("Arrivée imminente");
  });

  it("se recale sur la relève suivante du serveur", () => {
    render({ courier: fix(east(400), 0) });
    expect(texts(renderer)).toContain("8 min");
    // Le serveur recalcule 20 s plus tard : 12 min restantes, nouvelle base.
    tick(20_000);
    render({
      courier: fix(east(400), 20),
      detail: detail({
        base: { remainingSec: 720, remainingMeters: 1600, fetchedAtMs: T0 + 20_000 },
      }),
    });
    expect(texts(renderer)).toContain("12 min");
  });

  it("garde l'indication lisible par un lecteur d'écran", () => {
    render();
    const region = renderer.root.findAll(
      (n) => n.props.accessibilityLiveRegion === "polite"
    )[0];
    expect(region.props.accessibilityLabel).toMatch(/^Arrivée estimée : 8 min, vers 14:08$/);
  });
});

describe("indexRoute", () => {
  it("est utilisé par le décompte : un tracé d'un seul point n'en est pas un", () => {
    expect(indexRoute({ path: [ORIGIN], distanceMeters: 0 })).toBeNull();
  });
});
