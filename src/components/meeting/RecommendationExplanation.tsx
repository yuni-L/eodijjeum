import { useEffect, useRef, useState } from "react";
import { withBasePath } from "@/shared/base-path";
import type { ExplanationFocus, ExplanationMetric, ExplanationResult } from "@/shared/recommendation-explanation";
import type { RecommendedCandidate } from "@/shared/recommendation";
import styles from "@/components/preview/RecommendationPreview.module.css";
import local from "./MeetingRecommendations.module.css";

function minutes(seconds: number) {
  return seconds > 0 && seconds < 30 ? "1분 미만" : `${Math.round(seconds / 60)}분`;
}

function metric(candidate: RecommendedCandidate): ExplanationMetric & { shortestSeconds: number } {
  return {
    longestSeconds: candidate.maxRoundTripSeconds,
    totalSeconds: candidate.totalRoundTripSeconds,
    shortestSeconds: Math.min(...candidate.participants.map(({ roundTripSeconds }) => roundTripSeconds)),
  };
}

function explanation(focus: ExplanationFocus, chosen: RecommendedCandidate, reference?: RecommendedCandidate) {
  const selected = metric(chosen);
  const gap = minutes(selected.longestSeconds - selected.shortestSeconds);
  if (!reference) return `${chosen.name}에서는 가장 짧은 왕복과 가장 긴 왕복의 차이가 ${gap}이에요.`;

  const other = metric(reference);
  const longestDifference = selected.longestSeconds - other.longestSeconds;
  const totalDifference = selected.totalSeconds - other.totalSeconds;
  const gapComparison = `참여자 간 왕복 격차는 ${chosen.name} ${gap}, ${reference.name} ${minutes(other.longestSeconds - other.shortestSeconds)}이에요.`;
  const withTradeoff = (tradeoff: string) => focus === "balance" ? `${gapComparison} ${tradeoff}` : `${tradeoff} ${gapComparison}`;
  if (longestDifference < 0 && totalDifference > 0) {
    return withTradeoff(`가장 오래 이동하는 사람의 부담을 줄이는 대신, 전체 왕복은 ${reference.name}에서 만날 때보다 ${minutes(totalDifference)} 늘어요.`);
  }
  if (totalDifference < 0 && longestDifference > 0) {
    return withTradeoff(`전체 이동이 줄어드는 대신, 가장 오래 이동하는 사람은 ${reference.name}에서 만날 때보다 왕복 ${minutes(longestDifference)} 더 걸려요.`);
  }
  if (focus === "longest" && longestDifference < 0) return `가장 오래 이동하는 사람의 부담을 먼저 봤어요. ${gapComparison}`;
  if (focus === "total" && totalDifference < 0) return `모든 참여자의 가는 길과 돌아오는 길을 합쳐 비교했어요. ${gapComparison}`;
  return gapComparison;
}

export function RecommendationExplanation({ chosen, reference, answer, onAnswer }: {
  chosen: RecommendedCandidate;
  reference?: RecommendedCandidate;
  answer?: ExplanationResult;
  onAnswer: (answer: ExplanationResult) => void;
}) {
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const resultText = useRef<HTMLParagraphElement>(null);
  const requestedHere = useRef(false);
  const fallback = reference && chosen.totalRoundTripSeconds < reference.totalRoundTripSeconds ? "total"
    : reference && chosen.maxRoundTripSeconds < reference.maxRoundTripSeconds ? "longest" : "balance";

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!answer || !requestedHere.current) return;
    requestedHere.current = false;
    if (document.activeElement === document.body) resultText.current?.focus({ preventScroll: true });
  }, [answer]);

  async function explain() {
    if (request.current || answer) return;
    const controller = new AbortController();
    requestedHere.current = true;
    request.current = controller;
    setPending(true);
    try {
      const response = await fetch(withBasePath("/api/recommend-explanation"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          people: chosen.participants.length,
          selected: metric(chosen),
          comparison: reference ? metric(reference) : null,
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("추천 설명 조회 실패");
      const data: ExplanationResult = await response.json();
      if (!controller.signal.aborted) onAnswer(data);
    } catch {
      if (!controller.signal.aborted) onAnswer({ source: "calculated", focus: fallback });
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(false);
      }
    }
  }

  return (
    <section className={styles.reason} aria-label="추천 이유">
      <div role="status" aria-atomic="true">
        {answer && <>
          <strong>{answer.source === "ai" ? "AI 추천 설명" : "비교 근거"}</strong>
          <p ref={resultText} tabIndex={-1} className={styles.insightNote}>{explanation(answer.focus, chosen, reference)}</p>
        </>}
      </div>
      {!answer && (
        <button className={local.detailButton} type="button" onClick={explain} disabled={pending}>
          {pending ? "설명을 정리하고 있어요" : "AI 설명 보기"}
        </button>
      )}
    </section>
  );
}
