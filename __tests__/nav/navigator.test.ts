import { distanceMeters } from "@/lib/map/geo";
import {
  createNavigator,
  withDistancePrefix,
  type NavAnnouncement,
  type NavFix,
  type NavUpdate,
  type Navigator,
} from "@/lib/nav/navigator";
import {
  ORIGIN,
  TOTAL_M,
  makeRoute,
  makeSteps,
  mulberry32,
  offsetMeters,
  onRoute,
  pathFromCorners,
} from "@/lib/nav/testing";

const T0 = 1_700_000_000_000;

/** Feeds fixes at `from`, `from + stepM`, ... `to` metres along the route, one per `secondsPerTick`. */
function drive(
  nav: Navigator,
  from: number,
  to: number,
  opts: {
    stepM?: number;
    secondsPerTick?: number;
    startMs?: number;
    accuracy?: number;
    dx?: number;
    dy?: number;
    jitter?: () => [number, number];
  } = {}
): NavUpdate[] {
  const { stepM = 10, secondsPerTick = 1, startMs = T0, accuracy = 5, dx = 0, dy = 0, jitter } = opts;
  const out: NavUpdate[] = [];
  let tick = 0;
  for (let s = from; s <= to + 1e-9; s += stepM, tick++) {
    const [jx, jy] = jitter ? jitter() : [0, 0];
    const fix: NavFix = { ...onRoute(s, dx + jx, dy + jy), accuracy };
    out.push(nav.onFix(fix, startMs + tick * secondsPerTick * 1000));
  }
  return out;
}

const allAnnouncements = (updates: NavUpdate[]): NavAnnouncement[] => updates.flatMap((u) => u.announcements);

describe("withDistancePrefix", () => {
  it("rounds to 10 m and never says 0 metres", () => {
    expect(withDistancePrefix("Tournez à gauche", 143)).toBe("Dans 140 mètres, Tournez à gauche");
    expect(withDistancePrefix("Tournez à gauche", 146)).toBe("Dans 150 mètres, Tournez à gauche");
    expect(withDistancePrefix("Tournez à gauche", 3)).toBe("Dans 10 mètres, Tournez à gauche");
  });

  it("leaves instructions that already start with a distance alone", () => {
    expect(withDistancePrefix("Dans 200 mètres, tournez à droite", 140)).toBe("Dans 200 mètres, tournez à droite");
    expect(withDistancePrefix("200 m puis tournez à droite", 140)).toBe("200 m puis tournez à droite");
    expect(withDistancePrefix("Dans un kilomètre, sortez", 140)).toBe("Dans un kilomètre, sortez");
  });
});

describe("createNavigator: first fix", () => {
  it("starts at the beginning of the route with full distance and duration", () => {
    const nav = createNavigator(makeRoute());
    const u = nav.onFix({ ...onRoute(0), accuracy: 5 }, T0);
    expect(u.alongMeters).toBeCloseTo(0, 0);
    expect(u.crossTrackMeters).toBeLessThan(0.5);
    expect(u.stepIndex).toBe(0);
    expect(u.currentStep?.id).toBe(11);
    expect(u.nextStep?.id).toBe(12);
    expect(u.distanceToStepEnd).toBeCloseTo(1000, 0);
    expect(u.remainingMeters).toBeCloseTo(TOTAL_M, 0);
    expect(u.etaSeconds).toBeCloseTo(280, 0);
    expect(u.speedRatio).toBe(1);
    expect(u.offRoute).toBe(false);
    expect(u.rerouteRecommended).toBe(false);
    expect(u.arrived).toBe(false);
    expect(u.announcements).toEqual([]);
    expect(u.snapped.bearingDeg).toBeCloseTo(0, 0);
  });

  it("returns the original route and ignores invalid fixes without throwing", () => {
    const route = makeRoute();
    const nav = createNavigator(route);
    expect(nav.getRoute()).toBe(route);
    const idle = nav.onFix({ lat: NaN, lng: ORIGIN.lng }, T0);
    expect(idle.alongMeters).toBe(0);
    expect(idle.announcements).toEqual([]);
    const real = nav.onFix(onRoute(400), T0 + 1000);
    const again = nav.onFix({ lat: ORIGIN.lat, lng: Infinity }, T0 + 2000);
    expect(again.alongMeters).toBe(real.alongMeters);
    expect(again.rerouteRecommended).toBe(false);
  });
});

