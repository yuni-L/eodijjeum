import type { ExplanationFocus, ExplanationMetrics, ExplanationResult } from "@/shared/recommendation-explanation";
import { explanationFocuses } from "@/shared/recommendation-explanation";
import { errorResponse, json, readJsonBody } from "./journey-api";

type Explain = (metrics: ExplanationMetrics) => Promise<ExplanationFocus | null>;

function readMetric(value: unknown) {
  if (typeof value !== "object" || !value) return null;
  const { longestSeconds, totalSeconds, shortestSeconds } = value as Record<string, unknown>;
  if (typeof longestSeconds !== "number" || !Number.isFinite(longestSeconds) || longestSeconds < 0 ||
      typeof totalSeconds !== "number" || !Number.isFinite(totalSeconds) || totalSeconds < longestSeconds) return null;
  if (shortestSeconds !== undefined && (typeof shortestSeconds !== "number" || !Number.isFinite(shortestSeconds)
    || shortestSeconds < 0 || shortestSeconds > longestSeconds)) return null;
  return { longestSeconds, totalSeconds, ...(shortestSeconds !== undefined && { shortestSeconds }) };
}

export function createExplanationHandler(explain: Explain) {
  return async (request: Request): Promise<Response> => {
    const body = await readJsonBody(request);
    const people = body?.people;
    const selected = readMetric(body?.selected);
    const comparison = body?.comparison === null ? null : readMetric(body?.comparison);
    if (typeof people !== "number" || !Number.isInteger(people) || people < 2 || people > 6
      || !selected || (!comparison && body?.comparison !== null)) {
      return errorResponse("VALIDATION");
    }

    // 모델에 전달할 수 있는 입력은 인원과 시간 수치뿐이다.
    const metrics = { people, selected, comparison };
    const focus = await explain(metrics).catch(() => null);
    const calculated = comparison && selected.totalSeconds < comparison.totalSeconds ? "total"
      : comparison && selected.longestSeconds < comparison.longestSeconds ? "longest" : "balance";
    const result: ExplanationResult = focus && explanationFocuses.includes(focus)
      ? { source: "ai", focus }
      : { source: "calculated", focus: calculated };
    return json(result);
  };
}
