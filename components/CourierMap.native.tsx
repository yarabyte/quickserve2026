import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from "@maplibre/maplibre-react-native";
import type { Feature, FeatureCollection } from "geojson";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CourierPin } from "@/components/map/CourierPin";
import { PulsingDropoff } from "@/components/map/PulsingDropoff";
import { RecenterButton } from "@/components/map/RecenterButton";
import { distanceMeters, type LatLng } from "@/lib/map/geo";
import { useRouteIndex, useTrimmedRoute } from "@/lib/map/useRouteIndex";
import { useSmoothCourier } from "@/lib/map/useSmoothCourier";
import { useTrail } from "@/lib/map/useTrail";
import { type CourierMapProps, usablePoint as usable } from "@/lib/mapTiles";
import { colors } from "@/lib/design/tokens";

const BRAND = "#EE5A24";
const LIGHT_BACKGROUND = "#E8E2D6";
const DARK_BACKGROUND = colors.nightCardAlt;
const SIDE_PADDING = 48;
const DEFAULT_TOP_PADDING = 110;
const DEFAULT_BOTTOM_PADDING = 80;
const CLOSE_POINTS_M = 150;
const FIT_DURATION_MS = 800;
const FOLLOW_THROTTLE_MS = 400;
const NAV_ZOOM = 17;
const NAV_PITCH = 50;
/** Extra top padding pushes the vehicle towards the lower part of the screen. */
const NAV_TOP_PADDING_EXTRA = 170;
/** Below this move the heading is noise (parked, red light): keep the last bearing. */
const NAV_BEARING_MIN_MOVE_M = 8;

// OpenFreeMap: free vector tiles, commercial use allowed, no API key.
const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};
const MAP_ATTRIBUTION = "OpenFreeMap © OpenMapTiles · Données © OpenStreetMap";

const EMPTY: FeatureCollection = { type: "FeatureCollection", features: [] };

function line(points: LatLng[]): Feature {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: points.map((p) => [p.lng, p.lat]),
    },
  };
}

