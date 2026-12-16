import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { LayoutChangeEvent, StyleSheet, Text, View } from "react-native";
import Svg, { Line } from "react-native-svg";
import {
  type CourierMapProps,
  type MapPoint as Point,
  usablePoint as usable,
  useMapTiles,
} from "@/lib/mapTiles";

const TILE = 256;

function project(lat: number, lng: number, zoom: number) {
  const scale = TILE * 2 ** zoom;
  const x = ((lng + 180) / 360) * scale;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  const y =
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function zoomFor(a: Point, b: Point | null, width: number, height: number) {
  if (!b) return 15;
  for (let zoom = 16; zoom >= 3; zoom -= 1) {
    const p1 = project(a.lat, a.lng, zoom);
    const p2 = project(b.lat, b.lng, zoom);
    if (
      Math.abs(p1.x - p2.x) < width - 72 &&
      Math.abs(p1.y - p2.y) < height - 72
    ) {
      return zoom;
    }
  }
  return 3;
}

function tileUrl(template: string, zoom: number, x: number, y: number) {
  const n = 2 ** zoom;
  const wrappedX = ((x % n) + n) % n;
  return template
    .replaceAll("{z}", String(zoom))
    .replaceAll("{x}", String(wrappedX))
    .replaceAll("{y}", String(y));
}

export function CourierMap({
  courier,
  destination,
  tone = "light",
  showCourier = true,
  straightFallback = true,
}: CourierMapProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const tiles = useMapTiles();
  const dark = tone === "dark";

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };

  const frame = useMemo(() => {
    const here = showCourier && usable(courier) ? courier : null;
    const there = usable(destination) ? destination : null;
    const anchor = here ?? there;
    if (!anchor || size.width < 1 || size.height < 1) return null;
    const other = here && there && here !== there ? there : null;
    const zoom = zoomFor(anchor, other, size.width, size.height);
    const focus = other
      ? {
          lat: (anchor.lat + other.lat) / 2,
          lng: (anchor.lng + other.lng) / 2,
        }
      : anchor;
    const center = project(focus.lat, focus.lng, zoom);
    const originX = center.x - size.width / 2;
    const originY = center.y - size.height / 2;
    const x0 = Math.floor(originX / TILE);
    const y0 = Math.floor(originY / TILE);
    const x1 = Math.floor((originX + size.width) / TILE);
    const y1 = Math.floor((originY + size.height) / TILE);
    const cells: { key: string; url: string; left: number; top: number }[] = [];
    const maxY = 2 ** zoom;
    for (let x = x0; x <= x1; x += 1) {
      for (let y = y0; y <= y1; y += 1) {
        if (y < 0 || y >= maxY) continue;
        cells.push({
          key: `${zoom}/${x}/${y}`,
          url: tileUrl(tiles.template, zoom, x, y),
          left: x * TILE - originX,
          top: y * TILE - originY,
        });
      }
    }
    const pin = (point: Point) => {
      const projected = project(point.lat, point.lng, zoom);
      return { left: projected.x - originX, top: projected.y - originY };
    };
    return {
      cells,
      courier: here ? pin(here) : null,
      destination: there ? pin(there) : null,
    };
  }, [courier, destination, showCourier, size.height, size.width, tiles.template]);

  return (
    <View className="flex-1 overflow-hidden bg-night-cardAlt" onLayout={onLayout}>
      <View
        style={[
          StyleSheet.absoluteFill,
          dark ? { filter: "invert(1) hue-rotate(180deg)" } : null,
        ]}
      >
        {frame?.cells.map((cell) => (
          <Image
            key={cell.key}
            source={{ uri: cell.url }}
            style={{
              position: "absolute",
              left: cell.left,
              top: cell.top,
              width: TILE,
              height: TILE,
            }}
            contentFit="cover"
          />
        ))}
      </View>
      {straightFallback && frame?.courier && frame.destination ? (
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Line
            x1={frame.courier.left}
            y1={frame.courier.top}
            x2={frame.destination.left}
            y2={frame.destination.top}
            stroke="#EE5A24"
            strokeWidth={3}
          />
        </Svg>
      ) : null}
      {frame?.destination ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: frame.destination.left - 8,
            top: frame.destination.top - 8,
            height: 16,
            width: 16,
            borderRadius: 8,
            backgroundColor: "#EE5A24",
            borderWidth: 2,
            borderColor: "#fff",
          }}
        />
      ) : null}
      {frame?.courier ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: frame.courier.left - 9,
            top: frame.courier.top - 9,
            height: 18,
            width: 18,
            borderRadius: 9,
            backgroundColor: "#211C18",
            borderWidth: 3,
            borderColor: "#fff",
          }}
        />
      ) : null}
      <Text
        pointerEvents="none"
        className="absolute bottom-8 left-3 right-24 text-[12px] font-semibold text-white"
        style={styles.attribution}
      >
        {tiles.attribution}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  attribution: {
    textShadowColor: "rgba(0,0,0,0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