describe("createNavigator: noisy track on route", () => {
  it("never goes off route or asks for a reroute with +-8 m jitter, and progress is monotonic", () => {
    const rand = mulberry32(2024);
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, TOTAL_M - 40, {
      stepM: 10,
      accuracy: 10,
      jitter: () => [(rand() - 0.5) * 16, (rand() - 0.5) * 16],
    });
    expect(updates.length).toBeGreaterThan(200);
    expect(updates.some((u) => u.offRoute)).toBe(false);
    expect(updates.some((u) => u.rerouteRecommended)).toBe(false);
    expect(Math.max(...updates.map((u) => u.crossTrackMeters))).toBeLessThan(12);
    for (let i = 1; i < updates.length; i++) {
      expect(updates[i].alongMeters).toBeGreaterThanOrEqual(updates[i - 1].alongMeters);
      expect(updates[i].stepIndex).toBeGreaterThanOrEqual(updates[i - 1].stepIndex);
    }
  });
});

describe("createNavigator: off route and reroute", () => {
  /** On route for 40 s, then 60 m east of the road. */
  const leave = (nav: Navigator) => {
    const on = drive(nav, 0, 400, { stepM: 10 });
    const off: NavUpdate[] = [];
    for (let k = 41; k <= 80; k++) {
      off.push(nav.onFix({ ...onRoute(k * 10, 60, 0), accuracy: 8 }, T0 + k * 1000));
    }
    return { on, off };
  };

  it("triggers after 3 consecutive fixes 60 m off and recommends a reroute once", () => {
    const nav = createNavigator(makeRoute());
    const { on, off } = leave(nav);
    expect(on.every((u) => !u.offRoute)).toBe(true);
    expect(off[0].offRoute).toBe(false);
    expect(off[1].offRoute).toBe(false);
    expect(off[2].offRoute).toBe(true);
    expect(off[2].crossTrackMeters).toBeCloseTo(60, 0);
    expect(off[2].rerouteRecommended).toBe(true);
    // Still off route afterwards, but the recommendation is a one-off until the backoff allows another.
    expect(off.slice(3).every((u) => u.offRoute)).toBe(true);
    expect(off.slice(3, 25).some((u) => u.rerouteRecommended)).toBe(false);
  });

  it("recommends again only after the in-flight timeout when no result is reported", () => {
    const nav = createNavigator(makeRoute());
    const { off } = leave(nav);
    // First recommendation at index 2 (t = 43 s). 30 s in-flight timeout -> allowed again at t = 73 s.
    expect(off[2].rerouteRecommended).toBe(true);
    expect(off[31].rerouteRecommended).toBe(false);
    expect(off[32].rerouteRecommended).toBe(true);
  });

  it("applies the 20 s backoff after a reported failure", () => {
    const nav = createNavigator(makeRoute());
    const on = drive(nav, 0, 400, { stepM: 10 });
    expect(on).toHaveLength(41);
    const flags: boolean[] = [];
    for (let k = 41; k <= 70; k++) {
      const u = nav.onFix({ ...onRoute(k * 10, 60, 0), accuracy: 8 }, T0 + k * 1000);
      flags.push(u.rerouteRecommended);
      if (u.rerouteRecommended) nav.rerouteFailed(T0 + k * 1000);
    }
    const hits = flags.map((f, i) => (f ? 41 + i : -1)).filter((k) => k >= 0);
    // First at k = 43, then 20 s after that failure (k = 63); the next would need 40 s.
    expect(hits).toEqual([43, 63]);
  });

  it("clears the off-route state after rejoining the route (2 good fixes)", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 0, 400, { stepM: 10 });
    for (let k = 41; k <= 45; k++) nav.onFix({ ...onRoute(k * 10, 60, 0), accuracy: 8 }, T0 + k * 1000);
    const first = nav.onFix({ ...onRoute(460, 5, 0), accuracy: 8 }, T0 + 46_000);
    const second = nav.onFix({ ...onRoute(470, 5, 0), accuracy: 8 }, T0 + 47_000);
    expect(first.offRoute).toBe(true);
    expect(second.offRoute).toBe(false);
    expect(second.rerouteRecommended).toBe(false);
    const later = nav.onFix({ ...onRoute(480), accuracy: 8 }, T0 + 48_000);
    expect(later.offRoute).toBe(false);
  });

  it("goes off route at once for a single fix more than 80 m away", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 0, 300, { stepM: 10 });
    const u = nav.onFix({ ...onRoute(310, 120, 0), accuracy: 10 }, T0 + 31_000);
    expect(u.offRoute).toBe(true);
    expect(u.rerouteRecommended).toBe(true);
  });

  it("ignores far-off fixes with poor accuracy (> 30 m)", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 0, 300, { stepM: 10 });
    const updates = [320, 330, 340, 350].map((s, i) =>
      nav.onFix({ ...onRoute(s, 150, 0), accuracy: 45 }, T0 + (32 + i) * 1000)
    );
    expect(updates.every((u) => !u.offRoute && !u.rerouteRecommended)).toBe(true);
  });

  it("does not move progress backwards while off route", () => {
    const nav = createNavigator(makeRoute());
    const { on, off } = leave(nav);
    const all = [...on, ...off];
    for (let i = 1; i < all.length; i++) {
      expect(all[i].alongMeters).toBeGreaterThanOrEqual(all[i - 1].alongMeters);
    }
  });

  it("replaceRoute resets the off-route state, snapping and the failure backoff", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 0, 400, { stepM: 10 });
    for (let k = 41; k <= 43; k++) {
      const u = nav.onFix({ ...onRoute(k * 10, 60, 0), accuracy: 8 }, T0 + k * 1000);
      if (u.rerouteRecommended) nav.rerouteFailed(T0 + k * 1000);
    }
    const fresh = makeRoute({ path: pathFromCorners([[60, 430], [60, 1000], [800, 1000], [800, 1500]]) });
    nav.replaceRoute(fresh);
    expect(nav.getRoute()).toBe(fresh);
    const u = nav.onFix({ ...offsetMeters(ORIGIN, 60, 440), accuracy: 8 }, T0 + 44_000);
    expect(u.offRoute).toBe(false);
    expect(u.alongMeters).toBeLessThan(30);
    expect(u.crossTrackMeters).toBeLessThan(1);
  });
});

