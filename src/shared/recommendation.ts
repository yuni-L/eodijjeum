// 약속 장소 추천 API의 계약. 서버와 브라우저가 함께 쓴다.
// 요청에는 참여자 이름을 넣지 않는다. id는 화면이 참여자를 다시 찾는 데만 쓴다.

import type { Coordinates, JourneyData, TravelMode } from "./journey";

export type RecommendationParticipant = {
  id: string;
  origin: Coordinates;
  returnTo: Coordinates;
  travelMode?: TravelMode;
};

export type RecommendationRequest = {
  participants: RecommendationParticipant[];
};

export type RecommendedParticipant = {
  id: string;
  journey: JourneyData;
  // 가는 편과 돌아오는 편에서 각각 가장 빠른 대안의 시간을 더한 값. 같은 지점이면 그 방향은 0초다.
  roundTripSeconds: number;
};

export type RecommendedCandidate = {
  id: string;
  name: string;
  location: Coordinates;
  maxRoundTripSeconds: number;
  totalRoundTripSeconds: number;
  participants: RecommendedParticipant[];
};

export type CandidateRouteCheck = {
  id: string;
  name: string;
  location: Coordinates;
  participants: { id: string; journey: JourneyData }[];
};

export type RecommendationResult = {
  // 화면에 보여 줄 후보. 가장 공평한 곳이 먼저 오고, 최대 2곳이다.
  // 가장 공평한 곳과 가장 빠른 곳이 같으면 공평성 차순위 후보를 두 번째로 둔다(있을 때만).
  candidates: RecommendedCandidate[];
  // 작은 배려는 같은 조회 결과에서 전체 비교 가능 후보를 다시 평가한다.
  eligibleCandidates?: RecommendedCandidate[];
  // 전원 왕복을 확인하지 못했을 때 주최자가 방향별 상태를 확인하는 참고 거점.
  routeCheck?: CandidateRouteCheck;
  // 경로를 조회하려고 고른 후보 수.
  estimatedCandidates: number;
  // 모든 참여자의 왕복 경로를 확인해 비교에 넣은 후보 수(카드 2곳을 고르기 전).
  comparedCandidates: number;
  // 장애·시간 초과·한도·조회 생략 때문에 확인하지 못한 후보 수.
  // 경로가 없다고 확인된 후보(no-route)는 세지 않는다. 화면은 이 값으로 "경로 없음"과 "조회 장애"를 구분한다.
  unavailableCandidates: number;
  // 조회 도중 사용량 한도에 걸려 남은 조회를 멈췄는지.
  quotaReached: boolean;
  fairId: string | null;
  fastestId: string | null;
};

// 기본 4곳에서 모두 경로 없음이 확인될 때만 다음 4곳을 조회한다.
export const recommendationCandidateLimit = 4;
export const recommendationFallbackLimit = 4;
export const recommendationConcurrency = 6;
