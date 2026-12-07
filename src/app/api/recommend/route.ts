// POST /api/recommend: { participants: [{ id, origin, returnTo }] } → 추천 후보와 참여자별 왕복 경로.
import { getKakaoTransitRoutes } from "@/server/kakao";
import { createRecommendHandler } from "@/server/recommendation-api";

export const POST = createRecommendHandler(getKakaoTransitRoutes);
