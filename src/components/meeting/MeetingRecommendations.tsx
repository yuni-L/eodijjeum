import { useEffect, useMemo, useRef, useState } from "react";
import { JourneyComparison } from "@/components/journey/JourneyComparison";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import { RoundTripComparison } from "@/components/preview/RoundTripComparison";
import styles from "@/components/preview/RecommendationPreview.module.css";
import { travelModeLabel, type JourneyData, type JourneyLeg } from "@/shared/journey";
import { kakaoDirectionsUrl } from "@/shared/kakao-directions";
import type { MeetingInfo } from "@/shared/meeting";
import type { SharedParticipant } from "@/shared/share";
import type { CandidateRouteCheck, RecommendationResult, RecommendedCandidate } from "@/shared/recommendation";
import type { ExplanationResult } from "@/shared/recommendation-explanation";
import { chooseSmallCare, type CareItem, type PreferredRoutes } from "@/engine/small-care";
import { compareJourneyAlternatives } from "@/shared/route-comparison";
import local from "./MeetingRecommendations.module.css";
import { RecommendationExplanation } from "./RecommendationExplanation";
import { RecommendationMap } from "./RecommendationMap";

export type RecommendationState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; reason: "quota" | "timeout" | "unavailable" }
  | { kind: "ready"; result: RecommendationResult };

type Props = {
  meeting: MeetingInfo;
  participants: readonly SharedParticipant[];
  state: RecommendationState;
  onBack: () => void;
  onRetry: () => void;
  onEditParticipant: (id: string) => void;
};

function minutesLabel(seconds: number) {
  return seconds > 0 && seconds < 60 ? "1분 미만" : `${Math.round(seconds / 60)}분`;
}

function legSeconds(leg: JourneyLeg) {
  if (leg.kind === "same-point") return 0;
  return leg.kind === "ok" && leg.alternatives.length > 0
    ? Math.min(...leg.alternatives.map((route) => route.durationSeconds))
    : null;
}

function legTime(leg: JourneyLeg, adjusted?: number) {
  if (leg.kind === "same-point") return "이동 없음";
  const seconds = adjusted ?? legSeconds(leg);
  return seconds === null ? "—" : minutesLabel(seconds);
}

