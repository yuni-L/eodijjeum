// 약속 장소 추천 API의 계약. 서버와 브라우저가 함께 쓴다.
// 요청에는 참여자 이름을 넣지 않는다. id는 화면이 참여자를 다시 찾는 데만 쓴다.

import type { Coordinates, JourneyData } from "./journey";

export type RecommendationParticipant = {
  id: string;
  origin: Coordinates;
  returnTo: Coordinates;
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
  maxRoundTripSeconds: number;
  totalRoundTripSeconds: number;
  participants: RecommendedParticipant[];
};

export type RecommendationResult = {
  // 화면에 보여 줄 후보. 가장 공평한 곳이 먼저 오고, 최대 2곳이다.
  // 가장 공평한 곳과 가장 빠른 곳이 같으면 공평성 차순위 후보를 두 번째로 둔다(있을 때만).
  candidates: RecommendedCandidate[];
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

// 첫 버전의 호출 상한: 후보 4곳 × 최대 6명 × 왕복 2방향 = 48회. 동시에 6개까지 조회한다.
// 기획서 초안의 8곳보다 적다. 앱 전체 호출 예산 장치가 생기면 다시 정한다.
export const recommendationCandidateLimit = 4;
export const recommendationConcurrency = 6;
