import type { hostScreens } from "@/components/preview/HostPreview";
import type { recommendationScreens } from "@/components/preview/RecommendationPreview";

export type HostScreen = (typeof hostScreens)[number];
export type RecommendationScreen = (typeof recommendationScreens)[number];

export const hostLabels = {
  create: "모임 만들기",
  people: "참여자 관리",
  direct: "참여자 직접 입력",
  share: "링크 복사 완료",
  loading: "경로 확인 중",
  "join-empty": "링크 참여 첫 화면",
  join: "링크로 이동 정보 입력",
  submitted: "제출 완료",
  expired: "참여 링크 만료",
  full: "참여 인원 마감",
  "too-few": "참여자 부족",
  "new-data": "참여자 목록 변경",
} satisfies Record<HostScreen, string>;

export const recommendationLabels = {
  results: "추천 결과 · 기본 경로",
  "results-wang": "추천 결과 · 왕십리역",
  "results-three": "추천 후보 세 곳",
  care: "추천 결과 · 배려 경로",
  "detail-eul": "경로 상세 · 을지로3가역 기본",
  "detail-wang": "경로 상세 · 왕십리역",
  "detail-care": "경로 상세 · 을지로3가역 배려",
  "ai-wait": "추천 설명 준비 중",
  "care-blocked": "배려 반영 불가",
  partial: "일부 후보 확인",
  "no-route": "추천 후보 없음",
  unavailable: "경로 조회 불가",
} satisfies Record<RecommendationScreen, string>;
