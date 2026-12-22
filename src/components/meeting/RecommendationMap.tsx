import { useEffect, useMemo, useRef, useState } from "react";
import { loadMaps, type MapOverlay } from "@/components/journey/kakao-maps";
import type { Coordinates } from "@/shared/journey";
import type { RecommendedCandidate } from "@/shared/recommendation";
import type { SharedParticipant } from "@/shared/share";
import styles from "./RecommendationMap.module.css";
import { OverviewTileMap, type MapOrigin } from "./OverviewTileMap";
type CandidatePin = {
  id: string;
  overlay: MapOverlay & { setZIndex(index: number): void };
  label: HTMLElement;
};

function mapLabel(name: string, kind: "origin" | "candidate") {
  const label = document.createElement("span");
  label.className = `${styles.label} ${styles[kind]}`;
  label.title = name;
  const text = document.createElement("span");
  text.className = styles.labelText;
  text.textContent = name;
  label.append(text);
  if (kind === "candidate") {
    const badge = document.createElement("small");
    badge.className = styles.selectedBadge;
    badge.textContent = "선택";
    label.append(badge);
  }
  return label;
}

function MapCanvas({ origins, candidates, selectedId, apiKey }: {
  origins: readonly MapOrigin[];
  candidates: readonly RecommendedCandidate[];
  selectedId: string;
  apiKey: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [pins, setPins] = useState<readonly CandidatePin[]>([]);
  const [failure, setFailure] = useState<{ origins: typeof origins; candidates: typeof candidates } | null>(null);
  const failed = failure?.origins === origins && failure.candidates === candidates;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let active = true;
    let resize: ResizeObserver | undefined;
    const overlays: MapOverlay[] = [];
    void loadMaps(apiKey).then((maps) => {
      if (!active) return;
      const toLatLng = ({ lat, lng }: Coordinates) => new maps.LatLng(lat, lng);
      const map = new maps.Map(element, { center: toLatLng(candidates[0].location), level: 5 });
      map.setDraggable(false);
      map.setZoomable(false);
      const bounds = new maps.LatLngBounds();
      const distinctPoints = new Set<string>();
      const pointKey = ({ lat, lng }: Coordinates) => `${lat}:${lng}`;

      function showPin(location: Coordinates, label: HTMLElement, yAnchor: number) {
        const position = toLatLng(location);
        distinctPoints.add(pointKey(location));
        bounds.extend(position);
        const overlay = new maps.CustomOverlay({ map, position, content: label, yAnchor });
        overlays.push(overlay);
        return overlay;
      }

      for (const { location, name } of origins) {
        showPin(location, mapLabel(name, "origin"), 0);
      }
      const nextPins = candidates.map(({ id, name, location }) => {
        const label = mapLabel(name, "candidate");
        return { id, label, overlay: showPin(location, label, 1) };
      });
      const fit = () => {
        if (distinctPoints.size > 1) map.setBounds(bounds, 36, 68, 36, 68);
      };
      fit();
      setPins(nextPins);
      setFailure(null);
      let width = element.clientWidth;
      resize = new ResizeObserver(() => {
        if (element.clientWidth === width) return;
        width = element.clientWidth;
        map.relayout();
        fit();
      });
      resize.observe(element);
    }).catch(() => { if (active) setFailure({ origins, candidates }); });

    return () => {
      active = false;
      resize?.disconnect();
      overlays.forEach((overlay) => overlay.setMap(null));
      element.replaceChildren();
    };
  }, [apiKey, origins, candidates]);

  useEffect(() => {
    for (const { id, label, overlay } of pins) {
      const selected = id === selectedId;
      label.toggleAttribute("data-selected", selected);
      overlay.setZIndex(selected ? 3 : 1);
    }
  }, [pins, selectedId]);

  return (
    <>
      <div ref={container} className={styles.canvas} hidden={failed} role="img" aria-label="참여자 출발지와 약속 장소 지도" />
      {failed && <OverviewTileMap origins={origins} candidates={candidates} selectedId={selectedId} />}
    </>
  );
}

export function RecommendationMap({ participants, candidates, selectedId }: {
  participants: readonly SharedParticipant[];
  candidates: readonly RecommendedCandidate[];
  selectedId: string;
}) {
  const origins = useMemo(() => {
    const byLocation = new Map<string, MapOrigin>();
    for (const participant of participants) {
      if (participant.kind !== "direct") continue;
      const { name, origin: { location } } = participant;
      const key = `${location.lat}:${location.lng}`;
      const previous = byLocation.get(key);
      byLocation.set(key, { location, name: previous ? `${previous.name}, ${name}` : name });
    }
    return [...byLocation.values()];
  }, [participants]);
  const selected = candidates.find(({ id }) => id === selectedId);
  const apiKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
  if (origins.length === 0 || !selected) return null;

  const hiddenCount = participants.filter(({ kind }) => kind === "link").length;
  return (
    <section className={styles.map} aria-labelledby="recommendation-map-title">
      <h2 id="recommendation-map-title">출발지와 약속 장소</h2>
      {apiKey ? <MapCanvas origins={origins} candidates={candidates} selectedId={selectedId} apiKey={apiKey} />
        : <OverviewTileMap origins={origins} candidates={candidates} selectedId={selectedId} />}
      <p className={styles.caption}>
        선택한 장소 <strong>{selected.name}</strong>
        {hiddenCount > 0 && ` · 링크 참여자 ${hiddenCount}명의 출발지는 비공개예요.`}
      </p>
    </section>
  );
}
