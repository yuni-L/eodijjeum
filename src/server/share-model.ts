// 참여 링크 모임의 규칙. 저장 방식·네트워크·Next.js를 쓰지 않는 순수 함수다.
// 상태(ShareState)를 받아 새 상태를 돌려주고, 저장은 share-store.ts가 맡는다.
// 토큰은 해시로만 다룬다. 원래 토큰은 저장하지 않는다.

import type { ApiErrorCode, Coordinates, JourneyLeg, KakaoPlace } from "@/shared/journey";
import { maxParticipants, type DirectParticipant, type MeetingInfo } from "@/shared/meeting";
import type { RecommendationParticipant, RecommendationResult, RecommendedCandidate } from "@/shared/recommendation";
import type { JoinSubmission, SharedRoster } from "@/shared/share";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const kstOffsetMs = 9 * hourMs;

// 만료: 약속 날짜가 오늘(KST) 이후면 약속 다음 날이 끝나는 시각, 단 만든 때부터 최대 7일.
// 날짜가 없거나 지났으면 만든 때부터 72시간.
export const fallbackLinkLifetimeMs = 72 * hourMs;
export const maxLinkLifetimeMs = 7 * dayMs;
// 만료된 모임은 데이터를 지우고 토큰 해시만 남겨, 그동안은 404 대신 410(만료)으로 알린다.
export const tombstoneRetentionMs = 30 * dayMs;
// 개인용 단일 프로세스 기준의 동시 보관 상한.
export const maxActiveMeetings = 200;

type StoredDirect = { kind: "direct" } & DirectParticipant;
type StoredLink = { kind: "link"; submissionId: string } & DirectParticipant;
export type StoredParticipant = StoredDirect | StoredLink;

export type MeetingRecord = {
  hostHash: string;
  inviteHash: string;
  meeting: MeetingInfo;
  createdAt: string;
  expiresAt: string;
  participants: StoredParticipant[];
  // 한 번 받은 submissionId. 주최자가 지운 뒤 같은 재시도가 와도 다시 넣지 않는다.
  submissionIds: string[];
};

export type Tombstone = { hostHash: string; inviteHash: string; expiresAt: string };

export type ShareState = { version: 1; meetings: MeetingRecord[]; tombstones: Tombstone[] };

export type ShareErrorCode = Extract<ApiErrorCode, "VALIDATION" | "NOT_FOUND" | "EXPIRED" | "FULL" | "QUOTA_EXCEEDED">;
export type Outcome<T> = { ok: true; value: T } | { ok: false; code: ShareErrorCode };

const fail = (code: ShareErrorCode): { ok: false; code: ShareErrorCode } => ({ ok: false, code });

export function emptyShareState(): ShareState {
  return { version: 1, meetings: [], tombstones: [] };
}

