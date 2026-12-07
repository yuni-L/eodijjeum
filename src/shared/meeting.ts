// 주최자가 직접 입력하는 참여자 목록의 규칙. 화면 상태(메모리)에서만 쓰는 순수 함수다.
// 참여 링크를 붙일 때도 같은 참여자 모양과 인원 규칙을 쓸 수 있게 저장 방식과 분리했다.

import { isValidCoordinates, type KakaoPlace, type TravelMode } from "./journey";

export type MeetingInfo = {
  name: string;
  date: string;
  time: string;
};

export function meetingSummary({ name, date, time }: MeetingInfo) {
  const [, month, day] = date.split("-");
  const [hour, minutes] = time.split(":");
  const hours = Number(hour);
  const schedule = [
    date && `${Number(month)}월 ${Number(day)}일`,
    time && `${hours < 12 ? "오전" : "오후"} ${hours % 12 || 12}:${minutes}`,
  ].filter(Boolean).join(" ");
  return [name, schedule].filter(Boolean).join(" · ");
}

// returnTo가 null이면 출발지와 같은 곳으로 돌아간다.
export type DirectParticipant = {
  id: string;
  name: string;
  origin: KakaoPlace;
  returnTo: KakaoPlace | null;
  travelMode?: TravelMode;
};

export type ParticipantDraft = {
  name: string;
  origin: KakaoPlace | null;
  sameReturn: boolean;
  returnTo: KakaoPlace | null;
  travelMode?: TravelMode;
};

export type ParticipantSaveAction = { kind: "add" | "edit"; id: string };

export const minParticipants = 2;
export const maxParticipants = 6;

function isUsablePlace(place: KakaoPlace | null): place is KakaoPlace {
  return place !== null && isValidCoordinates(place.location.lat, place.location.lng);
}

function trimmedName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function canSaveParticipant(draft: ParticipantDraft): boolean {
  if (trimmedName(draft.name) === null) return false;
  if (!isUsablePlace(draft.origin)) return false;
  return draft.sameReturn || isUsablePlace(draft.returnTo);
}

export function canAddParticipant(participants: readonly unknown[]): boolean {
  return participants.length < maxParticipants;
}

export function hasEnoughParticipants(participants: readonly unknown[]): boolean {
  return participants.length >= minParticipants && participants.length <= maxParticipants;
}

// 수정 화면을 열 때 저장된 참여자를 입력 상태로 되돌린다.
export function participantToDraft(participant: DirectParticipant): ParticipantDraft {
  return {
    name: participant.name,
    origin: participant.origin,
    sameReturn: participant.returnTo === null,
    returnTo: participant.returnTo,
    ...(participant.travelMode && { travelMode: participant.travelMode }),
  };
}

// 저장할 수 없는 경우(입력 오류, 추가인데 이미 있는 id, 수정인데 없는 id, 6명 초과)에는 받은 배열을 그대로 돌려준다.
// 바뀌었을 때만 새 배열을 만들므로, 화면은 참조가 같은지로 저장 여부를 알 수 있다.
export function saveDirectParticipant(
  participants: readonly DirectParticipant[],
  draft: ParticipantDraft,
  action: ParticipantSaveAction,
): readonly DirectParticipant[] {
  const name = trimmedName(draft.name);
  if (name === null || !isUsablePlace(draft.origin)) return participants;
  if (!draft.sameReturn && !isUsablePlace(draft.returnTo)) return participants;

  const participant: DirectParticipant = {
    id: action.id,
    name,
    origin: draft.origin,
    returnTo: draft.sameReturn ? null : draft.returnTo,
    ...(draft.travelMode && { travelMode: draft.travelMode }),
  };
  const index = participants.findIndex((item) => item.id === action.id);

  if (action.kind === "add") {
    if (index !== -1 || !canAddParticipant(participants)) return participants;
    return [...participants, participant];
  }

  if (index === -1) return participants;
  const next = [...participants];
  next[index] = participant;
  return next;
}

export function removeDirectParticipant(
  participants: readonly DirectParticipant[],
  id: string,
): readonly DirectParticipant[] {
  return participants.some((item) => item.id === id)
    ? participants.filter((item) => item.id !== id)
    : participants;
}