describe("createNavigator: steps", () => {
  it("advances in order, one step at a time, and never regresses", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, TOTAL_M, { stepM: 5 });
    const ids = updates.map((u) => u.currentStep?.id);
    const order = ids.filter((id, i) => i === 0 || id !== ids[i - 1]);
    expect(order).toEqual([11, 12, 13]);
    for (let i = 1; i < updates.length; i++) {
      expect(updates[i].stepIndex - updates[i - 1].stepIndex).toBeGreaterThanOrEqual(0);
      expect(updates[i].stepIndex - updates[i - 1].stepIndex).toBeLessThanOrEqual(1);
    }
    expect(updates[updates.length - 1].nextStep).toBeNull();
  });

  it("switches to the next step ~10 m before the end of the current one", () => {
    const nav = createNavigator(makeRoute());
    expect(nav.onFix(onRoute(985), T0).stepIndex).toBe(0);
    expect(nav.onFix(onRoute(992), T0 + 1000).stepIndex).toBe(1);
    expect(nav.onFix(onRoute(1100), T0 + 2000).distanceToStepEnd).toBeCloseTo(700, 0);
  });

  it("does not step back when a stale fix appears behind the courier", () => {
    const nav = createNavigator(makeRoute());
    const ahead = nav.onFix(onRoute(1200), T0);
    const u = nav.onFix(onRoute(700), T0 + 1000);
    expect(u.stepIndex).toBe(1);
    expect(u.alongMeters).toBe(ahead.alongMeters);
  });

  it("handles a route with no steps", () => {
    const nav = createNavigator(makeRoute({ steps: [] }));
    const u = nav.onFix({ ...onRoute(600), accuracy: 5 }, T0);
    expect(u.currentStep).toBeNull();
    expect(u.nextStep).toBeNull();
    expect(u.stepIndex).toBe(0);
    expect(u.distanceToStepEnd).toBeCloseTo(u.remainingMeters, 6);
    expect(u.announcements).toEqual([]);
  });
});

