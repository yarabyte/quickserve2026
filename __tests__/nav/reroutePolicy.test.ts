import {
  REROUTE_MAX_ATTEMPTS,
  createRerouteState,
  recordRerouteAttempt,
  recordRerouteFailure,
  recordRerouteSuccess,
  rerouteDelayMs,
  setOffRouteConfirmed,
  shouldReroute,
  type RerouteState,
} from "@/lib/nav/reroutePolicy";

const S = 1000;
const offRoute = () => setOffRouteConfirmed(createRerouteState(), true);

describe("rerouteDelayMs", () => {
  it("backs off 10 s -> 20 s -> 40 s and stays at 40 s", () => {
    expect(rerouteDelayMs(0)).toBe(10 * S);
    expect(rerouteDelayMs(1)).toBe(20 * S);
    expect(rerouteDelayMs(2)).toBe(40 * S);
    expect(rerouteDelayMs(3)).toBe(40 * S);
    expect(rerouteDelayMs(50)).toBe(40 * S);
  });
});

describe("shouldReroute gating", () => {
  it("never reroutes before off-route is confirmed", () => {
    expect(shouldReroute(createRerouteState(), 0)).toBe(false);
    expect(shouldReroute(createRerouteState(), 10 * 60 * S)).toBe(false);
  });

  it("allows the first attempt immediately once confirmed", () => {
    expect(shouldReroute(offRoute(), 123_456)).toBe(true);
  });

  it("requires 10 s between attempts after a success", () => {
    let s = recordRerouteAttempt(offRoute(), 0);
    s = recordRerouteSuccess(s);
    expect(shouldReroute(s, 9_900)).toBe(false);
    expect(shouldReroute(s, 10 * S)).toBe(true);
  });

  it("does not start a second request while one is in flight, until the 30 s timeout", () => {
    const s = recordRerouteAttempt(offRoute(), 0);
    expect(shouldReroute(s, 12 * S)).toBe(false);
    expect(shouldReroute(s, 29 * S)).toBe(false);
    expect(shouldReroute(s, 30 * S)).toBe(true);
  });

  it("stops recommending when off-route is no longer confirmed", () => {
    expect(shouldReroute(setOffRouteConfirmed(offRoute(), false), 0)).toBe(false);
  });
});

describe("shouldReroute backoff after failures", () => {
  it("waits 20 s after the first failure and 40 s after the second, measured from the failure", () => {
    let s = recordRerouteAttempt(offRoute(), 0);
    s = recordRerouteFailure(s, 3 * S);
    expect(shouldReroute(s, 22_900)).toBe(false);
    expect(shouldReroute(s, 23 * S)).toBe(true);

    s = recordRerouteAttempt(s, 23 * S);
    s = recordRerouteFailure(s, 24 * S);
    expect(shouldReroute(s, 63_900)).toBe(false);
    expect(shouldReroute(s, 64 * S)).toBe(true);
  });

  it("caps the wait at 40 s on the third and later failures", () => {
    let s: RerouteState = offRoute();
    let t = 0;
    for (let i = 0; i < 4; i++) {
      s = recordRerouteAttempt(s, t);
      s = recordRerouteFailure(s, t);
      t += rerouteDelayMs(s.consecutiveFailures);
      expect(shouldReroute(s, t - 1)).toBe(false);
      expect(shouldReroute(s, t)).toBe(true);
    }
    expect(s.consecutiveFailures).toBe(4);
    expect(rerouteDelayMs(s.consecutiveFailures)).toBe(40 * S);
  });

  it("resets the backoff on success", () => {
    let s: RerouteState = offRoute();
    s = recordRerouteFailure(recordRerouteAttempt(s, 0), 0);
    s = recordRerouteFailure(recordRerouteAttempt(s, 20 * S), 20 * S);
    expect(s.consecutiveFailures).toBe(2);
    s = recordRerouteSuccess(recordRerouteAttempt(s, 60 * S));
    expect(s.consecutiveFailures).toBe(0);
    expect(shouldReroute(s, 69 * S)).toBe(false);
    expect(shouldReroute(s, 70 * S)).toBe(true);
  });

  it("clears the failure streak when the courier gets back on route", () => {
    let s: RerouteState = offRoute();
    s = recordRerouteFailure(recordRerouteAttempt(s, 0), 0);
    s = recordRerouteFailure(recordRerouteAttempt(s, 20 * S), 20 * S);
    s = setOffRouteConfirmed(s, false);
    s = setOffRouteConfirmed(s, true);
    expect(s.consecutiveFailures).toBe(0);
    expect(shouldReroute(s, 29 * S)).toBe(false);
    expect(shouldReroute(s, 30 * S)).toBe(true);
  });
});

describe("shouldReroute attempt cap", () => {
  it("allows at most 6 attempts in 5 minutes, then again once the oldest ages out", () => {
    let s: RerouteState = offRoute();
    let granted = 0;
    // Succeeding reroutes that keep leaving the courier off route: one every 10 s.
    for (let t = 0; t < 300 * S; t += 10 * S) {
      if (shouldReroute(s, t)) {
        s = recordRerouteSuccess(recordRerouteAttempt(s, t));
        granted++;
      }
    }
    expect(granted).toBe(REROUTE_MAX_ATTEMPTS);
    expect(shouldReroute(s, 299_900)).toBe(false);
    // The attempt made at t = 0 leaves the window at t = 300 s.
    expect(shouldReroute(s, 300 * S)).toBe(true);
  });

  it("counts failed attempts against the cap too", () => {
    let s: RerouteState = offRoute();
    let t = 0;
    for (let i = 0; i < REROUTE_MAX_ATTEMPTS; i++) {
      expect(shouldReroute(s, t)).toBe(true);
      s = recordRerouteFailure(recordRerouteAttempt(s, t), t);
      t += 40 * S;
    }
    expect(s.attempts).toHaveLength(6);
    expect(shouldReroute(s, t)).toBe(false);
  });
});

describe("immutability", () => {
  it("returns new state objects and leaves the input untouched", () => {
    const before = offRoute();
    const after = recordRerouteAttempt(before, 5 * S);
    expect(before.attempts).toHaveLength(0);
    expect(before.inFlight).toBe(false);
    expect(after.attempts).toEqual([5 * S]);
    expect(after).not.toBe(before);
  });
});
