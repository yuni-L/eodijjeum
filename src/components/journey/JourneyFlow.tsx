"use client";

import { useEffect, useRef, useState } from "react";
import type { JourneyData, JourneyLeg, KakaoPlace } from "@/shared/journey";
import { PlacePicker } from "./PlacePicker";
import styles from "./JourneyFlow.module.css";

type TravelPlaces = { origin: KakaoPlace; returnTo: KakaoPlace };
type RouteState =
  | { kind: "idle" | "loading" | "error" }
  | { kind: "ready"; data: JourneyData };

const legMessages = {
  "same-point": "같은 장소예요. 이동이 필요 없어요.",
  "no-route": "조회된 대중교통 경로가 없어요.",
  quota: "경로 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.",
  timeout: "경로 조회 시간이 길어졌어요. 다시 시도해 주세요.",
  configuration: "지금은 경로를 조회할 수 없어요.",
  "upstream-error": "경로를 가져오지 못했어요. 다시 시도해 주세요.",
};

function RouteLeg({ title, leg }: { title: string; leg: JourneyLeg }) {
  return (
    <div className={styles.leg}>
      <h3>{title}</h3>
      {leg.kind === "ok" ? (
        <>
          <ul className={styles.routes} aria-label={`${title} 대안 경로`}>
            {leg.alternatives.map((route, index) => (
              <li key={index}>
                <strong>{Math.round(route.durationSeconds / 60)}분</strong>
                <span>환승 {route.transfers}회</span>
                <span>
                  {route.walking.kind === "known"
                    ? `도보 ${route.walking.meters.toLocaleString("ko-KR")}m`
                    : route.walking.kind === "no-walking-steps"
                      ? "도보 구간 정보 없음"
                      : "도보 거리 미제공"}
                </span>
              </li>
            ))}
          </ul>
          {leg.directionsUrl && (
            <a className={styles.link} href={leg.directionsUrl} target="_blank" rel="noreferrer">
              카카오맵에서 {title} 보기
            </a>
          )}
        </>
      ) : <p className={styles.hint}>{legMessages[leg.kind]}</p>}
    </div>
  );
}

function RouteSearch({ places, meeting, onMeetingChange }: {
  places: TravelPlaces;
  meeting: KakaoPlace | null;
  onMeetingChange: (place: KakaoPlace | null) => void;
}) {
  const [route, setRoute] = useState<RouteState>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    return () => pending.current?.abort();
  }, []);

  function updateMeeting(place: KakaoPlace | null) {
    pending.current?.abort();
    pending.current = null;
    onMeetingChange(place);
    setRoute({ kind: "idle" });
  }

  async function getRoutes() {
    if (!meeting || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setRoute({ kind: "loading" });
    try {
      const response = await fetch("/api/journeys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: places.origin.location,
          meeting: meeting.location,
          returnTo: places.returnTo.location,
        }),
        signal: request.signal,
      });
      if (!response.ok) throw new Error("경로 요청 실패");
      const data: JourneyData = await response.json();
      if (!request.signal.aborted) setRoute({ kind: "ready", data });
    } catch {
      if (!request.signal.aborted) setRoute({ kind: "error" });
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }

  return (
    <>
      <section className={styles.section} aria-labelledby="meeting-heading">
        <h2 ref={heading} id="meeting-heading" tabIndex={-1}>약속 장소</h2>
        <PlacePicker label="약속 장소" place={meeting} onChange={updateMeeting} />
        <button
          className={styles.primary}
          type="button"
          disabled={!meeting || route.kind === "loading"}
          onClick={getRoutes}
        >
          오가는 길 조회
        </button>
        <div role="status" className={styles.hint}>
          {route.kind === "loading" && "가는 길과 돌아오는 길을 찾고 있어요."}
          {route.kind === "error" && "경로를 조회할 수 없어요. 다시 시도해 주세요."}
          {route.kind === "ready" && "경로 조회를 마쳤어요."}
        </div>
      </section>
      {route.kind === "ready" && (
        <section className={styles.section} aria-labelledby="result-heading">
          <h2 id="result-heading">경로 결과</h2>
          <p className={styles.hint}>조회 시점 기준 예상 시간이에요.</p>
          <RouteLeg title="가는 길" leg={route.data.outbound} />
          <RouteLeg title="돌아오는 길" leg={route.data.returning} />
        </section>
      )}
    </>
  );
}

export function JourneyFlow() {
  const [origin, setOrigin] = useState<KakaoPlace | null>(null);
  const [returnTo, setReturnTo] = useState<KakaoPlace | null>(null);
  const [sameReturn, setSameReturn] = useState(true);
  const [confirmed, setConfirmed] = useState<TravelPlaces | null>(null);
  const [meeting, setMeeting] = useState<KakaoPlace | null>(null);
  const destination = sameReturn ? origin : returnTo;
  const originHeading = useRef<HTMLHeadingElement>(null);

  function changePlaces() {
    setConfirmed(null);
    originHeading.current?.focus();
  }

  return (
    <>
      <h1 className={styles.title}>오가는 길 조회</h1>
      <section className={styles.section} aria-labelledby="travel-heading">
        <h2 ref={originHeading} id="travel-heading" tabIndex={-1}>나의 이동 장소</h2>
        {confirmed ? (
          <>
            <dl className={styles.summary}>
              <div><dt>출발 장소</dt><dd>{confirmed.origin.name}</dd></div>
              <div><dt>귀가 장소</dt><dd>{confirmed.returnTo.name}</dd></div>
            </dl>
            <button className={styles.secondary} type="button" onClick={changePlaces}>
              이동 장소 수정
            </button>
          </>
        ) : (
          <>
            <PlacePicker label="출발 장소" place={origin} onChange={setOrigin} />
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={sameReturn}
                onChange={(event) => setSameReturn(event.target.checked)}
              />
              출발한 곳으로 돌아와요
            </label>
            {!sameReturn && (
              <PlacePicker label="귀가 장소" place={returnTo} onChange={setReturnTo} />
            )}
            <button
              className={styles.primary}
              type="button"
              disabled={!origin || !destination}
              onClick={() => {
                if (origin && destination) setConfirmed({ origin, returnTo: destination });
              }}
            >
              이동 장소 확정
            </button>
          </>
        )}
      </section>
      {confirmed && (
        <RouteSearch places={confirmed} meeting={meeting} onMeetingChange={setMeeting} />
      )}
    </>
  );
}
