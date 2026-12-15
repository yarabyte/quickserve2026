import {
  addressKey,
  chooseDropoff,
  isUsableCoords,
} from "@/lib/checkout/dropoff";
import {
  lookupAddressGeo,
  parseAddressGeo,
  withAddressGeo,
} from "@/lib/addressGeo";

const gpsReal = { coords: { lat: 4.05, lng: 9.7 }, source: "gps" as const };
const gpsFallback = { coords: { lat: 3.879, lng: 11.52 }, source: "fallback" as const };
const place = { lat: 3.86, lng: 11.51 };

describe("chooseDropoff", () => {
  it("requires an address text", () => {
    expect(
      chooseDropoff({ addressText: " ", addressCoords: place, gps: gpsReal, useGps: false })
    ).toEqual({ ok: false, reason: "no_address" });
  });

  it("uses the coordinates of the chosen address, not the device GPS", () => {
    expect(
      chooseDropoff({ addressText: "Bastos", addressCoords: place, gps: gpsReal, useGps: false })
    ).toEqual({ ok: true, ...place, source: "address" });
  });

  it("works with address coordinates even when location is denied (fallback)", () => {
    const r = chooseDropoff({ addressText: "Bastos", addressCoords: place, gps: gpsFallback, useGps: false });
    expect(r).toEqual({ ok: true, ...place, source: "address" });
  });

  it("an address without coordinates never silently uses the GPS", () => {
    expect(
      chooseDropoff({ addressText: "Chez moi", addressCoords: null, gps: gpsReal, useGps: false })
    ).toEqual({ ok: false, reason: "address_not_located" });
  });

  it("uses the GPS only on explicit opt-in and only when it is real", () => {
    expect(
      chooseDropoff({ addressText: "Chez moi", addressCoords: null, gps: gpsReal, useGps: true })
    ).toEqual({ ok: true, ...gpsReal.coords, source: "gps" });
  });

  it("refuses the hard-coded fallback point even on opt-in", () => {
    expect(
      chooseDropoff({ addressText: "Chez moi", addressCoords: null, gps: gpsFallback, useGps: true })
    ).toEqual({ ok: false, reason: "gps_unavailable" });
    expect(
      chooseDropoff({ addressText: "Chez moi", addressCoords: null, gps: gpsFallback, useGps: false })
    ).toEqual({ ok: false, reason: "address_not_located" });
  });
});

describe("isUsableCoords", () => {
  it("rejects junk", () => {
    expect(isUsableCoords({ lat: NaN, lng: 1 })).toBe(false);
    expect(isUsableCoords({ lat: 0, lng: 0 })).toBe(false);
    expect(isUsableCoords({ lat: 91, lng: 0 })).toBe(false);
    expect(isUsableCoords(null)).toBe(false);
    expect(isUsableCoords({ lat: 3, lng: 11 })).toBe(true);
  });
});

describe("address geo memory", () => {
  it("keeps coordinates per normalised address text", () => {
    const m = withAddressGeo({}, "  Rue  Bastos ", place);
    expect(lookupAddressGeo(m, "rue bastos")).toEqual(place);
    expect(addressKey("A  B")).toBe("a b");
  });

  it("a hand-edited address no longer matches, so it has no coordinates", () => {
    const m = withAddressGeo({}, "Rue Bastos", place);
    expect(lookupAddressGeo(m, "Rue Bastos 2")).toBeNull();
  });

  it("picking a hit without coordinates drops stale ones", () => {
    const m = withAddressGeo(withAddressGeo({}, "Rue X", place), "Rue X", {});
    expect(lookupAddressGeo(m, "Rue X")).toBeNull();
  });

  it("parses stored JSON defensively", () => {
    expect(parseAddressGeo("nope")).toEqual({});
    expect(parseAddressGeo(JSON.stringify({ a: { lat: 1, lng: 2 }, b: { lat: "x" } }))).toEqual({
      a: { lat: 1, lng: 2 },
    });
  });
});
