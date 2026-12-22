import { useId, useState } from "react";
import type { JourneyAlternative, JourneyData, JourneyLeg, JourneyRoute, JourneyStep } from "@/shared/journey";
import { compareJourneyAlternatives } from "@/shared/route-comparison";
import { JourneyMap } from "./JourneyMap";
import styles from "./JourneyComparison.module.css";

const legMessages = {
  "same-point": "같은 장소예요. 이동이 필요 없어요.",
  "no-route": "조회된 대중교통 경로가 없어요.",
  quota: "경로 조회 한도에 도달했어요. 잠시 후 다시 시도해 주세요.",
  timeout: "경로 조회 시간이 길어졌어요. 다시 시도해 주세요.",
  configuration: "지금은 경로를 조회할 수 없어요.",
  "upstream-error": "경로를 가져오지 못했어요. 다시 시도해 주세요.",
};

function durationLabel(seconds: number) {
  const roundedSeconds = Math.round(seconds);
  const minutes = Math.floor(roundedSeconds / 60);
  const remainder = roundedSeconds % 60;
  if (!minutes) return `${remainder}초`;
  return remainder ? `${minutes}분 ${remainder}초` : `${minutes}분`;
}

function transferLabel(transfers: number) {
  return transfers === 0 ? "환승 없음" : `환승 ${transfers}회`;
}

function walkingLabel(walking: JourneyAlternative["walking"]) {
  switch (walking.kind) {
    case "known":
      return `도보 ${walking.meters.toLocaleString("ko-KR")}m`;
    case "no-walking-steps":
      return "도보 구간 정보 없음";
    case "missing":
      return "도보 거리 미제공";
  }
}

function RouteStep({ step }: { step: JourneyStep }) {
  const duration = step.durationSeconds === null ? null : durationLabel(step.durationSeconds);
  if (step.mode === "WALKING") {
    return (
      <li>
        <div className={styles.stepTitle}>
          <strong>도보</strong>
          {step.distanceMeters !== null && <span>{step.distanceMeters.toLocaleString("ko-KR")}m</span>}
          {duration && <span>{duration}</span>}
        </div>
      </li>
    );
  }

  return (
    <li>
      <div className={styles.stepTitle}>
        <strong>{step.mode === "BUS" ? "버스" : "지하철"} {step.vehicleNames.join(" · ")}</strong>
        {duration && <span>{duration}</span>}
      </div>
      {(step.boardAt || step.alightAt) && (
        <dl className={styles.stops}>
          {step.boardAt && <div><dt>승차</dt><dd>{step.boardAt}</dd></div>}
          {step.alightAt && <div><dt>하차</dt><dd>{step.alightAt}</dd></div>}
        </dl>
      )}
      {(!step.vehicleNames.length || !step.boardAt || !step.alightAt) && step.guidance && (
        <p className={styles.guidance}>{step.guidance}</p>
      )}
    </li>
  );
}

function DirectionResult({ id, title, from, to, leg, preferred, initiallyExpanded }: {
  id: string;
  title: string;
  from: string;
  to: string;
  leg: JourneyLeg;
  preferred?: JourneyRoute;
  initiallyExpanded?: boolean;
}) {
  const featured = leg.kind === "ok" ? compareJourneyAlternatives(leg.alternatives) : [];
  const [fastest, fewestTransfers] = featured;
  const options = preferred && !featured.some(({ route }) => route === preferred)
    ? [...featured, { route: preferred, fastest: false, fewestTransfers: false }]
    : featured;
  const [selected, setSelected] = useState<number | null>(initiallyExpanded && options.length
    ? (preferred ? options.findIndex(({ route }) => route === preferred) : 0) : null);
  const active = selected === null ? undefined : options[selected];
  const detailId = `${id}-details`;

  return (
    <section className={styles.direction} aria-labelledby={id}>
      <header className={styles.heading}>
        <h3 id={id}>{title}</h3>
        <p><span>{from}</span> <span aria-label="에서">→</span> <span>{to}</span></p>
      </header>
      {leg.kind !== "ok" && <p className={styles.message}>{legMessages[leg.kind]}</p>}
      {leg.kind === "ok" && (
        <>
          <ul className={styles.featured} aria-label={`${title} 기준별 경로`}>
            {options.map(({ route, fastest, fewestTransfers }, index) => (
              <li key={index}>
                <button
                  className={styles.routeButton}
                  type="button"
                  aria-expanded={selected === index}
                  aria-controls={detailId}
                  onClick={() => setSelected((current) => current === index ? null : index)}
                >
                  <span className={styles.routeLabel}>
                    {route === preferred ? "배려 경로" : leg.alternatives.length === 1 ? "조회된 경로"
                      : fastest && fewestTransfers ? "최단 시간 · 최소 환승"
                        : fastest ? "최단 시간" : "최소 환승"}
                  </span>
                  <strong className={styles.duration}>{durationLabel(route.durationSeconds)}</strong>
                  <span className={styles.transfers}>{transferLabel(route.transfers)}</span>
                  <span className={styles.walking}>{walkingLabel(route.walking)}</span>
                </button>
              </li>
            ))}
          </ul>
          {fastest && fewestTransfers && (
            <p className={styles.difference}>
              환승 {fastest.route.transfers - fewestTransfers.route.transfers}회 줄이면{" "}
              {durationLabel(fewestTransfers.route.durationSeconds - fastest.route.durationSeconds)} 더 걸려요.
            </p>
          )}
          {!active && <p className={styles.pickHint}>경로를 누르면 탑승 순서를 볼 수 있어요.</p>}
          <div id={detailId} className={styles.detail} hidden={!active}>
            {active && (
              <>
                <h4>이동 순서</h4>
                {active.route.steps.length > 0 ? (
                  <>
                    <ol className={styles.steps} aria-label={`${title} 이동 순서`}>
                      {active.route.steps.map((step, index) => <RouteStep key={index} step={step} />)}
                    </ol>
                    {!active.route.stepsComplete && (
                      <p className={styles.detailNote}>일부 구간 정보가 제공되지 않았어요.</p>
                    )}
                  </>
                ) : <p className={styles.guidance}>이 경로의 탑승 정보가 제공되지 않았어요.</p>}
                <JourneyMap key={selected} segments={active.route.mapSegments} />
              </>
            )}
          </div>
          {leg.directionsUrl && (
            <a className={styles.mapLink} href={leg.directionsUrl} target="_blank" rel="noreferrer">
              카카오맵에서 {title} 보기 <span aria-hidden="true">↗</span>
            </a>
          )}
        </>
      )}
    </section>
  );
}

export function JourneyComparison({ data, origin, meeting, returnTo, preferred, initiallyExpanded }: {
  data: JourneyData;
  origin: string;
  meeting: string;
  returnTo: string;
  preferred?: { outbound?: JourneyRoute; returning?: JourneyRoute };
  initiallyExpanded?: boolean;
}) {
  const id = useId();
  return (
    <div className={styles.comparison}>
      <DirectionResult id={`${id}-outbound`} title="가는 길" from={origin} to={meeting} leg={data.outbound} preferred={preferred?.outbound} initiallyExpanded={initiallyExpanded} />
      <DirectionResult id={`${id}-returning`} title="돌아오는 길" from={meeting} to={returnTo} leg={data.returning} preferred={preferred?.returning} initiallyExpanded={initiallyExpanded} />
    </div>
  );
}
