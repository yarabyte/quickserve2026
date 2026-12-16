import { distanceMeters } from "@/lib/map/geo";
import {
  ON_ROUTE_MAX_M,
  advanceSpeed,
  arrivalClock,
  formatCountdown,
  glideAlongRoute,
  indexRoute,
  INITIAL_SPEED,
  parseEtaRoute,
  planRouteGlide,
  remainingSeconds,
  routeProgress,
  speedKmh,
  tsToMs,
  type SpeedState,
} from "@/lib/map/liveTrack";

// Une route en L : 1 km vers l'est, puis 1 km vers le nord (≈ 2 km au total).
const ORIGIN = { lat: 3.85, lng: 11.5 };
const METERS_PER_DEG_LNG = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
const east = (m: number) => ({ lat: ORIGIN.lat, lng: ORIGIN.lng + m / METERS_PER_DEG_LNG });
const corner = east(1000);
const north = (m: number) => ({ lat: corner.lat + m / 111_320, lng: corner.lng });
const L_PATH = [ORIGIN, corner, north(1000)];

describe("parseEtaRoute", () => {
  it("lit les coordonnées [lng, lat] du serveur", () => {
    const route = parseEtaRoute({
      distance_meters: 5200,
      coordinates: [
        [11.5021, 3.848],
        [11.505, 3.851],
      ],
    });
    expect(route?.distanceMeters).toBe(5200);
    expect(route?.path[0]).toEqual({ lat: 3.848, lng: 11.5021 });
    expect(route?.path[1]).toEqual({ lat: 3.851, lng: 11.505 });
  });

  it("ignore les points invalides et les doublons consécutifs", () => {
    const route = parseEtaRoute({
      coordinates: [
        [11.5, 3.85],
        [11.5, 3.85],
        ["x", 3.85],
        [200, 3.85],
        [11.51, 95],
        [11.52, 3.86],
      ],
    });
    expect(route?.path).toEqual([
      { lat: 3.85, lng: 11.5 },
      { lat: 3.86, lng: 11.52 },
    ]);
    expect(route?.distanceMeters).toBe(0);
  });

  it("renvoie null sans tracé exploitable : l'appelant garde la ligne droite", () => {
    expect(parseEtaRoute(undefined)).toBeNull();
    expect(parseEtaRoute({})).toBeNull();
    expect(parseEtaRoute({ coordinates: "abc" })).toBeNull();
    expect(parseEtaRoute({ coordinates: [[11.5, 3.85]] })).toBeNull();
  });
});

describe("routeProgress", () => {
  const index = indexRoute({ path: L_PATH, distanceMeters: 0 })!;

  it("garde le tracé devant le livreur et compte les mètres restants", () => {
    const fix = east(400);
    const p = routeProgress(index, fix);
    expect(p.onRoute).toBe(true);
    expect(p.remainingMeters).toBeGreaterThan(1580);
    expect(p.remainingMeters).toBeLessThan(1620);
    // le premier point est le livreur « collé » à la route, puis le coin, puis l'arrivée
    expect(p.remainingPath).toHaveLength(3);
    expect(distanceMeters(p.remainingPath[0], fix)).toBeLessThan(2);
    expect(p.remainingPath[1]).toEqual(corner);
  });

  it("ne recule pas quand le GPS dérive en arrière", () => {
    const first = routeProgress(index, east(600));
    const jitter = routeProgress(index, east(560), first.snap);
    expect(jitter.snap.alongMeters).toBeGreaterThanOrEqual(first.snap.alongMeters);
    expect(jitter.remainingMeters).toBeLessThanOrEqual(first.remainingMeters + 0.001);
  });

  it("signale un livreur hors route", () => {
    const far = { lat: ORIGIN.lat + 0.01, lng: ORIGIN.lng + 0.005 };
    expect(routeProgress(index, far).onRoute).toBe(false);
    const near = { lat: ORIGIN.lat + (ON_ROUTE_MAX_M - 20) / 111_320, lng: east(300).lng };
    expect(routeProgress(index, near).onRoute).toBe(true);
  });

  it("est à zéro à l'arrivée", () => {
    const p = routeProgress(index, north(1000));
    expect(p.remainingMeters).toBeLessThan(2);
  });
});

describe("glideAlongRoute", () => {
  const index = indexRoute({ path: L_PATH, distanceMeters: 0 })!;

  it("suit le virage au lieu de couper en ligne droite", () => {
    // De 800 m (avant le coin) à 1200 m (après) : le milieu est AU coin.
    const mid = glideAlongRoute(index, 800, 1200, 0.5);
    expect(distanceMeters(mid.position, corner)).toBeLessThan(2);
    // La corde droite passerait à ~70 m du coin.
    const chord = {
      lat: (east(800).lat + north(200).lat) / 2,
      lng: (east(800).lng + north(200).lng) / 2,
    };
    expect(distanceMeters(mid.position, chord)).toBeGreaterThan(50);
  });

  it("prend le cap du tronçon parcouru", () => {
    const before = glideAlongRoute(index, 100, 500, 0.5);
    expect(before.bearingDeg).toBeGreaterThan(80);
    expect(before.bearingDeg).toBeLessThan(100);
    const after = glideAlongRoute(index, 1100, 1500, 0.5);
    expect(after.bearingDeg < 5 || after.bearingDeg > 355).toBe(true);
  });

  it("borne t à [0, 1]", () => {
    const start = glideAlongRoute(index, 200, 600, -3);
    const end = glideAlongRoute(index, 200, 600, 9);
    expect(distanceMeters(start.position, east(200))).toBeLessThan(2);
    expect(distanceMeters(end.position, east(600))).toBeLessThan(2);
  });
});

