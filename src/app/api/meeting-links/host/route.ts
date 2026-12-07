// POST /api/meeting-links/host (Authorization: Bearer <hostToken>): 목록 조회·수정과 추천.
import { shareHandlers } from "@/server/share-routes";

export const POST = shareHandlers.host;
