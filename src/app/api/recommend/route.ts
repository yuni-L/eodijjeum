// POST /api/recommend: 참여자별 이동 수단에 맞는 왕복 경로로 후보를 비교한다.
import { getKakaoTransitRoutes } from "@/server/kakao";
import { getKakaoDrivingRoutes } from "@/server/driving";
import { createRecommendHandler } from "@/server/recommendation-api";

export const POST = createRecommendHandler(getKakaoTransitRoutes, { includeDetails: true, getDrivingRoutes: getKakaoDrivingRoutes });
