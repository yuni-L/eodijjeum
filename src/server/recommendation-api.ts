// POST /api/recommend의 본체. 카카오 호출은 인수로 받아 테스트에서 바꿔 끼운다.
// 비밀 값을 읽지 않으므로 server-only를 두지 않는다. 키를 읽는 kakao.ts는 route.ts에서만 연결한다.
//
// 호출 상한: 후보 recommendationCandidateLimit곳 × 참여자 × 왕복. 같은 방향·같은 좌표 쌍은 한 번만 조회한다.
// 한도(quota) 응답을 받거나 요청이 중단되면 아직 시작하지 않은 조회는 건너뛴다. 이미 시작한 조회는 끝까지 기다린다.
// 앱 전체 호출 예산과 사용자별 실행 제한은 아직 없다.

import { candidateStations, type CandidateStation } from "@/engine/candidate-stations";
import { evaluateCandidate, pickCandidates, selectCandidateStations } from "@/engine/recommendation";
import type { Coordinates, JourneyLeg } from "@/shared/journey";
import { maxParticipants, minParticipants } from "@/shared/meeting";
import {
  recommendationCandidateLimit,
  recommendationConcurrency,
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
    ids.add(id);
    // 이름 등 계약 밖 필드는 버리고 허용한 필드만 새 객체로 만든다.
    participants.push({ id, origin, returnTo });
  }
  return participants;
}

function pairKey(start: Coordinates, end: Coordinates): string {
  return `${start.lat},${start.lng}>${end.lat},${end.lng}`;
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
};

export function createRecommendHandler(getRoutes: GetTransitRoutes, options: RecommendOptions = {}) {
  const stations = options.stations ?? candidateStations;
  const candidateLimit = options.candidateLimit ?? recommendationCandidateLimit;
  const concurrency = options.concurrency ?? recommendationConcurrency;

  return async function POST(request: Request): Promise<Response> {
    const participants = parseRecommendationRequest(await readJsonBody(request));
    if (!participants) return errorResponse("VALIDATION");

    const selected = selectCandidateStations(participants, stations, candidateLimit);

    // 후보 순서대로 방향별 조회 목록을 만든다. 한도에 걸리면 앞 후보부터 완성될 가능성이 높아진다.
    const tasks: { key: string; start: Coordinates; end: Coordinates }[] = [];
    const queued = new Set<string>();
    for (const station of selected) {
      for (const person of participants) {
        for (const [start, end] of [[person.origin, station.location], [station.location, person.returnTo]] as const) {
          const key = pairKey(start, end);
          if (queued.has(key)) continue;
          queued.add(key);
          tasks.push({ key, start, end });
        }
      }
    }

    const legs = new Map<string, JourneyLeg>();
    let quotaReached = false;
    await runLimited(tasks, concurrency, async (task) => {
      if (quotaReached || request.signal.aborted) return;
      const leg = await safeTransit(getRoutes, task.start, task.end);
      if (leg.kind === "quota") quotaReached = true;
      legs.set(task.key, leg);
    });

    const compared: RecommendedCandidate[] = [];
    let unavailableCandidates = 0;
    for (const station of selected) {
      const evaluation = evaluateCandidate(station, participants, (person) => ({
        outbound: legs.get(pairKey(person.origin, station.location)),
        returning: legs.get(pairKey(station.location, person.returnTo)),
      }));
      if (evaluation.kind === "compared") compared.push(evaluation.candidate);
      else if (evaluation.kind === "unavailable") unavailableCandidates += 1;
    }

    // 비교할 후보가 하나도 없을 때: 확인하지 못한 후보가 있으면 오류로 알리고, 모두 경로 없음이면 빈 결과를 준다.
    if (compared.length === 0 && unavailableCandidates > 0) {
      const kinds = new Set([...legs.values()].map((leg) => leg.kind));
      if (quotaReached) return errorResponse("QUOTA_EXCEEDED");
      if (kinds.has("configuration")) return errorResponse("CONFIGURATION");
      if (kinds.has("timeout") && !kinds.has("upstream-error")) return errorResponse("UPSTREAM_TIMEOUT");
      return errorResponse("UPSTREAM_ERROR");
    }

    const pick = pickCandidates(compared);
    const result: RecommendationResult = {
      candidates: pick.candidates,
      estimatedCandidates: selected.length,
      comparedCandidates: compared.length,
      unavailableCandidates,
      quotaReached,
      fairId: pick.fairId,
      fastestId: pick.fastestId,
    };
    return json(result);
  };
}
