import { parseNavigationResponse } from "@/lib/nav/parse";

const sample = {
  success: true,
  data: {
    mission_id: "MIS-123",
    order_id: "ORD-123",
    target: "client",
    status: "delivering",
    origin: { latitude: 3.848, longitude: 11.5021 },
    destination: { latitude: 3.8667, longitude: 11.5174, address: "Yaoundé, Cameroun" },
    route: {
      distance_meters: 5200,
      duration_seconds: 780,
      geometry: {
        type: "LineString",
        coordinates: [[11.5021, 3.848], [11.505, 3.851], [11.5174, 3.8667]],
        encoding: "geojson",
      },
      steps: [
        {
          id: 1,
          instruction: "Continuez tout droit",
          voice_instruction: "Continuez tout droit",
          distance_meters: 500,
          duration_seconds: 75,
          maneuver: "straight",
          bearing_before: 0,
          bearing_after: 15,
          start_location: { latitude: 3.848, longitude: 11.5021 },
          end_location: { latitude: 3.851, longitude: 11.505 },
        },
      ],
      provider: "valhalla",
      generated_at: "2026-12-15T10:00:00Z",
    },
  },
};

describe("parseNavigationResponse", () => {
  it("reads the backend envelope and swaps GeoJSON [lng,lat] into lat/lng", () => {
    const nav = parseNavigationResponse(sample)!;
    expect(nav.lat).toBe(3.8667);
    expect(nav.lng).toBe(11.5174);
    expect(nav.address).toBe("Yaoundé, Cameroun");
    expect(nav.route!.path[0]).toEqual({ lat: 3.848, lng: 11.5021 });
    expect(nav.route!.path).toHaveLength(3);
    expect(nav.route!.steps[0].voiceInstruction).toBe("Continuez tout droit");
    expect(nav.route!.distanceMeters).toBe(5200);
  });

  it("still accepts the legacy flat payload (no route)", () => {
    const nav = parseNavigationResponse({
      mission_id: "M1",
      target: "restaurant",
      lat: 3.87,
      lng: 11.52,
      address: "Bastos",
    })!;
    expect(nav.lat).toBe(3.87);
    expect(nav.route).toBeUndefined();
  });

  it("drops a route whose geometry is not GeoJSON or too short", () => {
    const bad = JSON.parse(JSON.stringify(sample));
    bad.data.route.geometry.encoding = "polyline6";
    expect(parseNavigationResponse(bad)!.route).toBeUndefined();
    const short = JSON.parse(JSON.stringify(sample));
    short.data.route.geometry.coordinates = [[11.5, 3.8]];
    expect(parseNavigationResponse(short)!.route).toBeUndefined();
  });

  it("ignores out-of-range coordinates instead of swapping them", () => {
    const bad = JSON.parse(JSON.stringify(sample));
    bad.data.route.geometry.coordinates = [[11.5, 3.8], [3.85, 200], [11.52, 3.86]];
    expect(parseNavigationResponse(bad)!.route!.path).toHaveLength(2);
  });

  it("returns null without a destination", () => {
    expect(parseNavigationResponse({ success: true, data: {} })).toBeNull();
    expect(parseNavigationResponse(null)).toBeNull();
  });
});

describe("remise et encaissement", () => {
  const withDestination = (destination: Record<string, unknown>) => ({
    success: true,
    data: {
      mission_id: "MIS-1",
      order_id: "ORD-1",
      target: "client",
      destination: { latitude: 3.87, longitude: 11.52, address: "Bastos", ...destination },
    },
  });

  it("lit les consignes, le montant à encaisser et l'état de la remise", () => {
    const parsed = parseNavigationResponse(
      withDestination({
        notes: "Portail bleu, 2e étage",
        payment: { method: "cash", amount_to_collect: 17500, currency: "XAF" },
        handover: { code_ready: true, verified: false, locked: false, attempts_left: 3 },
      })
    );
    expect(parsed?.notes).toBe("Portail bleu, 2e étage");
    expect(parsed?.payment).toEqual({ method: "cash", amountToCollect: 17500, currency: "XAF" });
    expect(parsed?.handover).toEqual({
      codeReady: true,
      verified: false,
      locked: false,
      attemptsLeft: 3,
    });
  });

  it("reste valable avec un ancien serveur qui n'envoie rien de tout ça", () => {
    const parsed = parseNavigationResponse(withDestination({}));
    expect(parsed).toMatchObject({ lat: 3.87, lng: 11.52, address: "Bastos" });
    expect(parsed?.notes).toBeUndefined();
    expect(parsed?.payment).toBeUndefined();
    expect(parsed?.handover).toBeUndefined();
  });

  it("n'invente pas de montant pour une commande déjà payée", () => {
    const parsed = parseNavigationResponse(withDestination({ payment: { method: "mobile_money" } }));
    expect(parsed?.payment).toEqual({ method: "mobile_money", amountToCollect: undefined, currency: undefined });
  });

  it("borne les essais restants", () => {
    const parsed = parseNavigationResponse(
      withDestination({ handover: { code_ready: true, attempts_left: 99 } })
    );
    expect(parsed?.handover?.attemptsLeft).toBe(5);
  });
});
