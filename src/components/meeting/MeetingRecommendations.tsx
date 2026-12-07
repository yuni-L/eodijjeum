import { useEffect, useRef, useState } from "react";
import { JourneyComparison } from "@/components/journey/JourneyComparison";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import styles from "@/components/preview/RecommendationPreview.module.css";
import type { JourneyLeg } from "@/shared/journey";
import type { DirectParticipant } from "@/shared/meeting";
import type { RecommendationResult, RecommendedCandidate } from "@/shared/recommendation";
import local from "./MeetingRecommendations.module.css";

export type RecommendationState =
  | { kind: "idle" | "loading" }
  | { kind: "error"; reason: "quota" | "timeout" | "unavailable" }
  | { kind: "ready"; result: RecommendationResult };

type Props = {
  meetingName: string;
  participants: readonly DirectParticipant[];
  state: RecommendationState;
  onBack: () => void;
  onRetry: () => void;
};

function minutesLabel(seconds: number) {
  return seconds > 0 && seconds < 60 ? "1분 미만" : `${Math.round(seconds / 60)}분`;
}

function legTime(leg: JourneyLeg) {
  if (leg.kind !== "ok") return leg.kind === "same-point" ? "이동 없음" : "—";
  return minutesLabel(Math.min(...leg.alternatives.map((route) => route.durationSeconds)));
}

