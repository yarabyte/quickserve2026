import { distanceMeters } from "@/lib/map/geo";
import { createGpsFilter, measurementVariance, type GpsSample } from "@/lib/nav/kalman";
import { ORIGIN, gaussian, mulberry32, offsetMeters } from "@/lib/nav/testing";

/** Courier riding north at `speed` m/s; one fix per second with gaussian noise (sigma metres). */
function noisyRide(opts: { seconds: number; speed: number; sigma: number; accuracy: number; seed: number }) {
  const rand = mulberry32(opts.seed);
  const truth: { lat: number; lng: number }[] = [];
  const fixes: GpsSample[] = [];
  for (let t = 0; t <= opts.seconds; t++) {
    const p = offsetMeters(ORIGIN, 0, opts.speed * t);
    truth.push(p);
    const noisy = offsetMeters(p, gaussian(rand) * opts.sigma, gaussian(rand) * opts.sigma);
    fixes.push({ ...noisy, accuracy: opts.accuracy, ts: 1_000_000 + t * 1000 });
  }
  return { truth, fixes };
}

const rms = (errors: number[]) => Math.sqrt(errors.reduce((a, e) => a + e * e, 0) / errors.length);

describe("createGpsFilter smoothing", () => {
  it("returns the first fix unchanged", () => {
    const f = createGpsFilter();
    const out = f.update({ ...ORIGIN, accuracy: 8, ts: 1000 });
    expect(distanceMeters(out, ORIGIN)).toBeLessThan(1e-6);
    expect(f.speedMps()).toBe(0);
  });

  it("reports no speed before the first fix", () => {
    expect(createGpsFilter().speedMps()).toBeNull();
  });

  it("reduces jitter versus the raw fixes on a steady ride", () => {
    const { truth, fixes } = noisyRide({ seconds: 240, speed: 8, sigma: 6, accuracy: 8, seed: 11 });
    const f = createGpsFilter();
    const rawErr: number[] = [];
    const filteredErr: number[] = [];
    fixes.forEach((fix, i) => {
      const out = f.update(fix);
      if (i >= 30) {
        rawErr.push(distanceMeters(fix, truth[i]));
        filteredErr.push(distanceMeters(out, truth[i]));
      }
    });
    expect(rms(filteredErr)).toBeLessThan(rms(rawErr) * 0.8);
  });

  it("reduces the variance of the step-to-step displacement (a smoother track)", () => {
    const { fixes } = noisyRide({ seconds: 240, speed: 8, sigma: 6, accuracy: 8, seed: 5 });
    const f = createGpsFilter();
    const rawSteps: number[] = [];
    const smoothSteps: number[] = [];
    let prevRaw = fixes[0];
    let prevOut = f.update(fixes[0]);
    for (const fix of fixes.slice(1)) {
      const out = f.update(fix);
      rawSteps.push(distanceMeters(prevRaw, fix));
      smoothSteps.push(distanceMeters(prevOut, out));
      prevRaw = fix;
      prevOut = out;
    }
    const variance = (xs: number[]) => {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length;
    };
    expect(variance(smoothSteps)).toBeLessThan(variance(rawSteps) * 0.5);
  });

  it("does not lag behind a steady ride and learns the speed", () => {
    const { truth, fixes } = noisyRide({ seconds: 120, speed: 10, sigma: 3, accuracy: 5, seed: 3 });
    const f = createGpsFilter();
    let out = f.update(fixes[0]);
    for (const fix of fixes.slice(1)) out = f.update(fix);
    expect(distanceMeters(out, truth[truth.length - 1])).toBeLessThan(6);
    expect(f.speedMps()).toBeGreaterThan(8);
    expect(f.speedMps()).toBeLessThan(12);
  });

  it("trusts accurate fixes more than inaccurate ones", () => {
    const build = () => {
      const f = createGpsFilter();
      for (let t = 0; t < 20; t++) f.update({ ...ORIGIN, accuracy: 5, ts: t * 1000 });
      return f;
    };
    const jump = offsetMeters(ORIGIN, 0, 40);
    const accurate = build().update({ ...jump, accuracy: 3, ts: 20_000 });
    const sloppy = build().update({ ...jump, accuracy: 40, ts: 20_000 });
    expect(distanceMeters(accurate, ORIGIN)).toBeGreaterThan(distanceMeters(sloppy, ORIGIN) * 3);
  });
});

