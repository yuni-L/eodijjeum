import { useEffect, useState } from "react";
import { withBasePath } from "@/shared/base-path";
import { explanationFocuses, type ExplanationFocus, type ExplanationMetric, type ExplanationResult } from "@/shared/recommendation-explanation";
import type { RecommendationResult, RecommendedCandidate } from "@/shared/recommendation";
import styles from "@/components/preview/RecommendationPreview.module.css";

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

export function useRecommendationExplanation(result: RecommendationResult | null) {
  const [answer, setAnswer] = useState<{ result: RecommendationResult; focus: ExplanationFocus }>();
  const chosen = result?.candidates.find(({ id }) => id === result.fairId) ?? result?.candidates[0];
  const reference = result?.candidates.find(({ id }) => id !== chosen?.id);
  const body = chosen && reference ? JSON.stringify({
    people: chosen.participants.length,
    selected: metric(chosen),
    comparison: metric(reference),
  }) : null;

  useEffect(() => {
    if (!result || !body) return;
    const controller = new AbortController();
    // 개발 환경에서 React가 effect를 점검하는 첫 실행은 실제 요청 전에 정리된다.
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(withBasePath("/api/recommend-explanation"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { source, focus } = await response.json() as ExplanationResult;
        if (!controller.signal.aborted && source === "ai" && explanationFocuses.includes(focus)) setAnswer({ result, focus });
      } catch {
        // 요청을 완료할 수 없으면 이미 보여주는 계산 근거를 그대로 사용한다.
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [body, result]);

  return answer && answer.result === result ? answer.focus : undefined;
}

export function RecommendationExplanation({ chosen, reference, focus }: {
  chosen: RecommendedCandidate;
  reference?: RecommendedCandidate;
  focus?: ExplanationFocus;
}) {
  const fallback = reference && chosen.totalRoundTripSeconds < reference.totalRoundTripSeconds ? "total"
    : reference && chosen.maxRoundTripSeconds < reference.maxRoundTripSeconds ? "longest" : "balance";

  return (
    <section className={styles.reason} aria-label="추천 이유">
      <strong>추천 이유</strong>
      <p className={styles.insightNote}>{explanation(focus ?? fallback, chosen, reference)}</p>
    </section>
  );
}