function CandidateResults({ result, participants }: {
  result: RecommendationResult;
  participants: readonly DirectParticipant[];
}) {
  const [candidateId, setCandidateId] = useState(result.fairId);
  const [participantId, setParticipantId] = useState<string | null>(null);
  const candidate = result.candidates.find(({ id }) => id === candidateId) ?? result.candidates[0];
  const fastest = result.candidates.find(({ id }) => id === result.fastestId);
  const reference = result.candidates.find(({ id }) => id !== fastest?.id);
  const savedMinutes = fastest && reference
    ? Math.round((reference.totalRoundTripSeconds - fastest.totalRoundTripSeconds) / 60)
    : 0;
  const openRoute = candidate.participants.find(({ id }) => id === participantId);
  const person = participants.find(({ id }) => id === participantId);

  function labelFor(item: RecommendedCandidate) {
    if (item.id === result.fairId && item.id === result.fastestId) return "가장 공평 · 전체 이동 최단";
    if (item.id === result.fairId) return "가장 공평한 곳";
    if (item.id === result.fastestId) return "전체 이동이 짧은 곳";
    return "비교 후보";
  }

  return (
    <>
      {fastest && reference && savedMinutes > 0 && (
        <section className={styles.insight} aria-label="예상 이동 시간 절약">
          <strong className={styles.insightLead}>
            전체 왕복 <span className={styles.insightEmphasis}>{savedMinutes}분 절약돼요.</span>
          </strong>
          <p className={styles.insightNote}>
            {fastest.name}에서 만났을 때 {reference.name} 대비 참여자 전체의 예상 왕복 시간 차이예요.
          </p>
        </section>
      )}
      <section className={styles.candidates} aria-label="약속 장소 후보">
        {result.candidates.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.candidate} ${local.candidateButton}`}
            aria-pressed={item.id === candidate.id}
            onClick={() => {
              setCandidateId(item.id);
              setParticipantId(null);
            }}
          >
            <span className={styles.candidateLine}>
              <span className={styles.candidateName}>
                <strong>{item.name}</strong>
                <small>{labelFor(item)}</small>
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
      {result.candidates.length > 1 && (
        <section className={styles.journey}>
          <h2 className={styles.sectionTitle}>참여자별 왕복 비교</h2>
          <table className={`${styles.routeTable} ${local.metricTable}`} aria-label="참여자별 후보 왕복 시간">
            <thead>
              <tr>
                <th scope="col">참여자</th>
                {result.candidates.map((item) => <th key={item.id} scope="col">{item.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {participants.map((participant) => (
                <tr key={participant.id}>
                  <th scope="row">{participant.name}</th>
                  {result.candidates.map((item) => {
                    const route = item.participants.find(({ id }) => id === participant.id);
                    return <td key={item.id}>{route ? minutesLabel(route.roundTripSeconds) : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className={styles.journey} aria-labelledby="candidate-details">
        <h2 id="candidate-details" className={styles.station}>{candidate.name} · 경로 상세</h2>
        <table className={`${styles.routeTable} ${local.metricTable}`} aria-label="참여자별 가는 편과 돌아오는 편">
          <thead>
            <tr>
              <th scope="col">참여자</th>
              <th scope="col">가는 편</th>
              <th scope="col">돌아오는 편</th>
              <th scope="col">경로</th>
            </tr>
          </thead>
          <tbody>
            {candidate.participants.map(({ id, journey }) => {
              const participant = participants.find((item) => item.id === id);
              if (!participant) return null;
              return (
                <tr key={id}>
                  <th scope="row">{participant.name}</th>
                  <td>{legTime(journey.outbound)}</td>
                  <td>{legTime(journey.returning)}</td>
                  <td>
                    <button
                      className={local.detailButton}
                      type="button"
                      aria-label={`${participant.name} 경로 보기`}
                      aria-expanded={id === participantId}
                      aria-controls="participant-route"
                      onClick={() => setParticipantId((current) => current === id ? null : id)}
                    >
                      {id === participantId ? "접기" : "보기"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div id="participant-route" hidden={!openRoute || !person}>
          {openRoute && person && (
            <section className={local.participantRoute} aria-labelledby="participant-route-heading">
              <h3 id="participant-route-heading">{person.name}님의 경로</h3>
              <JourneyComparison
                key={`${candidate.id}:${person.id}`}
                data={openRoute.journey}
                origin={person.origin.name}
                meeting={candidate.name}
                returnTo={(person.returnTo ?? person.origin).name}
              />
            </section>
          )}
        </div>
      </section>
    </>
  );
}

export function MeetingRecommendations({ meetingName, participants, state, onBack, onRetry }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const result = state.kind === "ready" ? state.result : null;
  const loading = state.kind === "loading" || state.kind === "idle";
  const unavailable = state.kind === "error" || Boolean(result?.unavailableCandidates || result?.quotaReached);
  const quotaReached = Boolean(result?.quotaReached || (state.kind === "error" && state.reason === "quota"));
  const hasCandidates = Boolean(result?.candidates.length);
  const title = loading ? "약속 장소를 찾고 있어요"
    : hasCandidates ? "만나기 좋은 곳"
      : unavailable ? "경로를 불러오지 못했어요" : "모두가 갈 수 있는 후보를 찾지 못했어요";

  useEffect(() => {
    heading.current?.focus();
  }, [title]);

  return (
    <PreviewFrame title={meetingName || "약속 장소"} onBack={onBack} backLabel="참여자">
      <div className={styles.masthead}>
        <h1 ref={heading} tabIndex={-1} className={styles.title}>{title}</h1>
        {loading && <p role="status" className={styles.mastheadText}>참여자들의 가는 길과 돌아오는 길을 조회하고 있어요.</p>}
        {result && hasCandidates && (
          <p className={styles.mastheadText}>
            모두의 경로가 확인된 {result.comparedCandidates}곳을 비교했어요. 표시 시간은 예상이에요.
          </p>
        )}
      </div>
      {quotaReached && (
        <p role="status" className={styles.note}>
          카카오 조회 한도에 도달했어요.{hasCandidates && " 확인한 경로만 비교했어요."}
        </p>
      )}
      {!quotaReached && hasCandidates && unavailable && (
        <p role="status" className={styles.note}>일부 경로를 불러오지 못해 확인한 후보만 비교했어요.</p>
      )}
      {result && hasCandidates && <CandidateResults result={result} participants={participants} />}
      {!loading && !hasCandidates && (
        <>
          <p className={styles.mastheadText}>
            {state.kind === "error" && state.reason === "timeout" && "경로 조회 시간이 길어졌어요. "}
            {unavailable ? "잠시 뒤 다시 시도해 주세요." : "참여자가 선택한 장소를 확인한 뒤 다시 추천해 보세요."}
          </p>
          <button type="button" className={`${styles.button} ${local.action}`} onClick={unavailable ? onRetry : onBack}>
            {unavailable ? "다시 시도" : "입력 수정"}
          </button>
        </>
      )}
    </PreviewFrame>
  );
}
