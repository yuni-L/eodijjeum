// POST /api/meeting-links, /host, /join의 본체. 저장소·카카오 호출·시각·난수는 인수로 받아 테스트에서 바꿔 끼운다.
// 로그에는 오류 종류만 남기고 이름·위치·토큰은 남기지 않는다.

import { createHash, randomBytes } from "node:crypto";
import { isTravelMode, type ApiErrorCode, type KakaoPlace } from "@/shared/journey";
import { maxParticipants, type DirectParticipant, type MeetingInfo } from "@/shared/meeting";
import {
  shareTokenPattern,
  submissionIdPattern,
  type CreateMeetingLinkResponse,
  type HostRecommendResponse,
  type JoinInfoResponse,
  type JoinSubmission,
  type JoinSubmitResponse,
} from "@/shared/share";
import { errorResponse, json, parseCoordinates, readJsonBody, type GetTransitRoutes } from "./journey-api";
import { runRecommendation, type RecommendOptions } from "./recommendation-api";
import {
  createMeeting,
  findMeeting,
  recommendationInputs,
  redactLinkedJourneys,
  removeParticipant,
  replaceDirect,
  submitParticipant,
  toRoster,
  updateMeeting,
  type MeetingRecord,
  type Outcome,
  type ShareState,
  type TokenField,
} from "./share-model";
import type { ShareStore } from "./share-store";

// 참여자 6명이 출발지·귀가지 장소를 모두 담아도 들어가는 크기.
const shareMaxBodyBytes = 16 * 1024;
const idMaxLength = 64;
const placeTextMaxLength = 200;

export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ---- 입력 검사: 허용한 필드만 새 객체로 만든다 ----

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function text(value: unknown, max: number, allowEmpty = false): string | undefined {
  if (typeof value !== "string" || value.length > max) return undefined;
  return allowEmpty || value.length > 0 ? value : undefined;
}

function personName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parsePlace(value: unknown): KakaoPlace | undefined {
  const item = record(value);
  const id = text(item?.id, idMaxLength);
  const name = text(item?.name, placeTextMaxLength);
  const address = text(item?.address, placeTextMaxLength, true);
  const location = parseCoordinates(item?.location);
  if (id === undefined || name === undefined || address === undefined || !location) return undefined;
  return { id, name, address, location };
}

function parseOptionalPlace(value: unknown): KakaoPlace | null | undefined {
  return value === null ? null : parsePlace(value);
}

function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

export function parseMeeting(value: unknown): MeetingInfo | undefined {
  const item = record(value);
  const name = item?.name;
  const date = item?.date;
  const time = item?.time;
  if (typeof name !== "string" || typeof date !== "string" || typeof time !== "string") return undefined;
  if (date !== "" && !validDate(date)) return undefined;
  if (time !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  return { name, date, time };
}

function parseDirectParticipants(value: unknown): DirectParticipant[] | undefined {
  if (!Array.isArray(value) || value.length > maxParticipants) return undefined;
  const participants: DirectParticipant[] = [];
  for (const entry of value) {
    const item = record(entry);
    const id = text(item?.id, idMaxLength);
    const participant = parseSubmission(item);
    if (id === undefined || !participant) return undefined;
    participants.push({ id, ...participant });
  }
  return new Set(participants.map((item) => item.id)).size === participants.length ? participants : undefined;
}

function parseSubmission(value: unknown): JoinSubmission | undefined {
  const item = record(value);
  const name = personName(item?.name);
  const origin = parsePlace(item?.origin);
  const returnTo = parseOptionalPlace(item?.returnTo);
  const travelMode = item?.travelMode;
  if (name === undefined || !origin || returnTo === undefined) return undefined;
  if (travelMode !== undefined && !isTravelMode(travelMode)) return undefined;
  return { name, origin, returnTo, ...(travelMode && { travelMode }) };
}

function bearerToken(request: Request): string | undefined {
  const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(request.headers.get("authorization") ?? "");
  return match && shareTokenPattern.test(match[1]) ? match[1] : undefined;
}

// ---- 핸들러 ----

export type ShareApiDeps = {
  getStore: () => ShareStore;
  getRoutes: GetTransitRoutes;
  newToken?: () => string;
  recommend?: RecommendOptions;
};

class ShareFailure extends Error {
  constructor(readonly code: ApiErrorCode) {
    super(code);
  }
}

function unwrap<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new ShareFailure(outcome.code);
  return outcome.value;
}

async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ShareFailure) return errorResponse(error.code);
    console.error("[meeting-links] storage error", (error as NodeJS.ErrnoException)?.code ?? (error as Error)?.name);
    return errorResponse("CONFIGURATION");
  }
}

function locate(state: ShareState, field: TokenField, token: string, now: Date): number {
  return unwrap(findMeeting(state, field, hashShareToken(token), now));
}

