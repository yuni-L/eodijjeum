"use client";

import { useEffect, useRef, useState } from "react";
import type { JourneyData, KakaoPlace } from "@/shared/journey";
import { JourneyComparison } from "./JourneyComparison";
import { PlacePicker } from "./PlacePicker";
import styles from "./JourneyFlow.module.css";
import { withBasePath } from "@/shared/base-path";

type TravelPlaces = { origin: KakaoPlace; returnTo: KakaoPlace };
type RouteState =
  | { kind: "idle" | "loading" | "error" }
  | { kind: "ready"; data: JourneyData };

function RouteSearch({ places, meeting, onMeetingChange }: {
  places: TravelPlaces;
  meeting: KakaoPlace | null;
  onMeetingChange: (place: KakaoPlace | null) => void;
}) {
  const [route, setRoute] = useState<RouteState>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const comparisonHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
    return () => pending.current?.abort();
  }, []);

  useEffect(() => {
    if (route.kind === "ready") comparisonHeading.current?.focus();
  }, [route.kind]);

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
      const response = await fetch(withBasePath("/api/journeys"), {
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
      {route.kind === "ready" && meeting && (
        <section className={styles.section} aria-labelledby="result-heading">
          <div>
            <h2 ref={comparisonHeading} id="result-heading" tabIndex={-1}>경로 비교</h2>
            <p className={styles.hint}>조회 시점의 예상 시간이에요.</p>
          </div>
          <JourneyComparison
            data={route.data}
            origin={places.origin.name}
            meeting={meeting.name}
            returnTo={places.returnTo.name}
          />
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