describe("createNavigator: announcements", () => {
  it("fires alert, pre and arrive exactly once each, in order, over a full trip", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, TOTAL_M, { stepM: 5 });
    const list = allAnnouncements(updates);
    expect(list.map((a) => [a.kind, a.stepId])).toEqual([
      ["alert", 11],
      ["pre", 11],
      ["alert", 12],
      ["pre", 12],
      ["arrive", 13],
    ]);
    expect(new Set(list.map((a) => a.key)).size).toBe(list.length);
  });

  it("uses the voice instruction, with a rounded distance prefix for 'alert' only", () => {
    const nav = createNavigator(makeRoute());
    const list = allAnnouncements(drive(nav, 0, TOTAL_M, { stepM: 5 }));
    expect(list[0].text).toBe("Dans 150 mètres, Tournez à droite sur l'avenue Kennedy");
    expect(list[1].text).toBe("Tournez à droite sur l'avenue Kennedy");
    expect(list[2].text).toBe("Dans 150 mètres, Tournez à gauche sur la rue Narvik");
    expect(list[3].text).toBe("Tournez à gauche sur la rue Narvik");
    expect(list[4].text).toBe("Vous êtes arrivé à destination");
  });

  it("emits alert near 150 m and pre near 30 m", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, 990, { stepM: 5 });
    const alert = updates.find((u) => u.announcements.some((a) => a.kind === "alert"))!;
    const pre = updates.find((u) => u.announcements.some((a) => a.kind === "pre"))!;
    expect(alert.distanceToStepEnd).toBeLessThanOrEqual(150);
    expect(alert.distanceToStepEnd).toBeGreaterThan(144);
    expect(pre.distanceToStepEnd).toBeLessThanOrEqual(30);
    expect(pre.distanceToStepEnd).toBeGreaterThan(24);
    expect(updates.indexOf(alert)).toBeLessThan(updates.indexOf(pre));
  });

  it("never repeats an announcement when fixes keep coming in the same spot", () => {
    const nav = createNavigator(makeRoute());
    const repeated: NavUpdate[] = [];
    for (let i = 0; i < 30; i++) repeated.push(nav.onFix({ ...onRoute(900), accuracy: 5 }, T0 + i * 1000));
    for (let i = 0; i < 30; i++) repeated.push(nav.onFix({ ...onRoute(975), accuracy: 5 }, T0 + (30 + i) * 1000));
    const list = allAnnouncements(repeated);
    expect(list.map((a) => a.kind)).toEqual(["alert", "pre"]);
  });

  it("emits only 'pre' (no alert) when a GPS gap lands inside 30 m of the step end", () => {
    const nav = createNavigator(makeRoute());
    nav.onFix(onRoute(500), T0);
    const jump = nav.onFix(onRoute(975), T0 + 30_000);
    expect(jump.announcements.map((a) => a.kind)).toEqual(["pre"]);
    const next = nav.onFix(onRoute(980), T0 + 31_000);
    expect(next.announcements).toEqual([]);
  });

  it("never announces steps that were already passed after a big jump", () => {
    const nav = createNavigator(makeRoute());
    nav.onFix(onRoute(100), T0);
    const jump = nav.onFix(onRoute(1700), T0 + 120_000);
    expect(jump.stepIndex).toBe(1);
    expect(jump.announcements.map((a) => [a.kind, a.stepId])).toEqual([["alert", 12]]);
    expect(jump.announcements[0].text).toBe("Dans 100 mètres, Tournez à gauche sur la rue Narvik");
  });

  it("keeps quiet while off route and speaks once the courier is back", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 0, 800, { stepM: 10 });
    // Within 150 m of the first corner, but 100 m away from the road.
    const away = nav.onFix({ ...onRoute(860, 100, 0), accuracy: 5 }, T0 + 90_000);
    expect(away.offRoute).toBe(true);
    expect(away.distanceToStepEnd).toBeLessThan(150);
    expect(away.announcements).toEqual([]);
    nav.onFix({ ...onRoute(870), accuracy: 5 }, T0 + 91_000);
    const back = nav.onFix({ ...onRoute(880), accuracy: 5 }, T0 + 92_000);
    expect(back.offRoute).toBe(false);
    expect(back.announcements.map((a) => a.kind)).toEqual(["alert"]);
  });

  it("does not double-prefix a voice instruction that already carries a distance", () => {
    const steps = makeSteps();
    steps[0] = { ...steps[0], voiceInstruction: "Dans 200 mètres, tournez à droite" };
    const nav = createNavigator(makeRoute({ steps }));
    const list = allAnnouncements(drive(nav, 800, 990, { stepM: 5 }));
    expect(list[0].kind).toBe("alert");
    expect(list[0].text).toBe("Dans 200 mètres, tournez à droite");
  });

  it("announces a non-arrival final step, and 'arrive' replaces its 'pre' (same 30 m trigger)", () => {
    const steps = makeSteps();
    steps[2] = { ...steps[2], maneuver: "straight", voiceInstruction: "Continuez tout droit" };
    const nav = createNavigator(makeRoute({ steps }));
    const list = allAnnouncements(drive(nav, 1700, TOTAL_M, { stepM: 5 }));
    expect(list.map((a) => [a.kind, a.stepId])).toEqual([
      ["alert", 12],
      ["pre", 12],
      ["alert", 13],
      ["arrive", 13],
    ]);
    expect(list[3].text).toBe("Vous êtes arrivé à destination.");
  });

  it("starts over after replaceRoute (emitted keys are reset)", () => {
    const nav = createNavigator(makeRoute());
    const first = allAnnouncements(drive(nav, 0, 990, { stepM: 5 }));
    expect(first.map((a) => a.kind)).toEqual(["alert", "pre"]);
    nav.replaceRoute(makeRoute());
    const second = allAnnouncements(drive(nav, 0, 990, { stepM: 5, startMs: T0 + 500_000 }));
    expect(second.map((a) => a.key)).toEqual(first.map((a) => a.key));
  });
});