export function createShareHandlers(deps: ShareApiDeps) {
  const newToken = deps.newToken ?? newShareToken;
  // 링크 제출자 id는 토큰과 별개의 난수다(토큰 일부를 드러내지 않는다).
  const linkId = () => `link-${randomBytes(12).toString("base64url")}`;

  async function create(request: Request): Promise<Response> {
    const body = await readJsonBody(request, shareMaxBodyBytes);
    const meeting = parseMeeting(body?.meeting);
    const participants = parseDirectParticipants(body?.participants);
    if (!meeting || !participants) return errorResponse("VALIDATION");

    return guarded(async () => {
      const hostToken = newToken();
      const inviteToken = newToken();
      const created = await deps.getStore().transact((state, now) => {
        const value = unwrap(
          createMeeting(state, { hostHash: hashShareToken(hostToken), inviteHash: hashShareToken(inviteToken), meeting, participants }, now),
        );
        return { state: value.state, value: value.record };
      });
      const response: CreateMeetingLinkResponse = { hostToken, inviteToken, roster: toRoster(created) };
      return json(response);
    });
  }

  async function host(request: Request): Promise<Response> {
    const token = bearerToken(request);
    if (!token) return errorResponse("NOT_FOUND");
    const body = await readJsonBody(request, shareMaxBodyBytes);
    const action = body?.action;
    const store = () => deps.getStore();

    // 목록을 바꾸거나 읽는 동작: 결과 목록을 돌려준다.
    const withChange = (change: (state: ShareState, index: number) => { state: ShareState; record: MeetingRecord }) =>
      guarded(async () => {
        const updated = await store().transact((state, now) => {
          const next = change(state, locate(state, "hostHash", token, now));
          return { state: next.state, value: next.record };
        });
        return json(toRoster(updated));
      });

    switch (action) {
      case "roster":
        return guarded(async () => {
          const found = await store().transact((state, now) => ({ value: state.meetings[locate(state, "hostHash", token, now)] }));
          return json(toRoster(found));
        });
      case "update-meeting": {
        const meeting = parseMeeting(body?.meeting);
        if (!meeting) return errorResponse("VALIDATION");
        return withChange((state, index) => updateMeeting(state, index, meeting));
      }
      case "replace-direct": {
        const participants = parseDirectParticipants(body?.participants);
        if (!participants) return errorResponse("VALIDATION");
        return withChange((state, index) => unwrap(replaceDirect(state, index, participants)));
      }
      case "delete": {
        const id = text(body?.id, idMaxLength);
        if (id === undefined) return errorResponse("VALIDATION");
        return withChange((state, index) => removeParticipant(state, index, id));
      }
      case "recommend":
        return guarded(async () => {
          // 같은 시점의 목록으로 계산하고 그 목록을 함께 돌려준다.
          const snapshot = await store().transact((state, now) => ({ value: state.meetings[locate(state, "hostHash", token, now)] }));
          if (snapshot.participants.length < 2) return errorResponse("VALIDATION");
          const outcome = await runRecommendation(recommendationInputs(snapshot), deps.getRoutes, request.signal, deps.recommend);
          if (!outcome.ok) return errorResponse(outcome.code);
          const linkIds = new Set(snapshot.participants.filter((item) => item.kind === "link").map((item) => item.id));
          const response: HostRecommendResponse = {
            result: redactLinkedJourneys(outcome.result, linkIds),
            roster: toRoster(snapshot),
          };
          return json(response);
        });
      default:
        return errorResponse("VALIDATION");
    }
  }

  async function join(request: Request): Promise<Response> {
    const body = await readJsonBody(request, shareMaxBodyBytes);
    if (!body) return errorResponse("VALIDATION");
    const token = body.inviteToken;
    if (typeof token !== "string" || !shareTokenPattern.test(token)) return errorResponse("NOT_FOUND");

    if (body.action === "info") {
      return guarded(async () => {
        const found = await deps.getStore().transact((state, now) => ({ value: state.meetings[locate(state, "inviteHash", token, now)] }));
        const response: JoinInfoResponse = {
          meeting: { ...found.meeting },
          expiresAt: found.expiresAt,
          full: found.participants.length >= maxParticipants,
        };
        return json(response);
      });
    }

    if (body.action === "submit") {
      const submissionId = body.submissionId;
      const participant = parseSubmission(body.participant);
      if (typeof submissionId !== "string" || !submissionIdPattern.test(submissionId) || !participant) {
        return errorResponse("VALIDATION");
      }
      return guarded(async () => {
        await deps.getStore().transact((state, now) => {
          const index = locate(state, "inviteHash", token, now);
          const taken = new Set(state.meetings[index].participants.map((item) => item.id));
          let id = linkId();
          for (let attempt = 0; taken.has(id) && attempt < 5; attempt += 1) id = linkId();
          if (taken.has(id)) throw new Error("link id collision");
          return { state: unwrap(submitParticipant(state, index, { submissionId, linkId: id, participant })), value: undefined };
        });
        const response: JoinSubmitResponse = { status: "submitted" };
        return json(response);
      });
    }

    return errorResponse("VALIDATION");
  }

  return { create, host, join };
}