export function CourierMap({
  courier,
  destination,
  tone = "light",
  trailKey,
  showCourier = true,
  insets,
  routePath,
  straightFallback = true,
  navigationMode = false,
}: CourierMapProps) {
  const dark = tone === "dark";
  const cameraRef = useRef<CameraRef>(null);
  const ready = useRef(false);
  const lastFollowAt = useRef(0);
  const lastBearing = useRef<{ bearing: number; at: LatLng } | null>(null);
  const [following, setFollowing] = useState(true);

  const target = showCourier && usable(courier) ? courier : null;
  const there = usable(destination) ? destination : null;
  // With a planned route the marker rides the road and the part already driven fades.
  const routeIndex = useRouteIndex(routePath);
  const smooth = useSmoothCourier(target, routeIndex);
  const drawnRoute = useTrimmedRoute(routeIndex, smooth?.position ?? null);
  const trail = useTrail(target, trailKey);

  const mapStyle = dark ? MAP_STYLES.dark : MAP_STYLES.light;

  const padding = useMemo(
    () => ({
      top: insets?.top ?? DEFAULT_TOP_PADDING,
      bottom: insets?.bottom ?? DEFAULT_BOTTOM_PADDING,
      left: SIDE_PADDING,
      right: SIDE_PADDING,
    }),
    [insets?.top, insets?.bottom]
  );

  const anchor = target ?? there;
  const initialViewState = useMemo(
    () =>
      anchor
        ? { center: [anchor.lng, anchor.lat] as [number, number], zoom: 15 }
        : undefined,
    // Only the first render matters for the initial view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const navigationCamera = useCallback(
    (duration: number) => {
      const camera = cameraRef.current;
      if (!camera || !ready.current || !smooth) return;
      const previous = lastBearing.current;
      if (!previous || distanceMeters(previous.at, smooth.position) > NAV_BEARING_MIN_MOVE_M) {
        lastBearing.current = { bearing: smooth.heading, at: smooth.position };
      }
      camera.easeTo({
        center: [smooth.position.lng, smooth.position.lat],
        zoom: NAV_ZOOM,
        pitch: NAV_PITCH,
        bearing: lastBearing.current?.bearing ?? smooth.heading,
        padding: { ...padding, top: padding.top + NAV_TOP_PADDING_EXTRA },
        duration,
      });
    },
    [padding, smooth?.position.lat, smooth?.position.lng, smooth?.heading]
  );

  const fit = useCallback(
    (center?: LatLng | null) => {
      const camera = cameraRef.current;
      if (!camera || !ready.current) return;
      if (navigationMode && smooth) {
        navigationCamera(FIT_DURATION_MS);
        return;
      }
      const a = center ?? smooth?.position ?? target ?? there;
      if (!a) return;
      const b = (smooth?.position ?? target) && there ? there : null;
      if (!b || distanceMeters(a, b) < CLOSE_POINTS_M) {
        camera.easeTo({
          center: [a.lng, a.lat],
          zoom: b ? 17 : 16,
          padding,
          duration: FIT_DURATION_MS,
        });
        return;
      }
      camera.fitBounds(
        [
          Math.min(a.lng, b.lng),
          Math.min(a.lat, b.lat),
          Math.max(a.lng, b.lng),
          Math.max(a.lat, b.lat),
        ],
        { padding, duration: FIT_DURATION_MS }
      );
    },
    [
      navigationMode,
      navigationCamera,
      padding,
      smooth?.position?.lat,
      smooth?.position?.lng,
      target?.lat,
      target?.lng,
      there?.lat,
      there?.lng,
    ]
  );

  const wasFollowing = useRef(false);
  useEffect(() => {
    if (!following) {
      wasFollowing.current = false;
      return;
    }
    if (navigationMode) {
      // The throttled follow effect below drives the camera. Reframing here
      // too would run a second animation on every position update.
      if (!wasFollowing.current) fit();
      wasFollowing.current = true;
      return;
    }
    fit();
  }, [following, fit, navigationMode]);

  // Continuous follow on the smoothed marker, throttled to avoid camera thrash.
  useEffect(() => {
    if (!following || !smooth) return;
    const now = Date.now();
    if (now - lastFollowAt.current < FOLLOW_THROTTLE_MS) return;
    lastFollowAt.current = now;
    if (navigationMode) {
      navigationCamera(FOLLOW_THROTTLE_MS);
      return;
    }
    const camera = cameraRef.current;
    if (!camera || !ready.current) return;
    camera.easeTo({
      center: [smooth.position.lng, smooth.position.lat],
      duration: FOLLOW_THROTTLE_MS,
      padding,
    });
  }, [
    following,
    navigationMode,
    navigationCamera,
    padding,
    smooth?.position.lat,
    smooth?.position.lng,
  ]);

  const trailShape = useMemo<FeatureCollection>(() => {
    if (!smooth) return EMPTY;
    const points = [...trail.slice(0, -1), smooth.position];
    return points.length > 1
      ? { type: "FeatureCollection", features: [line(points)] }
      : EMPTY;
  }, [trail, smooth]);

  const hasRoute = !!routePath && routePath.length >= 2;

  const routeShape = useMemo<FeatureCollection>(
    () =>
      hasRoute && drawnRoute && drawnRoute.length >= 2
        ? { type: "FeatureCollection", features: [line(drawnRoute)] }
        : EMPTY,
    [hasRoute, drawnRoute]
  );

  const remainingShape = useMemo<FeatureCollection>(
    () =>
      !hasRoute && straightFallback && smooth && there
        ? { type: "FeatureCollection", features: [line([smooth.position, there])] }
        : EMPTY,
    [hasRoute, straightFallback, smooth, there?.lat, there?.lng]
  );

  return (
    <View
      className="flex-1 overflow-hidden"
      style={{ backgroundColor: dark ? DARK_BACKGROUND : LIGHT_BACKGROUND }}
    >
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        attribution={false}
        logo={false}
        compass={false}
        touchRotate={false}
        touchPitch={false}
        onDidFinishLoadingMap={() => {
          ready.current = true;
          if (following) fit();
        }}
        onRegionWillChange={(event) => {
          if (event.nativeEvent.userInteraction) setFollowing(false);
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={initialViewState}
          minZoom={10}
          maxZoom={18}
        />
        <GeoJSONSource id="courier-map-route" data={routeShape}>
          <Layer
            id="courier-map-route-casing"
            type="line"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{
              "line-color": dark ? colors.nightBg : "#FFFFFF",
              "line-width": 10,
            }}
          />
          <Layer
            id="courier-map-route-line"
            type="line"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{
              "line-color": dark ? colors.cloud : "#0F4C5C",
              "line-width": 6,
            }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="courier-map-trail" data={trailShape}>
          <Layer
            id="courier-map-trail-casing"
            type="line"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": "#FFFFFF", "line-width": 9 }}
          />
          <Layer
            id="courier-map-trail-line"
            type="line"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": BRAND, "line-width": 5 }}
          />
        </GeoJSONSource>
        <GeoJSONSource id="courier-map-remaining" data={remainingShape}>
          <Layer
            id="courier-map-remaining-line"
            type="line"
            layout={{ "line-cap": "round" }}
            paint={{
              "line-color": dark ? colors.cloud : "#0F4C5C",
              "line-width": 3,
              "line-dasharray": [2, 1.6],
            }}
          />
        </GeoJSONSource>
        {there ? (
          <Marker id="courier-map-dropoff" lngLat={[there.lng, there.lat]} anchor="bottom">
            <PulsingDropoff color={dark ? "#17B877" : "#0F4C5C"} />
          </Marker>
        ) : null}
        {smooth ? (
          <Marker
            id="courier-map-courier"
            lngLat={[smooth.position.lng, smooth.position.lat]}
            anchor="center"
          >
            <CourierPin heading={smooth.heading} />
          </Marker>
        ) : null}
      </Map>
      {anchor ? (
        <RecenterButton
          following={following}
          tone={tone}
          bottom={(insets?.bottom ?? DEFAULT_BOTTOM_PADDING) - 20}
          onPress={() => {
            setFollowing(true);
            fit();
          }}
        />
      ) : null}
      <Text
        pointerEvents="none"
        className={`absolute bottom-8 left-3 right-24 text-[12px] font-semibold ${
          dark ? "text-white" : "text-ink"
        }`}
        style={dark ? styles.attributionDark : styles.attributionLight}
      >
        {MAP_ATTRIBUTION}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  attributionDark: {
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  attributionLight: {
    textShadowColor: "rgba(255,255,255,0.85)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
