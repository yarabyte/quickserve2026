import type { Mission } from "@/lib/api/courier";
import { missionAliveVerdict } from "@/lib/courier/missionAlive";

const mission = (id: string) => ({ id, status: "delivering" }) as unknown as Mission;

describe("missionAliveVerdict", () => {
  it("is alive when the server returns the same mission", () => {
    expect(missionAliveVerdict(mission("M1"), "M1")).toBe("alive");
  });

  it("is gone when the server has no active mission", () => {
    expect(missionAliveVerdict(null, "M1")).toBe("gone");
  });

  it("is gone when another mission is active", () => {
    expect(missionAliveVerdict(mission("M2"), "M1")).toBe("gone");
  });

  it("is unknown on a backend without the route", () => {
    expect(missionAliveVerdict(undefined, "M1")).toBe("unknown");
  });
});
