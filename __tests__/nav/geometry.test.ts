import { distanceMeters } from "@/lib/map/geo";
import {
  buildRouteIndex,
  createProjection,
  distanceXY,
  locateAlong,
  projectOnSegment,
  toLatLng,
  toXY,
} from "@/lib/nav/geometry";
import { CORNERS, ORIGIN, TOTAL_M, makeRoute, offsetMeters } from "@/lib/nav/testing";

describe("projection", () => {
  const proj = createProjection(ORIGIN);

  it("maps the reference point to the plane origin", () => {
    const xy = toXY(proj, ORIGIN);
    expect(xy.x).toBeCloseTo(0, 9);
    expect(xy.y).toBeCloseTo(0, 9);
  });

  it("round-trips lat/lng through the plane", () => {
    const p = { lat: 3.8571, lng: 11.5123 };
    const back = toLatLng(proj, toXY(proj, p));
    expect(back.lat).toBeCloseTo(p.lat, 10);
    expect(back.lng).toBeCloseTo(p.lng, 10);
  });

  it("agrees with the haversine distance to within 0.3 % at city scale", () => {
    const a = offsetMeters(ORIGIN, -1500, -900);
    const b = offsetMeters(ORIGIN, 2100, 1700);
    const planar = distanceXY(toXY(proj, a), toXY(proj, b));
    const sphere = distanceMeters(a, b);
    expect(Math.abs(planar - sphere) / sphere).toBeLessThan(0.003);
  });

  it("uses east as +x and north as +y", () => {
    const east = toXY(proj, offsetMeters(ORIGIN, 100, 0));
    const north = toXY(proj, offsetMeters(ORIGIN, 0, 100));
    expect(east.x).toBeCloseTo(100, 3);
    expect(east.y).toBeCloseTo(0, 3);
    expect(north.y).toBeCloseTo(100, 3);
  });
});

describe("projectOnSegment", () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 0 };

  it("projects inside the segment", () => {
    const r = projectOnSegment({ x: 30, y: 12 }, a, b);
    expect(r.t).toBeCloseTo(0.3, 9);
    expect(r.distanceMeters).toBeCloseTo(12, 9);
    expect(r.x).toBeCloseTo(30, 9);
  });

  it("clamps to the segment ends", () => {
    expect(projectOnSegment({ x: -40, y: 0 }, a, b).t).toBe(0);
    expect(projectOnSegment({ x: -40, y: 0 }, a, b).distanceMeters).toBeCloseTo(40, 9);
    expect(projectOnSegment({ x: 160, y: 0 }, a, b).t).toBe(1);
  });

  it("handles a zero-length segment", () => {
    const r = projectOnSegment({ x: 3, y: 4 }, a, a);
    expect(r.t).toBe(0);
    expect(r.distanceMeters).toBeCloseTo(5, 9);
  });
});

describe("buildRouteIndex", () => {
  const route = makeRoute();
  const index = buildRouteIndex(route.path);

  it("computes the total length and a strictly increasing cumulative array", () => {
    expect(Math.abs(index.totalMeters - TOTAL_M) / TOTAL_M).toBeLessThan(0.002);
    expect(index.cumulative[0]).toBe(0);
    expect(index.cumulative).toHaveLength(route.path.length);
    expect(index.segmentCount).toBe(route.path.length - 1);
    for (let i = 1; i < index.cumulative.length; i++) {
      expect(index.cumulative[i]).toBeGreaterThan(index.cumulative[i - 1]);
    }
  });

  it("gives segment bearings of ~0 (north) then ~90 (east) then ~0", () => {
    expect(index.segmentBearings[0]).toBeCloseTo(0, 0);
    const corner1 = index.cumulative.findIndex((c) => c >= CORNERS[1][1] - 1);
    expect(index.segmentBearings[corner1 + 3]).toBeCloseTo(90, 0);
    expect(index.segmentBearings[index.segmentCount - 1]).toBeCloseTo(0, 0);
  });

  it("locateAlong returns the start, a midpoint and the end, clamping out-of-range input", () => {
    const start = locateAlong(index, 0);
    expect(distanceMeters(start.point, route.path[0])).toBeLessThan(0.01);
    const mid = locateAlong(index, 500);
    expect(distanceMeters(mid.point, offsetMeters(ORIGIN, 0, 500))).toBeLessThan(0.5);
    const end = locateAlong(index, 99_999);
    expect(distanceMeters(end.point, route.path[route.path.length - 1])).toBeLessThan(0.01);
    expect(distanceMeters(locateAlong(index, -50).point, route.path[0])).toBeLessThan(0.01);
  });

  it("tolerates duplicate vertices (zero-length segments) and keeps a bearing", () => {
    const p0 = ORIGIN;
    const p1 = offsetMeters(ORIGIN, 0, 50);
    const idx = buildRouteIndex([p0, p0, p1, p1]);
    expect(idx.totalMeters).toBeCloseTo(50, 1);
    expect(idx.segmentBearings.every((b) => Math.abs(b) < 1e-6 || Math.abs(b - 360) < 1e-6)).toBe(true);
    expect(idx.segmentLengths[0]).toBe(0);
  });

  it("handles a single-point path and rejects an empty one", () => {
    const one = buildRouteIndex([ORIGIN]);
    expect(one.segmentCount).toBe(0);
    expect(one.totalMeters).toBe(0);
    expect(locateAlong(one, 10).point).toEqual(ORIGIN);
    expect(() => buildRouteIndex([])).toThrow(RangeError);
  });
});
