jest.mock("expo-router", () => ({ router: { replace: jest.fn() }, usePathname: jest.fn() }));

import { missionLockRedirect } from "@/lib/courier/missionLock";

const mission = (status: string) => ({ id: "MIS-1", status, order_ids: ["ORD-1"] }) as never;

describe("missionLockRedirect", () => {
  it("lets the courier go anywhere without an active mission", () => {
    expect(missionLockRedirect(null, "/home")).toBeNull();
    expect(missionLockRedirect(undefined, "/trips")).toBeNull();
    for (const done of ["completed", "failed", "cancelled"]) {
      expect(missionLockRedirect(mission(done), "/earnings")).toBeNull();
    }
  });

  it("brings the courier back to pickup from any other screen during the pickup phase", () => {
    for (const status of ["assigned", "to_pickup", "at_restaurant"]) {
      for (const path of ["/home", "/trips", "/earnings", "/profile", "/settings", "/kyc", "/offer", "/dropoff"]) {
        expect(missionLockRedirect(mission(status), path)).toBe("/(courier)/pickup");
      }
      expect(missionLockRedirect(mission(status), "/pickup")).toBeNull();
    }
  });

  it("brings the courier back to dropoff during the delivery phase, pickup included", () => {
    for (const status of ["delivering", "near_client", "at_client"]) {
      expect(missionLockRedirect(mission(status), "/pickup")).toBe("/(courier)/dropoff");
      expect(missionLockRedirect(mission(status), "/home")).toBe("/(courier)/dropoff");
      expect(missionLockRedirect(mission(status), "/dropoff")).toBeNull();
    }
  });

  it("never blocks signing in again after a session expiry", () => {
    expect(missionLockRedirect(mission("to_pickup"), "/auth/login")).toBeNull();
    expect(missionLockRedirect(mission("delivering"), "/onboarding")).toBeNull();
  });

  it("keeps the chat with the customer reachable during a mission, and only that", () => {
    for (const status of ["to_pickup", "at_restaurant", "delivering", "at_client"]) {
      expect(missionLockRedirect(mission(status), "/chat")).toBeNull();
    }
    // Any other screen still bounces back to the mission.
    expect(missionLockRedirect(mission("delivering"), "/earnings")).toBe("/(courier)/dropoff");
    expect(missionLockRedirect(mission("to_pickup"), "/settings")).toBe("/(courier)/pickup");
  });

  it("lets go for a status this build does not know instead of trapping the courier", () => {
    expect(missionLockRedirect(mission("some_new_status"), "/home")).toBeNull();
  });
});
