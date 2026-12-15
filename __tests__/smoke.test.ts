import { distanceMeters } from "@/lib/map/geo";

describe("geo", () => {
  it("measures ~111 km per degree of latitude", () => {
    const d = distanceMeters({ lat: 0, lng: 0 }, { lat: 1, lng: 0 });
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_500);
  });
});
