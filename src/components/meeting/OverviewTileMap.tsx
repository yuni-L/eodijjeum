import { useEffect, useRef, useState } from "react";
import type { Coordinates } from "@/shared/journey";
import type { RecommendedCandidate } from "@/shared/recommendation";
import styles from "./RecommendationMap.module.css";

export type MapOrigin = { name: string; location: Coordinates };

const tileSize = 256;
const horizontalPadding = 28;
const verticalPadding = 18;
const labelHeight = 21;
const labelOffsets = [
  [0, 0], [0, -26], [0, 26], [-42, 0], [42, 0],
  [-42, -26], [42, -26], [-42, 26], [42, 26],
  [0, -52], [0, 52], [-84, 0], [84, 0],
] as const;

function worldPoint({ lat, lng }: Coordinates) {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180;
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 };
}

function layoutMap(origins: readonly MapOrigin[], candidates: readonly RecommendedCandidate[], width: number, height: number) {
  const points = [...origins, ...candidates].map(({ location }) => worldPoint(location));
  const west = Math.min(...points.map(({ x }) => x));
  const east = Math.max(...points.map(({ x }) => x));
  const north = Math.min(...points.map(({ y }) => y));
  const south = Math.max(...points.map(({ y }) => y));
  const horizontalScale = Math.max(1, width - 2 * horizontalPadding) / (east - west);
  const verticalScale = Math.max(1, height - 2 * verticalPadding) / (south - north);
  const zoom = Math.max(0, Math.min(16, Math.floor(Math.log2(Math.min(horizontalScale, verticalScale) / tileSize))));
  const pixelScale = tileSize * 2 ** zoom;
  const left = (west + east) * pixelScale / 2 - width / 2;
  const top = (north + south) * pixelScale / 2 - height / 2;
  const tiles = [];

  for (let y = Math.floor(top / tileSize); y < Math.ceil((top + height) / tileSize); y++) {
    if (y < 0 || y >= 2 ** zoom) continue;
    for (let x = Math.floor(left / tileSize); x < Math.ceil((left + width) / tileSize); x++) {
      const column = (x + 2 ** zoom) % (2 ** zoom);
      tiles.push({ key: `${zoom}/${x}/${y}`, path: `${zoom}/${column}/${y}.png`, left: x * tileSize - left, top: y * tileSize - top });
    }
  }

  const occupied: { left: number; top: number; width: number; height: number }[] = points.map(({ x, y }) => ({
    left: x * pixelScale - left - 4,
    top: y * pixelScale - top - 4,
    width: 8,
    height: 8,
  }));
  const markers = [
    ...candidates.map(({ id, name, location }) => ({ id, name, location, candidate: true })),
    ...origins.map(({ name, location }) => ({ id: `${location.lat}:${location.lng}`, name, location, candidate: false })),
  ].map(({ id, name, location, candidate }) => {
    const point = worldPoint(location);
    const x = point.x * pixelScale - left;
    const y = point.y * pixelScale - top;
    const labelWidth = Math.min(130, name.length * 11 + (candidate ? 35 : 12));
    const preferredTop = y + (candidate ? -labelHeight - 7 : 7);
    const placements = labelOffsets.map(([dx, dy]) => ({
      left: Math.max(3, Math.min(width - labelWidth - 3, x - labelWidth / 2 + dx)),
      top: Math.max(3, Math.min(height - labelHeight - 17, preferredTop + dy)),
      width: labelWidth,
    }));
    const label = placements.find((place) => occupied.every((other) => (
      place.left + place.width + 2 <= other.left || other.left + other.width + 2 <= place.left
      || place.top + labelHeight + 2 <= other.top || other.top + other.height + 2 <= place.top
    ))) ?? placements[0];
    occupied.push({ ...label, height: labelHeight });
    const dx = label.left + label.width / 2 - x;
    const dy = label.top + labelHeight / 2 - y;
    return { id, name, candidate, x, y, label, line: { width: Math.hypot(dx, dy), rotate: `${Math.atan2(dy, dx)}rad` } };
  });
  return { tiles, markers };
}

export function OverviewTileMap({ origins, candidates, selectedId }: {
  origins: readonly MapOrigin[];
  candidates: readonly RecommendedCandidate[];
  selectedId: string;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [failedTiles, setFailedTiles] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    resize.observe(element);
    return () => resize.disconnect();
  }, []);

  const layout = size && layoutMap(origins, candidates, size.width, size.height);
  const tilesUnavailable = layout?.tiles.some(({ key }) => failedTiles.has(key));

  return (
    <>
      <div className={styles.tileMap}>
        <div ref={canvas} className={`${styles.canvas} ${styles.tileCanvas}`} role="img" aria-label="참여자 출발지와 약속 장소 지도">
          {layout?.tiles.map(({ key, path, left, top }) => (
            // eslint-disable-next-line @next/next/no-img-element -- 타일은 브라우저에서 지도 제공자의 원본·캐시 헤더를 받는다.
            <img key={key} className={styles.tile} alt="" draggable={false} hidden={failedTiles.has(key)} referrerPolicy="origin" width={tileSize} height={tileSize}
              src={`https://tile.openstreetmap.org/${path}`} style={{ left, top }}
              onError={() => setFailedTiles((current) => new Set(current).add(key))} />
          ))}
          {layout?.markers.map(({ id, name, candidate, x, y, label, line }) => (
            <div key={id} className={candidate ? styles.tileCandidate : styles.tileOrigin}>
              <span className={styles.tileLine} style={{ left: x, top: y, ...line }} />
              <span className={styles.tileDot} style={{ left: x, top: y }} />
              <span className={`${styles.label} ${styles.tileLabel}`} title={name} style={label} data-selected={id === selectedId ? "" : undefined}>
                <span className={styles.labelText}>{name}</span>
                {candidate && <small className={styles.selectedBadge}>선택</small>}
              </span>
            </div>
          ))}
        </div>
        <a className={styles.attribution} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
      </div>
      {tilesUnavailable && <p className={styles.caption} role="status">지도 배경 일부를 불러오지 못했어요.</p>}
    </>
  );
}