describe("measurementVariance", () => {
  it("is accuracy squared with a 3 m floor and a 10 m default", () => {
    expect(measurementVariance(20)).toBe(400);
    expect(measurementVariance(0.5)).toBe(9);
    expect(measurementVariance(3)).toBe(9);
    expect(measurementVariance(undefined)).toBe(100);
    expect(measurementVariance(null)).toBe(100);
    expect(measurementVariance(NaN)).toBe(100);
  });
});

describe("createGpsFilter timestamps", () => {
  it("drops fixes with timestamps going backwards and leaves the state untouched", () => {
    const { fixes } = noisyRide({ seconds: 30, speed: 6, sigma: 4, accuracy: 6, seed: 9 });
    const clean = createGpsFilter();
    const dirty = createGpsFilter();
    const stale: GpsSample = { ...offsetMeters(ORIGIN, 500, 500), accuracy: 3, ts: 1_000_000 + 5000 };

    fixes.forEach((fix, i) => {
      clean.update(fix);
      const out = dirty.update(fix);
      if (i === 20) {
        const dropped = dirty.update(stale);
        // The stale fix returns the current estimate and changes nothing.
        expect(dropped).toEqual(out);
      }
    });
    const lastDirty = dirty.update({ ...fixes[fixes.length - 1], ts: fixes[fixes.length - 1].ts + 1000 });
    const lastCleanNext = clean.update({ ...fixes[fixes.length - 1], ts: fixes[fixes.length - 1].ts + 1000 });
    expect(lastDirty).toEqual(lastCleanNext);
  });

  it("never lets an out-of-order fix pull the estimate", () => {
    const f = createGpsFilter();
    f.update({ ...ORIGIN, accuracy: 5, ts: 10_000 });
    const before = f.update({ ...ORIGIN, accuracy: 5, ts: 11_000 });
    const after = f.update({ ...offsetMeters(ORIGIN, 300, 0), accuracy: 3, ts: 10_500 });
    expect(after).toEqual(before);
  });

  it("accepts a repeated timestamp without blowing up", () => {
    const f = createGpsFilter();
    f.update({ ...ORIGIN, accuracy: 5, ts: 1000 });
    const out = f.update({ ...offsetMeters(ORIGIN, 2, 0), accuracy: 5, ts: 1000 });
    expect(Number.isFinite(out.lat) && Number.isFinite(out.lng)).toBe(true);
  });

  it("ignores non-finite fixes", () => {
    const f = createGpsFilter();
    const first = f.update({ ...ORIGIN, accuracy: 5, ts: 1000 });
    expect(f.update({ lat: NaN, lng: 11.5, accuracy: 5, ts: 2000 })).toEqual(first);
  });
});

describe("createGpsFilter gaps", () => {
  const ride = (f: ReturnType<typeof createGpsFilter>, seconds: number) => {
    for (let t = 0; t <= seconds; t++) f.update({ ...offsetMeters(ORIGIN, 0, 10 * t), accuracy: 3, ts: t * 1000 });
  };

  it("keeps its velocity across a short gap (<= 10 s)", () => {
    const f = createGpsFilter();
    ride(f, 30);
    expect(f.speedMps()).toBeGreaterThan(8);
    f.update({ ...offsetMeters(ORIGIN, 0, 10 * 38), accuracy: 3, ts: 38_000 });
    expect(f.speedMps()).toBeGreaterThan(6);
  });

  it("resets velocity after a gap longer than 10 s and restarts at the new fix", () => {
    const f = createGpsFilter();
    ride(f, 30);
    const resumed = offsetMeters(ORIGIN, 0, 10 * 30 + 400);
    const out = f.update({ ...resumed, accuracy: 5, ts: 45_000 });
    expect(f.speedMps()).toBe(0);
    expect(distanceMeters(out, resumed)).toBeLessThan(0.01);
    // A courier who stopped there stays there instead of being dragged by the old velocity.
    const next = f.update({ ...resumed, accuracy: 5, ts: 46_000 });
    expect(distanceMeters(next, resumed)).toBeLessThan(1);
  });

  it("reset() forgets the track", () => {
    const f = createGpsFilter();
    ride(f, 10);
    f.reset();
    expect(f.speedMps()).toBeNull();
    const out = f.update({ ...offsetMeters(ORIGIN, 900, 900), accuracy: 5, ts: 500 });
    expect(distanceMeters(out, offsetMeters(ORIGIN, 900, 900))).toBeLessThan(0.01);
  });
});