describe("advanceSpeed", () => {
  const T0 = 1_760_000_000_000;
  const at = (mAlongEast: number, secs: number) => ({
    ...east(mAlongEast),
    ts: T0 + secs * 1000,
  });

  const feed = (samples: ReturnType<typeof at>[]): SpeedState =>
    samples.reduce(advanceSpeed, INITIAL_SPEED);

  it("ne donne rien tant qu'il n'y a qu'une position", () => {
    expect(feed([at(0, 0)]).mps).toBeNull();
    expect(speedKmh(feed([at(0, 0)]).mps)).toBeNull();
  });

  it("calcule la vitesse entre deux positions (10 m/s = 36 km/h)", () => {
    const s = feed([at(0, 0), at(20, 2)]);
    expect(s.mps).toBeCloseTo(10, 1);
    expect(speedKmh(s.mps)).toBe(36);
  });

  it("lisse au lieu de suivre chaque à-coup", () => {
    const steady = feed([at(0, 0), at(20, 2), at(40, 4), at(60, 6)]);
    const spiky = advanceSpeed(steady, at(120, 8)); // 30 m/s ponctuel
    expect(spiky.mps!).toBeGreaterThan(10);
    expect(spiky.mps!).toBeLessThan(20);
  });

  it("ignore un saut de GPS à plus de 200 km/h", () => {
    const steady = feed([at(0, 0), at(20, 2)]);
    const glitch = advanceSpeed(steady, at(5000, 4));
    expect(glitch.mps).toBeCloseTo(steady.mps!, 5);
  });

  it("affiche 0 à l'arrêt, pas du bruit de GPS", () => {
    const s = feed([at(0, 0), at(1, 3)]);
    expect(speedKmh(s.mps)).toBe(0);
  });

  it("ignore les mesures trop rapprochées dans le temps", () => {
    const s = feed([at(0, 0), at(20, 2)]);
    expect(advanceSpeed(s, at(21, 2.1))).toBe(s);
  });

  it("repart de zéro après un trou de plus de 30 s", () => {
    const s = feed([at(0, 0), at(20, 2)]);
    const after = advanceSpeed(s, at(900, 90));
    expect(after.mps).toBeNull();
    expect(advanceSpeed(after, at(920, 92)).mps).toBeCloseTo(10, 1);
  });

  it("accepte un horodatage en secondes comme en millisecondes", () => {
    expect(tsToMs(1_760_000_000)).toBe(1_760_000_000_000);
    expect(tsToMs(1_760_000_000_000)).toBe(1_760_000_000_000);
    const a = { ...east(0), ts: 1_760_000_000 };
    const b = { ...east(20), ts: 1_760_000_002 };
    expect(advanceSpeed(advanceSpeed(INITIAL_SPEED, a), b).mps).toBeCloseTo(10, 1);
  });

  it("préfère la vitesse mesurée par le GPS à celle déduite des positions", () => {
    // Positions identiques (feu rouge GPS gelé) mais le capteur annonce 8 m/s.
    const first = advanceSpeed(INITIAL_SPEED, { ...at(0, 0), mps: 8 });
    expect(first.mps).toBe(8);
    const second = advanceSpeed(first, { ...at(0, 2), mps: 8 });
    expect(second.mps).toBeCloseTo(8, 5);
    expect(speedKmh(second.mps)).toBe(29);
  });

  it("ignore une vitesse GPS négative (inconnue) ou impossible", () => {
    const base = feed([at(0, 0), at(20, 2)]);
    const negative = advanceSpeed(base, { ...at(40, 4), mps: -1 });
    expect(negative.mps).toBeCloseTo(10, 1); // retombe sur la déduction
    const absurd = advanceSpeed(base, { ...at(40, 4), mps: 400 });
    expect(absurd.mps).toBeCloseTo(10, 1);
  });

  it("ignore une position non numérique", () => {
    const s = feed([at(0, 0)]);
    expect(advanceSpeed(s, { lat: NaN, lng: 11.5, ts: T0 + 5000 })).toBe(s);
  });
});

