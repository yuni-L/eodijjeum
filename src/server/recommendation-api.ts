// POST /api/recommend의 본체. 카카오 호출은 인수로 받아 테스트에서 바꿔 끼운다.
// 비밀 값을 읽지 않으므로 server-only를 두지 않는다. 키를 읽는 kakao.ts는 route.ts에서만 연결한다.
//
// 처음에는 후보 4곳을 조회하고, 모두 경로가 없을 때만 다음 4곳을 확인한다.
// 두 번의 조회에서 이동 수단·방향·좌표 쌍이 같으면 한 번만 호출한다.
// 한도(quota) 응답을 받거나 요청이 중단되면 아직 시작하지 않은 조회는 건너뛴다. 이미 시작한 조회는 끝까지 기다린다.
// 실제 카카오 호출은 별도의 일일 예산을 적용한다.

import { candidateStations, type CandidateStation } from "@/engine/candidate-stations";
import { evaluateCandidate, pickCandidates, selectCandidateStations } from "@/engine/recommendation";
import { isTravelMode, type Coordinates, type JourneyData, type JourneyLeg, type TravelMode } from "@/shared/journey";
import { maxParticipants, minParticipants } from "@/shared/meeting";
import {
  recommendationCandidateLimit,
  recommendationConcurrency,
  recommendationFallbackLimit,
  type CandidateRouteCheck,
  type RecommendationParticipant,
  type RecommendationResult,
  type RecommendedCandidate,
} from "@/shared/recommendation";
import { errorResponse, json, parseCoordinates, readJsonBody, safeTransit, type GetTransitRoutes } from "./journey-api";

const participantIdMaxLength = 64;

export function parseRecommendationRequest(
  body: Record<string, unknown> | undefined,
): RecommendationParticipant[] | undefined {
  const list = body?.participants;
  if (!Array.isArray(list) || list.length < minParticipants || list.length > maxParticipants) return undefined;

  const participants: RecommendationParticipant[] = [];
  const ids = new Set<string>();
  for (const value of list) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const item = value as Record<string, unknown>;
    const id = item.id;
    if (typeof id !== "string" || id.length === 0 || id.length > participantIdMaxLength || ids.has(id)) return undefined;
    const origin = parseCoordinates(item.origin);
    const returnTo = parseCoordinates(item.returnTo);
    if (!origin || !returnTo) return undefined;
    const travelMode = item.travelMode;
    if (travelMode !== undefined && !isTravelMode(travelMode)) return undefined;
    ids.add(id);
    // 이름 등 계약 밖 필드는 버리고 허용한 필드만 새 객체로 만든다.
    participants.push({ id, origin, returnTo, ...(travelMode && { travelMode }) });
  }
  return participants;
}

function pairKey(start: Coordinates, end: Coordinates, mode: TravelMode = "transit"): string {
  return `${mode}:${start.lat},${start.lng}>${end.lat},${end.lng}`;
}

async function runLimited<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await run(item);
    }
  });
  await Promise.all(workers);
}

export type RecommendOptions = {
  stations?: readonly CandidateStation[];
  candidateLimit?: number;
  concurrency?: number;
  includeDetails?: boolean;
  scheduleTimeoutMs?: number;
  getDrivingRoutes?: GetTransitRoutes;
};

export type RecommendationOutcome =
  | { ok: true; result: RecommendationResult }
  | { ok: false; code: "QUOTA_EXCEEDED" | "CONFIGURATION" | "UPSTREAM_TIMEOUT" | "UPSTREAM_ERROR" };

