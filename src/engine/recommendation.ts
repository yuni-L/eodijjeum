// 약속 장소 추천 계산. 네트워크·저장소·Next.js를 쓰지 않는 순수 함수다.
//
// 첫 버전의 기준(기획서 3장 가중치 공식은 아직 쓰지 않는다):
// - 참여자 한 사람의 왕복 = 가는 편 최단 시간 + 돌아오는 편 최단 시간(같은 지점이면 0초)
// - 가장 공평한 곳 = 가장 긴 왕복이 가장 짧은 곳 → 같으면 왕복 합계 → 후보 id
// - 가장 빠른 곳 = 왕복 합계가 가장 짧은 곳 → 같으면 가장 긴 왕복 → 후보 id
// 환승·도보는 순위에 쓰지 않는다. 도보 정보가 없는 경로가 많아 같은 기준으로 비교할 수 없기 때문이다.

import type { Coordinates, JourneyData, JourneyLeg } from "@/shared/journey";
import type { RecommendationParticipant, RecommendedCandidate, RecommendedParticipant } from "@/shared/recommendation";
import type { CandidateStation } from "./candidate-stations";

const earthRadiusMeters = 6_371_000;

export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusMeters * Math.asin(Math.min(1, Math.sqrt(h)));
}

// 1차 후보 선정(기획서 3장): 참여자마다 출발지→후보→귀가지 직선거리를 구하고,
// 가장 먼 사람 70% + 평균 30%가 작은 순서로 limit곳을 고른다. 같으면 후보 id 순서.
export function selectCandidateStations(
  participants: readonly RecommendationParticipant[],
  stations: readonly CandidateStation[],
  limit: number,
): CandidateStation[] {
  if (participants.length === 0 || limit <= 0) return [];
  return stations
    .map((station) => {
      const distances = participants.map(
        (person) => distanceMeters(person.origin, station.location) + distanceMeters(station.location, person.returnTo),
      );
      const longest = Math.max(...distances);
      const average = distances.reduce((sum, value) => sum + value, 0) / distances.length;
      return { station, score: longest * 0.7 + average * 0.3 };
    })
    .sort((a, b) => a.score - b.score || a.station.id.localeCompare(b.station.id))
    .slice(0, limit)
    .map((item) => item.station);
}

type LegOutcome = { kind: "seconds"; seconds: number } | { kind: "no-route" } | { kind: "unavailable" };

function legOutcome(leg: JourneyLeg | undefined): LegOutcome {
  if (!leg) return { kind: "unavailable" };
  switch (leg.kind) {
    case "same-point":
      return { kind: "seconds", seconds: 0 };
    case "no-route":
      return { kind: "no-route" };
    case "ok": {
      if (leg.alternatives.length === 0) return { kind: "unavailable" };
      return { kind: "seconds", seconds: Math.min(...leg.alternatives.map((route) => route.durationSeconds)) };
    }
    default:
      return { kind: "unavailable" };
  }
}

export type CandidateEvaluation =
  | { kind: "compared"; candidate: RecommendedCandidate }
  | { kind: "no-route" }
  | { kind: "unavailable" };

// 후보 한 곳을 평가한다. journeyOf가 undefined를 주는 방향은 조회하지 못한 것으로 본다.
// 한 방향이라도 경로가 없다고 확인되면 다른 방향의 장애와 상관없이 그 후보는 no-route다(이미 쓸 수 없다고 확정됐으므로).
export function evaluateCandidate(
  station: CandidateStation,
  participants: readonly RecommendationParticipant[],
  journeyOf: (participant: RecommendationParticipant) => Partial<JourneyData>,
): CandidateEvaluation {
  const people: RecommendedParticipant[] = [];
  let unavailable = false;
  let noRoute = false;

  for (const participant of participants) {
    const journey = journeyOf(participant);
    const outbound = legOutcome(journey.outbound);
    const returning = legOutcome(journey.returning);
    for (const outcome of [outbound, returning]) {
      if (outcome.kind === "no-route") noRoute = true;
      if (outcome.kind === "unavailable") unavailable = true;
    }
    if (outbound.kind === "seconds" && returning.kind === "seconds" && journey.outbound && journey.returning) {
      people.push({
        id: participant.id,
        journey: { outbound: journey.outbound, returning: journey.returning },
        roundTripSeconds: outbound.seconds + returning.seconds,
      });
    }
  }

  if (noRoute) return { kind: "no-route" };
  if (unavailable || people.length !== participants.length) return { kind: "unavailable" };

  const roundTrips = people.map((person) => person.roundTripSeconds);
  return {
    kind: "compared",
    candidate: {
      id: station.id,
      name: station.name,
      maxRoundTripSeconds: Math.max(...roundTrips),
      totalRoundTripSeconds: roundTrips.reduce((sum, value) => sum + value, 0),
      participants: people,
    },
  };
}

function byFairness(a: RecommendedCandidate, b: RecommendedCandidate): number {
  return (
    a.maxRoundTripSeconds - b.maxRoundTripSeconds ||
    a.totalRoundTripSeconds - b.totalRoundTripSeconds ||
    a.id.localeCompare(b.id)
  );
}

function bySpeed(a: RecommendedCandidate, b: RecommendedCandidate): number {
  return (
    a.totalRoundTripSeconds - b.totalRoundTripSeconds ||
    a.maxRoundTripSeconds - b.maxRoundTripSeconds ||
    a.id.localeCompare(b.id)
  );
}

export type CandidatePick = {
  candidates: RecommendedCandidate[];
  fairId: string | null;
  fastestId: string | null;
};

// 카드 최대 2곳: 가장 공평한 곳을 먼저 두고, 가장 빠른 곳이 다르면 그곳을, 같으면 공평성 차순위를 둔다.
export function pickCandidates(compared: readonly RecommendedCandidate[]): CandidatePick {
  if (compared.length === 0) return { candidates: [], fairId: null, fastestId: null };
  const fairOrder = [...compared].sort(byFairness);
  const fair = fairOrder[0];
  const fastest = [...compared].sort(bySpeed)[0];
  const second = fastest.id !== fair.id ? fastest : fairOrder[1];
  return {
    candidates: second ? [fair, second] : [fair],
    fairId: fair.id,
    fastestId: fastest.id,
  };
}
