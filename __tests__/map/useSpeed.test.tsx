import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { SPEED_FRESH_MS, useSpeedKmh, type SpeedFix } from "@/lib/map/useSpeed";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const T0 = Date.UTC(2026, 11, 16, 9, 0, 0);
const M_PER_DEG_LNG = 111_320 * Math.cos((3.85 * Math.PI) / 180);
const at = (metersEast: number, secs: number, mps?: number | null): SpeedFix => ({
  lat: 3.85,
  lng: 11.5 + metersEast / M_PER_DEG_LNG,
  ts: T0 + secs * 1000,
  mps,
});

function Harness({ fix, enabled, out }: { fix: SpeedFix | null; enabled?: boolean; out: { v: number | null } }) {
  out.v = useSpeedKmh(fix, enabled);
  return null;
}

describe("useSpeedKmh", () => {
  let renderer: ReactTestRenderer;
  const out = { v: null as number | null };
  const render = (fix: SpeedFix | null, enabled = true) => {
    const element = <Harness fix={fix} enabled={enabled} out={out} />;
    act(() => {
      if (!renderer) renderer = create(element);
      else renderer.update(element);
    });
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(T0);
    renderer = undefined as unknown as ReactTestRenderer;
    out.v = null;
  });
  afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
  });

  it("déduit la vitesse de deux positions", () => {
    render(at(0, 0));
    expect(out.v).toBeNull();
    render(at(20, 2));
    expect(out.v).toBe(36);
  });

  it("utilise la vitesse du GPS quand elle existe, dès la première position", () => {
    render(at(0, 0, 8.33));
    expect(out.v).toBe(30);
  });

  it("annonce 0 à l'arrêt", () => {
    render(at(0, 0, 0));
    expect(out.v).toBe(0);
  });

  it("retire la vitesse quand les positions n'arrivent plus", () => {
    render(at(0, 0, 8.33));
    expect(out.v).toBe(30);
    act(() => {
      jest.advanceTimersByTime(SPEED_FRESH_MS - 1);
    });
    expect(out.v).toBe(30);
    act(() => {
      jest.advanceTimersByTime(2);
    });
    expect(out.v).toBeNull();
  });

  it("relance le délai à chaque nouvelle position", () => {
    render(at(0, 0, 8.33));
    act(() => {
      jest.advanceTimersByTime(SPEED_FRESH_MS - 1000);
    });
    render(at(10, 2, 8.33));
    act(() => {
      jest.advanceTimersByTime(SPEED_FRESH_MS - 1000);
    });
    expect(out.v).toBe(30);
  });

  it("ne mesure rien quand il est désactivé ou sans position", () => {
    render(at(0, 0, 8.33), false);
    expect(out.v).toBeNull();
    render(null);
    expect(out.v).toBeNull();
  });
});
