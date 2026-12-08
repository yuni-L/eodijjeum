import { useEffect, useRef, useState } from "react";
import type { JourneyRoute } from "@/shared/journey";
import styles from "./JourneyComparison.module.css";

import { loadMaps, type LatLng, type MapOverlay } from "./kakao-maps";

function RouteMapCanvas({ segments, apiKey }: {
  segments: NonNullable<JourneyRoute["mapSegments"]>;
  apiKey: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = container.current;
    const center = segments.find((segment) => segment.points.length > 0)?.points[0];
    if (!element || !center) return;
    let active = true;
    const overlays: MapOverlay[] = [];
    void loadMaps(apiKey).then((maps) => {
      if (!active) return;
      const map = new maps.Map(element, { center: new maps.LatLng(center.lat, center.lng), level: 5 });
      const bounds = new maps.LatLngBounds();
      const theme = getComputedStyle(element);
      const colors = {
        WALKING: theme.getPropertyValue("--color-ink-muted").trim(),
        BUS: theme.getPropertyValue("--color-ink").trim(),
        SUBWAY: theme.getPropertyValue("--color-accent").trim(),
      };
      const points: LatLng[] = [];
      for (const segment of segments) {
        const path = segment.points.map(({ lat, lng }) => new maps.LatLng(lat, lng));
        path.forEach((point) => { bounds.extend(point); points.push(point); });
        if (path.length < 2) continue;
        overlays.push(new maps.Polyline({
          map, path, strokeWeight: 5, strokeColor: colors[segment.mode],
          strokeOpacity: 0.9, strokeStyle: segment.mode === "WALKING" ? "shortdash" : "solid",
        }));
      }
      overlays.push(new maps.Marker({ map, position: points[0] }));
      if (points.length > 1) {
        overlays.push(new maps.Marker({ map, position: points[points.length - 1] }));
        map.setBounds(bounds);
      }
    }).catch(() => { if (active) setFailed(true); });

    return () => {
      active = false;
      overlays.forEach((overlay) => overlay.setMap(null));
      element.replaceChildren();
    };
  }, [apiKey, segments]);

  return failed
    ? <p className={styles.guidance} role="status">지도를 불러오지 못했어요. 카카오맵 링크에서 확인할 수 있어요.</p>
    : <div ref={container} className={styles.mapCanvas} role="region" aria-label="대중교통 경로 지도" />;
}

export function JourneyMap({ segments }: { segments: JourneyRoute["mapSegments"] }) {
  const [open, setOpen] = useState(false);
  const apiKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
  if (!apiKey || !segments?.some((segment) => segment.points.length > 0)) return null;

  return (
    <div className={styles.inlineMap}>
      <button type="button" className={styles.mapAction} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "지도 접기" : "지도 보기"}
      </button>
      {open && <RouteMapCanvas segments={segments} apiKey={apiKey} />}
    </div>
  );
}
