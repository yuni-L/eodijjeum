// POST /api/meeting-links: 모임 링크를 만든다. { meeting, participants } → { hostToken, inviteToken, roster }
import { shareHandlers } from "@/server/share-routes";

export const POST = shareHandlers.create;