export function linkExpiry(meeting: MeetingInfo, now: Date): Date {
  const nowMs = now.getTime();
  const fallback = new Date(nowMs + fallbackLinkLifetimeMs);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(meeting.date);
  if (!match) return fallback;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const dateUtc = Date.UTC(year, month - 1, day);
  const check = new Date(dateUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return fallback;

  const meetingDayStart = dateUtc - kstOffsetMs;
  const todayStart = Math.floor((nowMs + kstOffsetMs) / dayMs) * dayMs - kstOffsetMs;
  if (meetingDayStart < todayStart) return fallback;
  return new Date(Math.min(meetingDayStart + 2 * dayMs, nowMs + maxLinkLifetimeMs));
}

// 만료된 모임을 지우고(토큰 해시만 남김), 보관 기간이 지난 흔적도 지운다. 바뀐 것이 없으면 같은 객체를 돌려준다.
export function pruneExpired(state: ShareState, now: Date): ShareState {
  const nowMs = now.getTime();
  const expired = state.meetings.filter((record) => Date.parse(record.expiresAt) <= nowMs);
  const keptTombstones = state.tombstones.filter((item) => Date.parse(item.expiresAt) + tombstoneRetentionMs > nowMs);
  if (expired.length === 0 && keptTombstones.length === state.tombstones.length) return state;
  return {
    version: 1,
    meetings: state.meetings.filter((record) => Date.parse(record.expiresAt) > nowMs),
    tombstones: [
      ...keptTombstones,
      ...expired.map(({ hostHash, inviteHash, expiresAt }) => ({ hostHash, inviteHash, expiresAt })),
    ],
  };
}

// 다음에 정리할 시각(모임 만료 또는 흔적 삭제). 없으면 null.
export function nextCleanupAt(state: ShareState): number | null {
  const times = [
    ...state.meetings.map((record) => Date.parse(record.expiresAt)),
    ...state.tombstones.map((item) => Date.parse(item.expiresAt) + tombstoneRetentionMs),
  ];
  return times.length > 0 ? Math.min(...times) : null;
}

export type TokenField = "hostHash" | "inviteHash";

export function findMeeting(state: ShareState, field: TokenField, hash: string, now: Date): Outcome<number> {
  const index = state.meetings.findIndex((record) => record[field] === hash);
  if (index !== -1) {
    return Date.parse(state.meetings[index].expiresAt) > now.getTime() ? { ok: true, value: index } : fail("EXPIRED");
  }
  return state.tombstones.some((item) => item[field] === hash) ? fail("EXPIRED") : fail("NOT_FOUND");
}

function copyPlace(place: KakaoPlace): KakaoPlace {
  return { id: place.id, name: place.name, address: place.address, location: { lat: place.location.lat, lng: place.location.lng } };
}

function copyDirect(participant: DirectParticipant): StoredDirect {
  return {
    kind: "direct",
    id: participant.id,
    name: participant.name,
    origin: copyPlace(participant.origin),
    returnTo: participant.returnTo ? copyPlace(participant.returnTo) : null,
    ...(participant.travelMode && { travelMode: participant.travelMode }),
  };
}

// 주최자 목록에 링크 제출자의 표시 이름과 이동 수단을 남긴다.
export function toRoster(record: MeetingRecord): SharedRoster {
  return {
    meeting: { ...record.meeting },
    expiresAt: record.expiresAt,
    participants: record.participants.map((participant) =>
      participant.kind === "direct" ? copyDirect(participant) : {
        kind: "link", id: participant.id, name: participant.name,
        ...(participant.travelMode && { travelMode: participant.travelMode }),
      },
    ),
  };
}

function withRecord(state: ShareState, index: number, record: MeetingRecord): ShareState {
  const meetings = [...state.meetings];
  meetings[index] = record;
  return { ...state, meetings };
}

function hasDuplicateIds(participants: readonly { id: string }[]): boolean {
  return new Set(participants.map((item) => item.id)).size !== participants.length;
}

export type NewMeeting = {
  hostHash: string;
  inviteHash: string;
  meeting: MeetingInfo;
  participants: readonly DirectParticipant[];
};

export function createMeeting(state: ShareState, input: NewMeeting, now: Date): Outcome<{ state: ShareState; record: MeetingRecord }> {
  if (input.participants.length > maxParticipants || hasDuplicateIds(input.participants)) return fail("VALIDATION");
  if (state.meetings.length >= maxActiveMeetings) return fail("QUOTA_EXCEEDED");
  const record: MeetingRecord = {
    hostHash: input.hostHash,
    inviteHash: input.inviteHash,
    meeting: { ...input.meeting },
    createdAt: now.toISOString(),
    expiresAt: linkExpiry(input.meeting, now).toISOString(),
    participants: input.participants.map(copyDirect),
    submissionIds: [],
  };
  return { ok: true, value: { state: { ...state, meetings: [...state.meetings, record] }, record } };
}

// 모임 정보만 바꾼다. 만료 시각은 처음 정한 값을 유지한다.
export function updateMeeting(state: ShareState, index: number, meeting: MeetingInfo): { state: ShareState; record: MeetingRecord } {
  const record = { ...state.meetings[index], meeting: { ...meeting } };
  return { state: withRecord(state, index, record), record };
}

// 직접 입력 참여자 전체를 바꾼다. 링크 제출자는 그대로 두고 뒤에 이어 붙인다.
export function replaceDirect(
  state: ShareState,
  index: number,
  participants: readonly DirectParticipant[],
): Outcome<{ state: ShareState; record: MeetingRecord }> {
  const current = state.meetings[index];
  const links = current.participants.filter((participant) => participant.kind === "link");
  if (hasDuplicateIds([...participants, ...links])) return fail("VALIDATION");
  if (participants.length + links.length > maxParticipants) return fail("FULL");
  const record = { ...current, participants: [...participants.map(copyDirect), ...links] };
  return { ok: true, value: { state: withRecord(state, index, record), record } };
}

export function removeParticipant(state: ShareState, index: number, id: string): { state: ShareState; record: MeetingRecord } {
  const current = state.meetings[index];
  if (!current.participants.some((participant) => participant.id === id)) return { state, record: current };
  const record = { ...current, participants: current.participants.filter((participant) => participant.id !== id) };
  return { state: withRecord(state, index, record), record };
}

export function submitParticipant(
  state: ShareState,
  index: number,
  input: { submissionId: string; linkId: string; participant: JoinSubmission },
): Outcome<ShareState> {
  const current = state.meetings[index];
  if (current.submissionIds.includes(input.submissionId)) return { ok: true, value: state };
  if (current.participants.length >= maxParticipants) return fail("FULL");
  if (current.participants.some((participant) => participant.id === input.linkId)) return fail("VALIDATION");
  const link: StoredLink = {
    kind: "link",
    submissionId: input.submissionId,
    id: input.linkId,
    name: input.participant.name,
    origin: copyPlace(input.participant.origin),
    returnTo: input.participant.returnTo ? copyPlace(input.participant.returnTo) : null,
    ...(input.participant.travelMode && { travelMode: input.participant.travelMode }),
  };
  const record: MeetingRecord = {
    ...current,
    participants: [...current.participants, link],
    submissionIds: [...current.submissionIds, input.submissionId],
  };
  return { ok: true, value: withRecord(state, index, record) };
}

export function recommendationInputs(record: MeetingRecord): RecommendationParticipant[] {
  return record.participants.map((participant) => {
    const origin: Coordinates = { ...participant.origin.location };
    const returnTo: Coordinates = { ...(participant.returnTo ?? participant.origin).location };
    return { id: participant.id, origin, returnTo, ...(participant.travelMode && { travelMode: participant.travelMode }) };
  });
}

// 링크 제출자 경로의 허용 목록: 대안별 시간·환승·도보·주행 거리만 남긴다.
// 구간·정류장 이름·안내, 길찾기 URL, 지도 좌표 등 나머지는 새 객체에 옮기지 않는다. 나중에 생기는 필드도 자동으로 빠진다.
function redactLeg(leg: JourneyLeg): JourneyLeg {
  if (leg.kind !== "ok") return { kind: leg.kind };
  return {
    kind: "ok",
    directionsUrl: null,
    alternatives: leg.alternatives.map((route) => ({
      durationSeconds: route.durationSeconds,
      transfers: route.transfers,
      walking: route.walking.kind === "known" ? { kind: "known", meters: route.walking.meters } : { kind: route.walking.kind },
      ...(route.drivingDistanceMeters !== undefined && { drivingDistanceMeters: route.drivingDistanceMeters }),
      steps: [],
      stepsComplete: false,
    })),
  };
}

// 주최자에게 보내는 후보 한 곳. 후보·참여자 필드도 허용 목록으로 새로 만든다.
// 직접 입력 참여자(주최자가 넣은 값)의 경로는 그대로 두고, 링크 제출자의 경로만 줄인다.
export function redactCandidateForHost(candidate: RecommendedCandidate, linkIds: ReadonlySet<string>): RecommendedCandidate {
  return {
    id: candidate.id,
    name: candidate.name,
    location: { lat: candidate.location.lat, lng: candidate.location.lng },
    maxRoundTripSeconds: candidate.maxRoundTripSeconds,
    totalRoundTripSeconds: candidate.totalRoundTripSeconds,
    participants: candidate.participants.map((participant) => ({
      id: participant.id,
      roundTripSeconds: participant.roundTripSeconds,
      journey: linkIds.has(participant.id)
        ? { outbound: redactLeg(participant.journey.outbound), returning: redactLeg(participant.journey.returning) }
        : participant.journey,
    })),
  };
}

// 결과의 최상위도 허용 목록이다. 후보 배열 필드를 새로 추가하면 여기서 redactCandidateForHost로 옮겨야 응답에 나간다.
export function redactLinkedJourneys(result: RecommendationResult, linkIds: ReadonlySet<string>): RecommendationResult {
  return {
    candidates: result.candidates.map((candidate) => redactCandidateForHost(candidate, linkIds)),
    ...(result.eligibleCandidates
      ? { eligibleCandidates: result.eligibleCandidates.map((candidate) => redactCandidateForHost(candidate, linkIds)) }
      : {}),
    ...(result.routeCheck && { routeCheck: {
      id: result.routeCheck.id,
      name: result.routeCheck.name,
      location: { lat: result.routeCheck.location.lat, lng: result.routeCheck.location.lng },
      participants: result.routeCheck.participants.map(({ id, journey }) => ({
        id,
        journey: linkIds.has(id) ? { outbound: redactLeg(journey.outbound), returning: redactLeg(journey.returning) } : journey,
      })),
    } }),
    estimatedCandidates: result.estimatedCandidates,
    comparedCandidates: result.comparedCandidates,
    unavailableCandidates: result.unavailableCandidates,
    quotaReached: result.quotaReached,
    fairId: result.fairId,
    fastestId: result.fastestId,
  };
}