// 검증을 마친 참여자로 추천을 계산한다. /api/recommend와 참여 링크의 주최자 추천이 함께 쓴다.
export async function runRecommendation(
  participants: readonly RecommendationParticipant[],
  getRoutes: GetTransitRoutes,
  signal: AbortSignal,
  options: RecommendOptions = {},
): Promise<RecommendationOutcome> {
  const stations = options.stations ?? candidateStations;
  const candidateLimit = options.candidateLimit ?? recommendationCandidateLimit;
  const concurrency = options.concurrency ?? recommendationConcurrency;
  const deadline = performance.now() + (options.scheduleTimeoutMs ?? 15_000);

  const ranked = selectCandidateStations(participants, stations, candidateLimit + recommendationFallbackLimit, candidateLimit);
  const legs = new Map<string, JourneyLeg>();
  let quotaReached = false;
  let scheduleTimedOut = false;
  const compared: RecommendedCandidate[] = [];
  const rejected: CandidateRouteCheck[] = [];
  let estimatedCandidates = 0;
  let unavailableCandidates = 0;

  async function lookup(batch: readonly CandidateStation[]) {
    estimatedCandidates += batch.length;
    // 후보 순서대로 대기열을 채워 한도에 닿기 전 앞 후보부터 확인한다.
    const tasks = new Map<string, { start: Coordinates; end: Coordinates; mode: TravelMode }>();
    for (const station of batch) {
      for (const person of participants) {
        for (const [start, end] of [[person.origin, station.location], [station.location, person.returnTo]] as const) {
          const mode = person.travelMode ?? "transit";
          const key = pairKey(start, end, mode);
          if (!legs.has(key) && !tasks.has(key)) tasks.set(key, { start, end, mode });
        }
      }
    }
    await runLimited([...tasks], concurrency, async ([key, { start, end, mode }]) => {
      if (quotaReached || signal.aborted) return;
      if (performance.now() >= deadline) {
        scheduleTimedOut = true;
        return;
      }
      const lookupRoutes = mode === "driving" ? options.getDrivingRoutes : getRoutes;
      const leg = lookupRoutes ? await safeTransit(lookupRoutes, start, end, options.includeDetails) : { kind: "configuration" as const };
      if (leg.kind === "quota") quotaReached = true;
      legs.set(key, leg);
    });

    for (const station of batch) {
      const legsFor = (person: RecommendationParticipant) => ({
        outbound: legs.get(pairKey(person.origin, station.location, person.travelMode)),
        returning: legs.get(pairKey(station.location, person.returnTo, person.travelMode)),
      });
      const evaluation = evaluateCandidate(station, participants, legsFor);
      if (evaluation.kind === "compared") compared.push(evaluation.candidate);
      else if (evaluation.kind === "unavailable") unavailableCandidates += 1;
      else if (options.includeDetails) {
        const unavailableLeg: JourneyLeg = { kind: "upstream-error" };
        rejected.push({
          id: station.id,
          name: station.name,
          location: station.location,
          participants: participants.map((person) => {
            const { outbound, returning } = legsFor(person);
            return { id: person.id, journey: { outbound: outbound ?? unavailableLeg, returning: returning ?? unavailableLeg } };
          }),
        });
      }
    }
  }

  await lookup(ranked.slice(0, candidateLimit));
  if (compared.length === 0 && unavailableCandidates === 0 && !quotaReached && !signal.aborted) {
    await lookup(ranked.slice(candidateLimit));
  }

  // 비교할 후보가 하나도 없을 때: 확인하지 못한 후보가 있으면 오류로 알리고, 모두 경로 없음이면 빈 결과를 준다.
  if (compared.length === 0 && (unavailableCandidates > 0 || quotaReached)) {
    const kinds = new Set([...legs.values()].map((leg) => leg.kind));
    if (quotaReached) return { ok: false, code: "QUOTA_EXCEEDED" };
    if (kinds.has("configuration")) return { ok: false, code: "CONFIGURATION" };
    if (scheduleTimedOut || (kinds.has("timeout") && !kinds.has("upstream-error"))) return { ok: false, code: "UPSTREAM_TIMEOUT" };
    return { ok: false, code: "UPSTREAM_ERROR" };
  }

  const pick = pickCandidates(compared);
  const routeCheck = compared.length === 0 ? rejected.sort((a, b) => verifiedLegCount(b) - verifiedLegCount(a))[0] : undefined;
  return {
    ok: true,
    result: {
      candidates: pick.candidates,
      ...(options.includeDetails && { eligibleCandidates: compared }),
      ...(routeCheck && { routeCheck }),
      estimatedCandidates,
      comparedCandidates: compared.length,
      unavailableCandidates,
      quotaReached,
      fairId: pick.fairId,
      fastestId: pick.fastestId,
    },
  };
}

function verifiedLegCount(candidate: CandidateRouteCheck) {
  const verified = (leg: JourneyData["outbound"]) => leg.kind === "ok" || leg.kind === "same-point";
  return candidate.participants.reduce((count, { journey }) => count + Number(verified(journey.outbound)) + Number(verified(journey.returning)), 0);
}

export function createRecommendHandler(getRoutes: GetTransitRoutes, options: RecommendOptions = {}) {
  return async function POST(request: Request): Promise<Response> {
    const participants = parseRecommendationRequest(await readJsonBody(request));
    if (!participants) return errorResponse("VALIDATION");
    const outcome = await runRecommendation(participants, getRoutes, request.signal, options);
    return outcome.ok ? json(outcome.result) : errorResponse(outcome.code);
  };
}
