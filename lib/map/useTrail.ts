import { useEffect, useRef, useState } from "react";
import { distanceMeters, type LatLng } from "@/lib/map/geo";

const MAX_POINTS = 300;
const MIN_STEP_M = 5;

/** Received courier fixes (not the interpolated frames), reset whenever `key` changes. */
export function useTrail(point: LatLng | null, key?: string) {
  const [trail, setTrail] = useState<LatLng[]>([]);
  const keyRef = useRef(key);

  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    setTrail([]);
  }, [key]);

  const lat = point?.lat;
  const lng = point?.lng;

  useEffect(() => {
    if (lat == null || lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return;
    }
    setTrail((prev) => {
      const last = prev[prev.length - 1];
      const next = { lat, lng };
      if (last && distanceMeters(last, next) < MIN_STEP_M) return prev;
      const appended = [...prev, next];
      return appended.length > MAX_POINTS
        ? appended.slice(appended.length - MAX_POINTS)
        : appended;
    });
  }, [lat, lng]);

  return trail;
}