function estimatedDeparture(meetingTime: string, leg: JourneyLeg, adjusted?: number) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(meetingTime)) return null;
  const travelSeconds = adjusted ?? legSeconds(leg);
  if (travelSeconds === null) return null;
  const [hours, minutes] = meetingTime.split(":").map(Number);
  const minuteOfDay = hours * 60 + minutes - Math.ceil(travelSeconds / 60);
  const daysBefore = Math.max(0, -Math.floor(minuteOfDay / 1440));
  const normalized = ((minuteOfDay % 1440) + 1440) % 1440;
  const time = `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
  return `${daysBefore ? daysBefore === 1 ? "전날 " : `${daysBefore}일 전 ` : ""}${time}`;
}

function routeTotals(journey: JourneyData, preferred?: PreferredRoutes) {
  const outbound = journey.outbound.kind === "ok" ? preferred?.outbound ?? compareJourneyAlternatives(journey.outbound.alternatives)[0]?.route : undefined;
  const returning = journey.returning.kind === "ok" ? preferred?.returning ?? compareJourneyAlternatives(journey.returning.alternatives)[0]?.route : undefined;
  const routes = [outbound, returning];
  const drivingDistances = [journey.outbound.kind === "same-point" ? 0 : outbound?.drivingDistanceMeters,
    journey.returning.kind === "same-point" ? 0 : returning?.drivingDistanceMeters];
  const [outboundDriving, returningDriving] = drivingDistances;
  return {
    transfers: routes.reduce((sum, route) => sum + (route?.transfers ?? 0), 0),
    walking: routes.some((route) => route?.walking.kind === "missing") ? null
      : routes.reduce((sum, route) => sum + (route?.walking.kind === "known" ? route.walking.meters : 0), 0),
    driving: outboundDriving === undefined || returningDriving === undefined ? null : outboundDriving + returningDriving,
  };
}

function drivingDistanceLabel(meters: number | null) {
  return meters === null ? "거리 정보 없음" : `${(meters / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}km`;
}

function directionLabel(leg: JourneyLeg) {
  if (leg.kind === "ok" || leg.kind === "same-point") return legTime(leg);
  return leg.kind === "no-route" ? "경로 없음" : "조회 실패";
}

function RouteCheck({ check, participants, onEditParticipant }: {
  check: CandidateRouteCheck;
  participants: readonly SharedParticipant[];
  onEditParticipant: (id: string) => void;
}) {
  return (
    <section className={styles.journey} aria-label="방향별 경로 확인">
      <h2 className={styles.station}>{check.name}까지 경로 확인</h2>
      <p className={styles.caption}>확인된 방향과 확인하지 못한 방향을 볼 수 있어요.</p>
      {check.participants.map(({ id, journey }) => {
        const person = participants.find((item) => item.id === id);
        if (!person) return null;
        const mode = person.travelMode === "driving" ? "car" : "traffic";
        const directions = [
          { title: "가는 길", leg: journey.outbound },
          { title: "돌아오는 길", leg: journey.returning },
        ];
        return (
          <section key={id} className={styles.panel} aria-label={`${person.name}님의 방향별 경로`}>
            <div className={styles.panelHeader}><h3 className={styles.panelTitle}>{person.name}</h3><span className={styles.caption}>{travelModeLabel(person.travelMode)}</span></div>
            <div className={styles.legendGrid}>
              {directions.map(({ title, leg }, index) => {
                const returnTo = person.kind === "direct" ? (person.returnTo ?? person.origin).location : undefined;
                const href = person.kind === "direct" && returnTo && leg.kind !== "same-point"
                  ? (leg.kind === "ok" && leg.directionsUrl) || (index === 0
                    ? kakaoDirectionsUrl(person.origin.location, check.location, mode)
                    : kakaoDirectionsUrl(check.location, returnTo, mode))
                  : undefined;
                return (
                  <div key={title} className={styles.metric}>
                    {title}<strong>{directionLabel(leg)}</strong>
                    {href && <a className={local.routeLink} href={href} target="_blank" rel="noreferrer">카카오맵에서 확인 ↗</a>}
                  </div>
                );
              })}
            </div>
            {person.kind === "direct" && <button type="button" className={local.routeLink} onClick={() => onEditParticipant(id)} aria-label={`${person.name} 이동 수단 수정`}>이동 수단 수정 ›</button>}
            {person.kind === "link" && <p className={styles.caption}>링크로 제출한 위치와 경로는 비공개예요.</p>}
          </section>
        );
      })}
    </section>
  );
}

type Detail = { participantId?: string };

function changeLabel(change: number, format: (value: number) => string) {
  return change === 0 ? "변화 없음" : `${change > 0 ? "+" : "−"}${format(Math.abs(change))}`;
}

function CandidateResults({ result, participants, meetingTime, detail, onDetail, detailHeading }: {
  result: RecommendationResult;
  participants: readonly SharedParticipant[];
  meetingTime: string;
  detail: Detail | null;
  onDetail: (participantId?: string) => void;
  detailHeading: React.Ref<HTMLHeadingElement>;
}) {
  const [candidateId, setCandidateId] = useState(result.fairId);
  const [careParticipant, setCareParticipant] = useState("");
  const [careItem, setCareItem] = useState<CareItem>("transfers");
  const [showCare, setShowCare] = useState(false);
  const [explanations, setExplanations] = useState<Record<string, ExplanationResult>>({});
  const careOptions = useRef<HTMLDetailsElement>(null);
  const careSelect = useRef<HTMLSelectElement>(null);
  const careOutcome = useRef<HTMLDivElement>(null);
  const careResult = useMemo(() => careParticipant ? chooseSmallCare(result, careParticipant, careItem) : null,
    [result, careParticipant, careItem]);
  const care = showCare && careResult?.kind === "choice" ? careResult : null;
  const candidate = care?.candidate ?? result.candidates.find(({ id }) => id === candidateId) ?? result.candidates[0];
  const explanationReference = result.candidates.find(({ id }) => id !== candidate.id);
  const explanationKey = `${candidate.id}:${candidate.participants.map(({ roundTripSeconds }) => roundTripSeconds).join(",")}`;
  const baseline = result.candidates.find(({ id }) => id === result.fairId) ?? result.candidates[0];
  const baselineComparison = result.candidates.find(({ id }) => id !== baseline.id);
  const compareWith = care ? result.candidates.find(({ id }) => id !== care.candidate.id) : baselineComparison;
  const visibleCandidates = care
    ? result.candidates.some(({ id }) => id === care.candidate.id)
      ? result.candidates.map((item) => item.id === care.candidate.id ? care.candidate : item)
      : [...result.candidates, care.candidate]
    : result.candidates;
  const extraMapCandidate = care && !result.candidates.some(({ id }) => id === care.candidate.id) ? care.candidate : null;
  const mapCandidates = useMemo(() => extraMapCandidate ? [...result.candidates, extraMapCandidate] : result.candidates,
    [result.candidates, extraMapCandidate]);
  const shorterLongest = baselineComparison ? Math.round((baselineComparison.maxRoundTripSeconds - baseline.maxRoundTripSeconds) / 60) : 0;
  const fastest = result.candidates.find(({ id }) => id === result.fastestId);
  const reference = result.candidates.find(({ id }) => id !== fastest?.id);
  const savedMinutes = fastest && reference
    ? Math.round((reference.totalRoundTripSeconds - fastest.totalRoundTripSeconds) / 60)
    : 0;
  const caredParticipant = participants.find(({ id }) => id === careParticipant);
  const caredName = caredParticipant?.name;
  const caresForDriver = caredParticipant?.travelMode === "driving";
  const hasDrivers = participants.some(({ travelMode }) => travelMode === "driving");
  const hasTransit = participants.some(({ travelMode }) => travelMode !== "driving");
  const careMetric = careItem === "transfers" ? "환승 횟수를" : careItem === "time" ? "이동 시간을" : "도보 거리를";
  const careTimeChange = care && careItem !== "time" && care.timeChangeSeconds !== 0
    ? ` ${caredName}님의 왕복 시간은 ${minutesLabel(Math.abs(care.timeChangeSeconds))} ${care.timeChangeSeconds > 0 ? "늘어요" : "줄어요"}.`
    : "";
  const otherTimeChange = care && care.otherMaxIncreaseSeconds > 0
    ? `다른 참여자의 왕복 시간 증가 폭은 최대 ${minutesLabel(care.otherMaxIncreaseSeconds)}이에요.`
    : "다른 참여자의 왕복 시간은 늘지 않아요.";

  useEffect(() => {
    if (showCare) careOutcome.current?.scrollIntoView({ block: "nearest" });
  }, [showCare]);

  function changeVariant(enabled: boolean) {
    setShowCare(enabled);
    setCandidateId(result.fairId);
  }

  const baseEntry = baseline.participants.find(({ id }) => id === careParticipant);
  const careEntry = care?.candidate.participants.find(({ id }) => id === careParticipant);
  const before = baseEntry && routeTotals(baseEntry.journey);
  const after = careEntry && routeTotals(careEntry.journey, care?.preferred);
  const careReduction = care
    ? careItem === "transfers" ? `${care.before - care.after}회`
      : careItem === "time" ? minutesLabel(care.before - care.after)
        : `${(care.before - care.after).toLocaleString("ko-KR")}m`
    : "";
  const careSubject = careItem === "transfers" ? "왕복 환승이" : careItem === "time" ? "왕복 시간이" : "왕복 도보가";
  const careChanges = care && before && after && (
    <div className={styles.deltas} aria-label={`${caredName}님의 배려 경로 변화`}>
      {!caresForDriver && <span>환승<strong>{before.transfers}회 → {after.transfers}회</strong></span>}
      <span>왕복<strong>{changeLabel(care.timeChangeSeconds, minutesLabel)}</strong></span>
      {caresForDriver ? <span>주행 거리<strong>{drivingDistanceLabel(before.driving)} → {drivingDistanceLabel(after.driving)}</strong></span>
        : <span>도보<strong>{before.walking === null || after.walking === null ? "거리 정보 없음"
          : changeLabel(after.walking - before.walking, (meters) => `${meters.toLocaleString("ko-KR")}m`)}</strong></span>}
    </div>
  );

  function labelFor(item: RecommendedCandidate) {
    if (item.id === result.fairId && item.id === result.fastestId) return "가장 공평 · 전체 이동 최단";
    if (item.id === result.fairId) return "가장 공평한 곳";
    if (item.id === result.fastestId) return "전체 이동이 짧은 곳";
    return "비교 후보";
  }

  if (detail) return (
    <>
      <div className={styles.detailHeading}>
        <h1 ref={detailHeading} tabIndex={-1} className={styles.detailTitle}>{candidate.name}</h1>
        <p className={styles.muted}>{detail.participantId ? "개별 경로" : care ? `배려 경로 · ${caredName}` : labelFor(candidate)}</p>
      </div>
      {careChanges}
      {candidate.participants.map((entry) => {
        if (detail.participantId && entry.id !== detail.participantId) return null;
        const person = participants.find(({ id }) => id === entry.id);
        if (!person) return null;
        const preferred = care?.participantId === entry.id ? care.preferred : undefined;
        const { outbound, returning } = entry.journey;
        const driving = person.travelMode === "driving";
        const totals = routeTotals(entry.journey, preferred);
        const departure = estimatedDeparture(meetingTime, outbound, preferred?.outbound?.durationSeconds);
        return (
          <section key={person.id} className={styles.panel} aria-label={`${person.name}님의 경로`}>
            <div className={styles.panelHeader}>
              <h2 className={styles.panelTitle}>{person.name}</h2>
              <small className={styles.caption}>{travelModeLabel(person.travelMode)} · 왕복 {minutesLabel(entry.roundTripSeconds)}</small>
            </div>
            <div className={styles.legendGrid}>
              <span className={styles.metric}>가는 편<strong>{legTime(outbound, preferred?.outbound?.durationSeconds)}</strong>{departure && `${departure} 출발`}</span>
              <span className={styles.metric}>돌아오는 편<strong>{legTime(returning, preferred?.returning?.durationSeconds)}</strong></span>
              {driving ? <span className={styles.metric}>왕복 주행 거리<strong>{drivingDistanceLabel(totals.driving)}</strong></span> : <>
                <span className={styles.metric}>왕복 환승<strong>{totals.transfers}회</strong></span>
                <span className={styles.metric}>왕복 도보<strong>{totals.walking === null ? "거리 정보 없음" : `${totals.walking.toLocaleString("ko-KR")}m`}</strong></span>
              </>}
            </div>
            {person.kind === "direct" && !driving && (
              <details className={styles.plainDetails} open={detail.participantId ? true : undefined}>
                <summary className={styles.summary}>경로와 카카오맵</summary>
                <JourneyComparison data={entry.journey} origin={person.origin.name} meeting={candidate.name}
                  returnTo={(person.returnTo ?? person.origin).name} preferred={preferred} initiallyExpanded={Boolean(detail.participantId)} />
              </details>
            )}
            {person.kind === "direct" && driving && (
              <div className={styles.legendGrid}>
                <div className={styles.metric}>
                  가는 길<strong>{person.origin.name} → {candidate.name}</strong>
                  {outbound.kind === "ok" && outbound.directionsUrl && <a className={local.routeLink} href={outbound.directionsUrl} target="_blank" rel="noreferrer">카카오맵에서 가는 길 보기 ↗</a>}
                </div>
                <div className={styles.metric}>
                  돌아오는 길<strong>{candidate.name} → {(person.returnTo ?? person.origin).name}</strong>
                  {returning.kind === "ok" && returning.directionsUrl && <a className={local.routeLink} href={returning.directionsUrl} target="_blank" rel="noreferrer">카카오맵에서 돌아오는 길 보기 ↗</a>}
                </div>
              </div>
            )}
            {person.kind === "link" && <p className={styles.notice}>링크로 제출한 위치와 경로는 비공개예요.</p>}
          </section>
        );
      })}
    </>
  );

  return (
    <>
      {((shorterLongest > 0 && baselineComparison) || (fastest && reference && savedMinutes > 0)) && (
        <section className={styles.insight} aria-label="기본 추천 이동 시간 비교">
          <p className={styles.insightNote}>기본 추천 기준</p>
          {shorterLongest > 0 && baselineComparison && <>
            <strong className={styles.insightLead}>가장 긴 왕복이 <span className={styles.insightEmphasis}>{shorterLongest}분 짧아요.</span></strong>
            <p className={styles.insightNote}>{baseline.name}에서 만났을 때 {baselineComparison.name} 대비 예상 시간이에요.</p>
          </>}
          {fastest && reference && savedMinutes > 0 && (
            <p className={shorterLongest > 0 ? styles.insightNote : styles.insightLead}>
              {fastest.name}에서 만나면 전체 왕복 {reference.name} 대비 <strong className={styles.insightEmphasis}>{savedMinutes}분 절약돼요.</strong>
            </p>
          )}
        </section>
      )}
      <section className={styles.candidates} aria-label="약속 장소 후보">
        {visibleCandidates.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.candidate} ${local.candidateButton}`}
            aria-pressed={item.id === candidate.id}
            onClick={() => {
              if (care?.candidate.id === item.id) return;
              setCandidateId(item.id);
              setShowCare(false);
            }}
          >
            <span className={styles.candidateLine}>
              <span className={styles.candidateName}>
                <strong>{item.name}</strong>
                <small>{care?.candidate.id === item.id ? "배려 경로" : labelFor(item)}</small>
              </span>
              <span className={local.candidateMetrics}>
                <small>가장 긴 왕복</small>
                <span className={styles.candidateNumber}>{minutesLabel(item.maxRoundTripSeconds)}</span>
              </span>
            </span>
            <span className={`${styles.candidateTotal} ${local.candidateTotal}`}>
              전체 왕복 합계 {minutesLabel(item.totalRoundTripSeconds)}
            </span>
          </button>
        ))}
      </section>
      <RecommendationMap participants={participants} candidates={mapCandidates} selectedId={candidate.id} />
      {result.candidates.length === 2 && compareWith && (
        <RoundTripComparison
          candidates={[care?.candidate.name ?? baseline.name, compareWith.name]}
          rows={(care?.candidate ?? baseline).participants.flatMap(({ id, roundTripSeconds }) => {
            const person = participants.find((item) => item.id === id);
            const comparison = compareWith.participants.find((item) => item.id === id);
            return person && comparison ? [{
              id,
              name: person.name,
              firstSeconds: roundTripSeconds,
              secondSeconds: comparison.roundTripSeconds,
            }] : [];
          })}
        />
      )}
      <section className={styles.journey} aria-labelledby="candidate-details">
        <h2 id="candidate-details" className={styles.station}>{candidate.name} · 자세히 보기</h2>
        <details ref={careOptions} className={styles.careSwitch}>
          <summary className={styles.summary}>작은 배려{caredName && <span className={styles.caption}>{caredName} · {careItem === "transfers" ? "환승" : careItem === "time" ? "이동 시간" : "도보"}</span>}</summary>
          <p className={styles.caption}>이미 확인한 후보와 경로에서 배려를 적용해요.</p>
          <div className={styles.careFields}>
            <label className={styles.field}>
              참여자
              <select ref={careSelect} value={careParticipant} onChange={(event) => {
                const id = event.currentTarget.value;
                setCareParticipant(id);
                if (participants.find((person) => person.id === id)?.travelMode === "driving") setCareItem("time");
                setShowCare(false);
              }}>
                <option value="">참여자 선택</option>
                {participants.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              줄이고 싶은 것
              <select value={careItem} onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === "time" || value === "transfers" || value === "walking") setCareItem(value);
                setShowCare(false);
              }}>
                {!caresForDriver && <option value="transfers">환승</option>}
                <option value="time">이동 시간</option>
                {!caresForDriver && <option value="walking">도보</option>}
              </select>
            </label>
          </div>
          <button type="button" className={`${styles.button} ${styles.textButton}`} disabled={!careParticipant}
            onClick={() => changeVariant(true)}>배려 경로 보기</button>
        </details>
        <div className={styles.variant} role="group" aria-label="경로 비교 방식">
          <button type="button" aria-pressed={!care} onClick={() => changeVariant(false)}>기본 경로</button>
          <button type="button" aria-pressed={Boolean(care)} onClick={() => {
            if (careParticipant) changeVariant(true);
            else if (careOptions.current) {
              careOptions.current.open = true;
              careSelect.current?.focus();
            }
          }}>배려 경로</button>
        </div>
        <div ref={careOutcome} className={local.careOutcome}>
          <div role="status" aria-atomic="true">
            {showCare && (care ? (
              <>
                <strong>{caredName}님의 {careSubject} {careReduction} 줄어요.</strong>
                <p className={styles.caption}>{care.candidate.name}에서 만날 때의 변화예요.{careTimeChange} {otherTimeChange}</p>
              </>
            ) : (
              <>
                <strong>기본 경로를 유지했어요.</strong>
                <p className={styles.caption}>
                  {careResult?.kind === "missing-walking-distance"
                    ? `${caredName}님의 기본 추천 경로에 도보 거리 정보가 없어 비교할 수 없어요.`
                    : careResult?.kind === "over-limit"
                      ? "다른 참여자의 이동 시간이 허용 범위 안에 드는 배려 경로를 찾지 못했어요."
                      : `확인한 경로에서 ${caredName}님의 ${careMetric} 더 줄일 수 없어요.`}
                </p>
              </>
            ))}
          </div>
          {careChanges}
        </div>
        <RecommendationExplanation
          key={explanationKey}
          chosen={candidate}
          reference={explanationReference}
          answer={explanations[explanationKey]}
          onAnswer={(answer) => setExplanations((current) => ({ ...current, [explanationKey]: answer }))}
        />
        <table className={`${styles.routeTable} ${local.metricTable}`} aria-label="참여자별 가는 편과 돌아오는 편">
          <thead>
            <tr>
              <th scope="col">참여자</th>
              <th scope="col">가는 편</th>
              <th scope="col">돌아오는 편</th>
            </tr>
          </thead>
          <tbody>
            {candidate.participants.map(({ id, journey }) => {
              const participant = participants.find((item) => item.id === id);
              if (!participant) return null;
              const preferred = care?.participantId === id ? care.preferred : undefined;
              const departure = estimatedDeparture(meetingTime, journey.outbound, preferred?.outbound?.durationSeconds);
              return (
                <tr key={id}>
                  <th scope="row">
                    {participant.name}<small className={local.departure}>{travelModeLabel(participant.travelMode)}</small>
                    <button type="button" className={local.routeLink} onClick={() => onDetail(id)}
                      aria-label={`${participant.name} ${participant.kind === "link" ? "경로 요약 보기" : "개별 경로 보기"}`}>
                      {participant.kind === "link" ? "경로 요약" : "개별 경로"} <span aria-hidden="true">›</span>
                    </button>
                  </th>
                  <td>
                    {legTime(journey.outbound, preferred?.outbound?.durationSeconds)}
                    {departure && <small className={local.departure}>{departure} 출발</small>}
                  </td>
                  <td>{legTime(journey.returning, preferred?.returning?.durationSeconds)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {meetingTime && <p className={styles.caption}>출발 시각은 예상 이동 시간을 분 단위로 올려 약속 시각에서 뺀 참고값이에요.</p>}
        <details className={styles.plainDetails}>
          <summary className={styles.summary}>{hasDrivers ? (hasTransit ? "왕복 이동 지표" : "왕복 주행 거리") : "왕복 환승·도보"}</summary>
          <table className={styles.routeTable} aria-label="참여자별 왕복 이동 지표">
            <thead><tr><th scope="col">참여자</th>{hasTransit && <><th scope="col">환승</th><th scope="col">도보</th></>}{hasDrivers && <th scope="col">주행</th>}</tr></thead>
            <tbody>
              {candidate.participants.map(({ id, journey }) => {
                const person = participants.find((item) => item.id === id);
                if (!person) return null;
                const totals = routeTotals(journey, care?.participantId === id ? care.preferred : undefined);
                return (
                  <tr key={id}>
                    <th scope="row">{person.name}</th>
                    {hasTransit && <>
                      <td>{person.travelMode === "driving" ? "—" : `${totals.transfers}회`}</td>
                      <td>{person.travelMode === "driving" ? "—" : totals.walking === null ? "거리 정보 없음" : `${totals.walking.toLocaleString("ko-KR")}m`}</td>
                    </>}
                    {hasDrivers && <td>{person.travelMode === "driving" ? drivingDistanceLabel(totals.driving) : "—"}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
        <button type="button" className={`${styles.button} ${local.action}`} onClick={() => onDetail()}>경로 자세히 보기</button>
      </section>
    </>
  );
}

export function MeetingRecommendations({ meeting, participants, state, onBack, onRetry, onEditParticipant }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const result = state.kind === "ready" ? state.result : null;
  const loading = state.kind === "loading" || state.kind === "idle";
  const unavailable = state.kind === "error" || Boolean(result?.unavailableCandidates || result?.quotaReached);
  const quotaReached = Boolean(result?.quotaReached || (state.kind === "error" && state.reason === "quota"));
  const hasCandidates = Boolean(result?.candidates.length);
  const title = loading ? "약속 장소를 찾고 있어요"
    : hasCandidates ? "만나기 좋은 곳"
      : unavailable ? "경로를 불러오지 못했어요" : "비교할 수 있는 후보를 찾지 못했어요";

  useEffect(() => {
    heading.current?.focus();
  }, [title, detail]);

  return (
    <PreviewFrame title={meeting.name || "약속 장소"} onBack={detail ? () => setDetail(null) : onBack} backLabel={detail ? "추천 결과" : "참여자"}>
      {!detail && <div className={styles.masthead}>
        <h1 ref={heading} tabIndex={-1} className={styles.title}>{title}</h1>
        {loading && (
          <>
            <p role="status" className={styles.mastheadText}>각자가 선택한 수단으로 가는 길과 돌아오는 길을 조회하고 있어요.</p>
            <div className={local.loadingTrack} role="progressbar" aria-label="약속 장소 경로 조회">
              <span />
            </div>
          </>
        )}
        {result && hasCandidates && (
          <p className={styles.mastheadText}>
            모두의 경로가 확인된 {result.comparedCandidates}곳을 비교했어요. 표시 시간은 예상이에요.
          </p>
        )}
      </div>}
      {!detail && quotaReached && (
        <p role="status" className={styles.note}>
          경로 조회 한도에 도달했어요.{hasCandidates && " 확인한 경로만 비교했어요."}
        </p>
      )}
      {!detail && !quotaReached && hasCandidates && unavailable && (
        <p role="status" className={styles.note}>일부 경로를 불러오지 못해 확인한 후보만 비교했어요.</p>
      )}
      {result && hasCandidates && <CandidateResults result={result} participants={participants} meetingTime={meeting.time}
        detail={detail} onDetail={(participantId) => setDetail({ participantId })} detailHeading={heading} />}
      {!loading && !hasCandidates && (
        <>
          <p className={styles.mastheadText}>
            {state.kind === "error" && state.reason === "timeout" && "경로 조회 시간이 길어졌어요. "}
            {unavailable ? "잠시 뒤 다시 시도해 주세요."
              : `후보 ${result?.estimatedCandidates ?? 0}곳을 조회했지만 각자가 선택한 수단으로 전원의 왕복 경로를 확인하지 못했어요.`}
          </p>
          {result?.routeCheck && <RouteCheck check={result.routeCheck} participants={participants} onEditParticipant={onEditParticipant} />}
          <button type="button" className={`${styles.button} ${local.action}`} onClick={unavailable ? onRetry : onBack}>
            {unavailable ? "다시 시도" : "장소·이동 수단 수정"}
          </button>
        </>
      )}
    </PreviewFrame>
  );
}
