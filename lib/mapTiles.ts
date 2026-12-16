import { useEffect, useState } from "react";
import { fetchConfig } from "@/lib/api/config";

export const DEFAULT_TILE_TEMPLATE =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const DEFAULT_TILE_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)";

export type MapPoint = { lat: number; lng: number };

export type CourierMapPoint = MapPoint & { heading?: number; ts?: number };

export type CourierMapProps = {
  courier?: CourierMapPoint | null;
  destination?: MapPoint | null;
  /** `dark` darkens the raster tiles for night-themed screens. */
  tone?: "light" | "dark";
  /** Changing it clears the courier trail (order or mission id). */
  trailKey?: string;
  /** Hide the courier outside live tracking states. Defaults to true. */
  showCourier?: boolean;
  /** Extra camera padding for overlays drawn above or below the map. */
  insets?: { top?: number; bottom?: number };
  /** Planned route from the backend, drawn as a solid line. */
  routePath?: MapPoint[] | null;
  /**
   * Draw a dashed straight line to the destination when no route is given.
   * Courier guidance turns this off: a straight line is not a route.
   * Defaults to true for the customer tracking map, which has no route.
   */
  straightFallback?: boolean;
  /**
   * Turn-by-turn camera: tilted, heading-up, vehicle in the lower part of the
   * screen. Off for the customer tracking map.
   */
  navigationMode?: boolean;
};

export type MapTiles = { template: string; attribution: string };

let cachedTiles: MapTiles | null = null;

export function usablePoint(point?: MapPoint | null): point is MapPoint {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng);
}

export function useMapTiles(): MapTiles {
  const [tiles, setTiles] = useState<MapTiles>({
    template: cachedTiles?.template ?? DEFAULT_TILE_TEMPLATE,
    attribution: cachedTiles?.attribution ?? DEFAULT_TILE_ATTRIBUTION,
  });

  useEffect(() => {
    if (cachedTiles) return;
    let cancelled = false;
    void fetchConfig()
      .then((config) => {
        const next = {
          template: config.map?.tile_template?.trim() || DEFAULT_TILE_TEMPLATE,
          attribution:
            config.map?.attribution?.trim() || DEFAULT_TILE_ATTRIBUTION,
        };
        cachedTiles = next;
        if (!cancelled) setTiles(next);
      })
      .catch(() => {
        cachedTiles = {
          template: DEFAULT_TILE_TEMPLATE,
          attribution: DEFAULT_TILE_ATTRIBUTION,
        };
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return tiles;
}