describe("remainingSeconds", () => {
  const base = { remainingSec: 600, remainingMeters: 4000, fetchedAtMs: 1_000_000 };

  it("baisse avec l'horloge quand il n'y a pas de tracé", () => {
    expect(remainingSeconds(base, 1_000_000)).toBe(600);
    expect(remainingSeconds(base, 1_000_000 + 90_000)).toBe(510);
    expect(remainingSeconds(base, 1_000_000 + 900_000)).toBe(0);
  });

  it("suit l'avancement quand le livreur avance plus vite que prévu", () => {
    // La moitié du chemin est faite en 60 s : il reste environ la moitié du temps.
    expect(remainingSeconds(base, 1_060_000, 2000)).toBeCloseTo(300, 5);
  });

  it("tient quand le livreur est coincé, sans repartir à la hausse", () => {
    expect(remainingSeconds(base, 1_060_000, 4000)).toBe(600);
    // un tracé légèrement plus long après un recalcul ne dépasse pas la relève
    expect(remainingSeconds(base, 1_060_000, 4500)).toBe(600);
  });

  it("retombe sur l'horloge si la longueur de référence manque", () => {
    const noLength = { ...base, remainingMeters: 0 };
    expect(remainingSeconds(noLength, 1_030_000, 2000)).toBe(570);
  });
});

describe("formatCountdown / arrivalClock", () => {
  it("formate en minutes, avec les cas limites", () => {
    expect(formatCountdown(15)).toBe("Arrivée imminente");
    expect(formatCountdown(45)).toBe("Moins d'1 min");
    expect(formatCountdown(60)).toBe("Moins d'1 min");
    expect(formatCountdown(61)).toBe("2 min");
    expect(formatCountdown(780)).toBe("13 min");
    expect(formatCountdown(3900)).toBe("1 h 05");
    expect(formatCountdown(-1)).toBe("");
    expect(formatCountdown(NaN)).toBe("");
  });

  it("donne l'heure d'arrivée locale sur 24 h", () => {
    const now = new Date(2026, 11, 16, 14, 20, 0).getTime();
    expect(arrivalClock(now, 12 * 60)).toBe("14:32");
    expect(arrivalClock(now, -50)).toBe("14:20");
    const late = new Date(2026, 11, 16, 23, 55, 0).getTime();
    expect(arrivalClock(late, 10 * 60)).toBe("00:05");
  });

  it("se lit avec le décompte : « 8 min » donne toujours maintenant + 8 minutes", () => {
    const at = (s: number) => new Date(2026, 11, 16, 14, 0, s).getTime();
    // 479,9 s restantes à 14:00:00 et 480 s à 14:00:45 : même libellé, même heure.
    expect(formatCountdown(479.9)).toBe("8 min");
    expect(arrivalClock(at(0), 479.9)).toBe("14:08");
    expect(arrivalClock(at(45), 480)).toBe("14:08");
  });
});

describe("planRouteGlide", () => {
  const index = indexRoute({ path: L_PATH, distanceMeters: 0 })!;

  it("planifie un glissement le long de la route, virage compris", () => {
    const plan = planRouteGlide(index, east(800), north(200))!;
    expect(plan).not.toBeNull();
    // 3 m de tolérance : l'assistant east() n'utilise pas exactement la même projection.
    expect(Math.abs(plan.fromAlong - 800)).toBeLessThan(3);
    expect(Math.abs(plan.toAlong - 1200)).toBeLessThan(3);
    // Le milieu du trajet passe par le coin, pas par la corde.
    const mid = glideAlongRoute(index, plan.fromAlong, plan.toAlong, 0.5);
    expect(distanceMeters(mid.position, corner)).toBeLessThan(3);
  });

  it("garde l'écart de départ pour que le marqueur ne saute pas vers la route", () => {
    const side = { lat: east(500).lat + 20 / 111_320, lng: east(500).lng };
    const plan = planRouteGlide(index, side, east(700))!;
    expect(plan.offset.lat).toBeCloseTo(20 / 111_320, 6);
    expect(Math.abs(plan.offset.lng)).toBeLessThan(1e-6);
  });

  it("renvoie null hors route : retour au trait droit", () => {
    const off = { lat: ORIGIN.lat + 0.01, lng: ORIGIN.lng + 0.01 };
    expect(planRouteGlide(index, off, east(300))).toBeNull();
    expect(planRouteGlide(index, east(300), off)).toBeNull();
  });

  it("renvoie null pour un saut trop grand", () => {
    expect(planRouteGlide(index, east(50), north(900), null, 800)).toBeNull();
    expect(planRouteGlide(index, east(50), north(900), null, 5000)).not.toBeNull();
  });

  it("reste monotone d'un plan au suivant", () => {
    const first = planRouteGlide(index, east(100), east(400))!;
    const second = planRouteGlide(index, east(380), east(700), first.end)!;
    expect(second.fromAlong).toBeGreaterThanOrEqual(first.toAlong - 120);
    expect(second.toAlong).toBeGreaterThan(first.toAlong);
    // Un GPS qui recule ne fait pas reculer la progression au-delà de la tolérance de retard.
    const back = planRouteGlide(index, east(690), east(650), second.end)!;
    expect(back.toAlong).toBeGreaterThanOrEqual(back.fromAlong);
  });
});
