// POST /api/journeys: { origin, meeting, returnTo } → { outbound, returning }.
import { createJourneysHandler } from "@/server/journey-api";
import { getKakaoTransitRoutes } from "@/server/kakao";

export const POST = createJourneysHandler(getKakaoTransitRoutes, true);
