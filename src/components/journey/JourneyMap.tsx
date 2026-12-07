import { useEffect, useRef, useState } from "react";
import type { JourneyRoute } from "@/shared/journey";
import styles from "./JourneyComparison.module.css";

type LatLng = object;
type Bounds = { extend(point: LatLng): void };
type MapView = { setBounds(bounds: Bounds): void };
type MapOverlay = { setMap(map: MapView | null): void };
type Maps = {
  load(ready: () => void): void;
  LatLng: new (lat: number, lng: number) => LatLng;
  LatLngBounds: new () => Bounds;
  Map: new (element: HTMLElement, options: { center: LatLng; level: number }) => MapView;
  Polyline: new (options: {
    map: MapView;
    path: LatLng[];
    strokeWeight: number;
    strokeColor: string;
    strokeOpacity: number;
    strokeStyle: string;
  }) => MapOverlay;
  Marker: new (options: { map: MapView; position: LatLng }) => MapOverlay;
};

let sdk: Promise<Maps> | undefined;

function loadMaps(key: string) {
  sdk ??= new Promise<Maps>((resolve, reject) => {
    const script = document.createElement("script");
    const src = new URL("https://dapi.kakao.com/v2/maps/sdk.js");
    src.searchParams.set("appkey", key);
    src.searchParams.set("autoload", "false");
    script.src = src.href;
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      sdk = undefined;
      reject(new Error("지도 SDK를 불러오지 못했어요."));
    };
    const timer = window.setTimeout(fail, 8000);
    script.onerror = fail;
    script.onload = () => {
      const maps = (window as Window & { kakao?: { maps?: Maps } }).kakao?.maps;
      if (typeof maps?.load !== "function") return fail();
      try {
        maps.load(() => { clearTimeout(timer); resolve(maps); });
      } catch {
        fail();
      }
    };
    document.head.append(script);
  });
  return sdk;
}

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
