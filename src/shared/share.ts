// 참여 링크 API의 계약. 서버와 브라우저가 함께 쓴다.
//
// - 모든 요청은 POST JSON이다. 주소(query)에는 비밀 값을 넣지 않는다. 손님에게 주는 /join/<inviteToken> 화면 주소만 예외다.
// - hostToken은 생성 응답에서 한 번만 준다. 주최자 요청은 Authorization: Bearer <hostToken>으로 보낸다.
// - 주최자에게 돌려주는 링크 제출자 정보는 id, 이름, 이동 수단이다. 출발지·귀가지, 정류장 이름, 길찾기 URL, 경로 좌표는 주지 않는다.
// - 실패는 { error: { code, message } }. 토큰이 틀리면 404(NOT_FOUND), 만료면 410(EXPIRED), 인원이 차면 409(FULL).

import type { TravelMode } from "./journey";
import type { DirectParticipant, MeetingInfo } from "./meeting";
import type { RecommendationResult } from "./recommendation";

export type LinkParticipant = { kind: "link"; id: string; name: string; travelMode?: TravelMode };

export type SharedParticipant = ({ kind: "direct" } & DirectParticipant) | LinkParticipant;

export type SharedRoster = {
  meeting: MeetingInfo;
  // ISO 8601(UTC). 이 시각이 지나면 모임과 제출 정보를 지운다.
  expiresAt: string;
  // 직접 입력한 참여자가 먼저(주최자가 보낸 순서), 링크 제출자가 뒤(제출 순서)에 온다.
  participants: SharedParticipant[];
};

// POST /api/meeting-links
export type CreateMeetingLinkRequest = { meeting: MeetingInfo; participants: DirectParticipant[] };
export type CreateMeetingLinkResponse = { hostToken: string; inviteToken: string; roster: SharedRoster };

// POST /api/meeting-links/host (Authorization: Bearer <hostToken>)
// recommend 말고는 모두 SharedRoster를 돌려준다. delete는 없는 id여도 현재 목록을 돌려준다.
export type HostAction =
  | { action: "roster" }
  | { action: "update-meeting"; meeting: MeetingInfo }
  | { action: "replace-direct"; participants: DirectParticipant[] }
  | { action: "delete"; id: string }
  | { action: "recommend" };

// 추천에 쓴 참여자 목록과 결과는 같은 시점의 것이다. 추천 도중 손님이 제출해도 둘이 어긋나지 않는다.
export type HostRecommendResponse = { result: RecommendationResult; roster: SharedRoster };

// POST /api/meeting-links/join
export type JoinInfoRequest = { inviteToken: string; action: "info" };
export type JoinInfoResponse = { meeting: MeetingInfo; expiresAt: string; full: boolean };

// returnTo가 null이면 출발지로 돌아간다.
export type JoinSubmission = Pick<DirectParticipant, "name" | "origin" | "returnTo" | "travelMode">;
// submissionId는 브라우저가 제출 화면마다 한 번 만든다. 같은 값으로 다시 보내면 한 번만 반영한다(재시도 안전).
export type JoinSubmitRequest = {
  inviteToken: string;
  action: "submit";
  submissionId: string;
  participant: JoinSubmission;
};
export type JoinSubmitResponse = { status: "submitted" };

// 토큰은 32바이트 난수를 base64url로 쓴 43자다.
export const shareTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const submissionIdPattern = /^[A-Za-z0-9_-]{8,64}$/;
