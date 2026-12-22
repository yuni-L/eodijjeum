// POST /api/meeting-links/join: 손님이 모임 정보를 보고 출발지·귀가지를 제출한다.
import { shareHandlers } from "@/server/share-routes";

export const POST = shareHandlers.join;
