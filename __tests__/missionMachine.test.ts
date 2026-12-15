import {
  MISSION_STATUSES,
  canRequestTransition,
  isStaleSnapshot,
  isTerminalStatus,
  requestPath,
} from "@/lib/courier/missionMachine";

describe("missionMachine", () => {
  it("allows the whole happy path, one step at a time", () => {
    const path = [
      "assigned",
      "to_pickup",
      "at_restaurant",
      "delivering",
      "near_client",
      "at_client",
      "completed",
    ] as const;
    for (let i = 0; i < path.length - 1; i++) {
      expect(canRequestTransition(path[i], path[i + 1])).toBe(true);
    }
  });

  it("refuses to skip the restaurant arrival", () => {
    expect(canRequestTransition("to_pickup", "delivering")).toBe(false);
    expect(canRequestTransition("assigned", "delivering")).toBe(false);
  });

  it("never goes backwards", () => {
    expect(canRequestTransition("at_restaurant", "to_pickup")).toBe(false);
    expect(canRequestTransition("delivering", "at_restaurant")).toBe(false);
    expect(canRequestTransition("at_client", "delivering")).toBe(false);
  });

  it("treats re-sending the current status as a harmless retry", () => {
    for (const s of MISSION_STATUSES) {
      expect(canRequestTransition(s, s)).toBe(true);
    }
  });

  it("blocks every request on a finished mission", () => {
    for (const from of ["completed", "failed", "cancelled"] as const) {
      expect(isTerminalStatus(from)).toBe(true);
      for (const to of MISSION_STATUSES) {
        if (to !== from) expect(canRequestTransition(from, to)).toBe(false);
      }
    }
  });

  it("only allows completion from the customer's door", () => {
    for (const from of MISSION_STATUSES) {
      if (from !== "at_client" && from !== "completed") {
        expect(canRequestTransition(from, "completed")).toBe(false);
      }
    }
  });

  it("flags regressing snapshots as stale but lets terminal ones through", () => {
    expect(isStaleSnapshot("delivering", "to_pickup")).toBe(true);
    expect(isStaleSnapshot("delivering", "delivering")).toBe(false);
    expect(isStaleSnapshot("delivering", "near_client")).toBe(false);
    expect(isStaleSnapshot("delivering", "cancelled")).toBe(false);
    expect(isStaleSnapshot("completed", "delivering")).toBe(true);
  });
});

describe("statuts inconnus du build", () => {
  it("laisse le serveur trancher pour un statut de départ inconnu", () => {
    expect(canRequestTransition("some_new_status", "to_pickup")).toBe(true);
  });

  it("ne traite jamais un snapshot au statut inconnu comme périmé", () => {
    expect(isStaleSnapshot("delivering", "some_new_status")).toBe(false);
    expect(isStaleSnapshot("some_new_status", "assigned")).toBe(false);
  });

  it("ne plante pas sur isTerminalStatus avec un statut inconnu", () => {
    expect(isTerminalStatus("some_new_status")).toBe(false);
  });
});

describe("table du serveur (contrat §7.2)", () => {
  it("refuse delivering → at_client sans passer par near_client", () => {
    expect(canRequestTransition("delivering", "at_client")).toBe(false);
  });

  it("refuse near_client → completed sans passer par at_client", () => {
    expect(canRequestTransition("near_client", "completed")).toBe(false);
  });
});

describe("requestPath", () => {
  it("passe par to_pickup quand le départ n'a pas été enregistré", () => {
    expect(requestPath("assigned", "at_restaurant")).toEqual([
      "to_pickup",
      "at_restaurant",
    ]);
  });

  it("passe par near_client puis at_client pour terminer depuis delivering", () => {
    expect(requestPath("delivering", "completed")).toEqual([
      "near_client",
      "at_client",
      "completed",
    ]);
    expect(requestPath("near_client", "completed")).toEqual([
      "at_client",
      "completed",
    ]);
  });

  it("ne saute jamais l'arrivée au restaurant ni la récupération", () => {
    expect(requestPath("to_pickup", "delivering")).toBeNull();
    expect(requestPath("assigned", "near_client")).toBeNull();
  });

  it("refuse de revenir en arrière ou de repartir d'une course finie", () => {
    expect(requestPath("delivering", "to_pickup")).toBeNull();
    expect(requestPath("completed", "at_client")).toBeNull();
  });

  it("renvoie l'étape seule quand elle est directe ou déjà atteinte", () => {
    expect(requestPath("at_client", "completed")).toEqual(["completed"]);
    expect(requestPath("at_client", "at_client")).toEqual(["at_client"]);
  });
});
