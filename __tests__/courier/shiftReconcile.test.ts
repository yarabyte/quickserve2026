import type { CourierShift } from "@/lib/api/courier";
import { shiftReconcileVerdict } from "@/lib/courier/shiftReconcile";

const SHIFT: CourierShift = {
  id: 1,
  courier_id: "COU-1",
  zone_id: "",
  started_at: "2026-12-16T09:00:00Z",
};

const verdict = (
  server: CourierShift | null | undefined,
  missionRunning = false,
  localTestMode = false
) => shiftReconcileVerdict({ server, missionRunning, localTestMode });

describe("shiftReconcileVerdict", () => {
  it("passe hors ligne seulement si le serveur n'a aucune session et qu'aucune course ne tourne", () => {
    expect(verdict(null)).toBe("go_offline");
  });

  it("garde l'état local quand le serveur confirme la session", () => {
    expect(verdict(SHIFT)).toBe("keep");
  });

  it("garde l'état local quand la réponse est inconnue (ancien backend, réponse illisible)", () => {
    expect(verdict(undefined)).toBe("keep");
  });

  it("ne coupe jamais un coursier dont la course tourne", () => {
    expect(verdict(null, true)).toBe("keep");
  });

  it("laisse les builds de test hors ligne côté serveur rester en ligne", () => {
    expect(verdict(null, false, true)).toBe("keep");
  });

  it("couvre toutes les combinaisons : un seul cas coupe", () => {
    const servers: (CourierShift | null | undefined)[] = [SHIFT, null, undefined];
    const cuts: string[] = [];
    for (const server of servers) {
      for (const missionRunning of [false, true]) {
        for (const localTestMode of [false, true]) {
          if (verdict(server, missionRunning, localTestMode) === "go_offline") {
            cuts.push(`${server === null ? "null" : server ? "shift" : "inconnu"}/${missionRunning}/${localTestMode}`);
          }
        }
      }
    }
    expect(cuts).toEqual(["null/false/false"]);
  });
});