describe("createNavigator: arrival", () => {
  it("is not arrived until within 30 m of the final point, then latches", () => {
    const nav = createNavigator(makeRoute());
    const before = drive(nav, 1900, 2260, { stepM: 10 });
    expect(before.every((u) => !u.arrived)).toBe(true);
    const near = nav.onFix({ ...onRoute(2275), accuracy: 5 }, T0 + 100_000);
    expect(near.arrived).toBe(true);
    expect(near.etaSeconds).toBe(0);
    expect(near.announcements.map((a) => a.kind)).toEqual(["arrive"]);
    // Jittering out to 40 m or standing still does not undo it or repeat the message.
    const wobble = nav.onFix({ ...onRoute(2260, 25, 0), accuracy: 5 }, T0 + 101_000);
    expect(wobble.arrived).toBe(true);
    expect(wobble.announcements).toEqual([]);
    expect(wobble.rerouteRecommended).toBe(false);
  });

  it("ignores low-accuracy fixes for arrival", () => {
    const nav = createNavigator(makeRoute());
    drive(nav, 1900, 2250, { stepM: 10 });
    const vague = nav.onFix({ ...onRoute(2290), accuracy: 60 }, T0 + 40_000);
    expect(vague.arrived).toBe(false);
    const good = nav.onFix({ ...onRoute(2290), accuracy: 6 }, T0 + 41_000);
    expect(good.arrived).toBe(true);
  });

  it("does not arrive at the start of a loop route that ends next to where it began", () => {
    const loop = makeRoute({
      path: pathFromCorners([[0, 0], [0, 1000], [20, 1000], [20, 0]]),
      steps: [],
    });
    const nav = createNavigator(loop);
    const start = nav.onFix({ ...ORIGIN, accuracy: 5 }, T0);
    expect(distanceMeters(ORIGIN, offsetMeters(ORIGIN, 20, 0))).toBeLessThan(30);
    expect(start.arrived).toBe(false);
    expect(start.remainingMeters).toBeGreaterThan(1500);
  });

  it("announces arrival with the default text when the route has no steps", () => {
    const nav = createNavigator(makeRoute({ steps: [] }));
    const list = allAnnouncements(drive(nav, 2200, TOTAL_M, { stepM: 10 }));
    expect(list).toEqual([
      { key: "arrive:0:0", stepId: 0, kind: "arrive", text: "Vous êtes arrivé à destination." },
    ]);
  });

  it("resets on replaceRoute", () => {
    const nav = createNavigator(makeRoute());
    expect(nav.onFix({ ...onRoute(TOTAL_M), accuracy: 5 }, T0).arrived).toBe(true);
    nav.replaceRoute(makeRoute());
    expect(nav.onFix({ ...onRoute(10), accuracy: 5 }, T0 + 1000).arrived).toBe(false);
  });
});

describe("createNavigator: ETA", () => {
  it("counts down as the courier progresses", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, 1500, { stepM: 100, secondsPerTick: 10 });
    for (let i = 1; i < updates.length; i++) {
      expect(updates[i].etaSeconds).toBeLessThan(updates[i - 1].etaSeconds + 1e-9);
      expect(updates[i].remainingMeters).toBeLessThan(updates[i - 1].remainingMeters);
    }
  });

  it("stretches the ETA when slower than planned, clamped at 1.8x", () => {
    const nav = createNavigator(makeRoute());
    // 1000 m at 40 s per 100 m is 4x slower than the plan.
    const updates = drive(nav, 0, 1000, { stepM: 10, secondsPerTick: 4 });
    const u = updates[updates.length - 1];
    expect(u.speedRatio).toBe(1.8);
    expect(u.etaSeconds).toBeCloseTo(180 * 1.8, 0);
  });

  it("shortens the ETA when faster than planned, clamped at 0.6x", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, 1000, { stepM: 40, secondsPerTick: 2 });
    const u = updates[updates.length - 1];
    expect(u.speedRatio).toBe(0.6);
    expect(u.etaSeconds).toBeCloseTo(180 * 0.6, 0);
  });

  it("follows the plan at the planned pace (ratio ~ 1)", () => {
    const nav = createNavigator(makeRoute());
    const updates = drive(nav, 0, 1000, { stepM: 10, secondsPerTick: 1 });
    const u = updates[updates.length - 1];
    expect(u.speedRatio).toBeCloseTo(1, 1);
    expect(u.etaSeconds).toBeCloseTo(180, -1);
  });
});
