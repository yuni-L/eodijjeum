// 장소 검색·경로 조회 Route Handler의 본체. 카카오 호출은 인수로 받아 테스트에서 바꿔 끼운다.
// 이 파일은 비밀 값을 읽지 않으므로 server-only를 두지 않는다. 키를 읽는 kakao.ts는 route.ts에서만 연결한다.

import type {
  ApiErrorCode,
  ApiErrorResponse,
  Coordinates,
  JourneyData,
  JourneyLeg,
  JourneyRoute,
  JourneyStep,
  KakaoPlace,
  PlaceSearchData,
  WalkingDistance,
} from "@/shared/journey";
import { isValidCoordinates, placeQueryMaxLength, placeQueryMinLength } from "@/shared/journey";
import type { KakaoHttpError, KakaoPlaceResponse, KakaoTransitResponse } from "./kakao-response";

type RequestFailure = KakaoHttpError | { kind: "timeout" } | { kind: "configuration" };

export type PlaceSearchResult = KakaoPlaceResponse | RequestFailure;
export type TransitResult = KakaoTransitResponse | RequestFailure;

export type SearchPlaces = (query: string) => Promise<PlaceSearchResult>;
export type GetTransitRoutes = (start: Coordinates, end: Coordinates) => Promise<TransitResult>;

// 요청 본문은 짧은 JSON만 받는다. Content-Length가 크면 읽지 않고, 스트림은 이 바이트 수를 넘는 순간 읽기를 멈춘다.
const maxBodyBytes = 2048;

const noStore = { "Cache-Control": "no-store" };

const errorStatus: Record<ApiErrorCode, number> = {
  VALIDATION: 400,
  QUOTA_EXCEEDED: 429,
  UPSTREAM_TIMEOUT: 504,
  UPSTREAM_ERROR: 502,
  CONFIGURATION: 503,
};

const errorMessage: Record<ApiErrorCode, string> = {
  VALIDATION: "요청 내용을 확인해 주세요.",
  QUOTA_EXCEEDED: "오늘 조회할 수 있는 양을 모두 썼어요. 잠시 뒤 다시 시도해 주세요.",
  UPSTREAM_TIMEOUT: "응답이 늦어지고 있어요. 잠시 뒤 다시 시도해 주세요.",
  UPSTREAM_ERROR: "지금은 조회할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
  CONFIGURATION: "지금은 조회할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
};

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: noStore });
}

export function errorResponse(code: ApiErrorCode): Response {
  const body: ApiErrorResponse = { error: { code, message: errorMessage[code] } };
  return json(body, errorStatus[code]);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

async function readLimitedText(request: Request): Promise<string | undefined> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBodyBytes) return undefined;
  if (!request.body) return undefined;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBodyBytes) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
  } catch {
    return undefined;
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | undefined> {
  const text = await readLimitedText(request);
  if (!text) return undefined;
  try {
    return record(JSON.parse(text));
  } catch {
    return undefined;
  }
}

export function parsePlaceQuery(body: Record<string, unknown> | undefined): string | undefined {
  const query = body?.query;
  if (typeof query !== "string") return undefined;
  const trimmed = query.trim();
  if (trimmed.length < placeQueryMinLength || trimmed.length > placeQueryMaxLength) return undefined;
  return trimmed;
}

export function parseCoordinates(value: unknown): Coordinates | undefined {
  const item = record(value);
  const lat = item?.lat;
  const lng = item?.lng;
  if (typeof lat !== "number" || typeof lng !== "number") return undefined;
  if (!isValidCoordinates(lat, lng)) return undefined;
  // 입력 객체를 그대로 쓰지 않고 허용한 두 필드만 새 객체로 만든다.
  return { lat, lng };
}

export function parseJourneyRequest(body: Record<string, unknown> | undefined) {
  const origin = parseCoordinates(body?.origin);
  const meeting = parseCoordinates(body?.meeting);
  const returnTo = parseCoordinates(body?.returnTo);
  if (!origin || !meeting || !returnTo) return undefined;
  return { origin, meeting, returnTo };
}

function toPlace(place: KakaoPlace): KakaoPlace {
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    location: { lat: place.location.lat, lng: place.location.lng },
  };
}

function toWalking(walking: WalkingDistance): WalkingDistance {
  return walking.kind === "known" ? { kind: "known", meters: walking.meters } : { kind: walking.kind };
}

function toStep(step: JourneyStep): JourneyStep {
  if (step.mode === "WALKING") {
    return { mode: "WALKING", durationSeconds: step.durationSeconds, distanceMeters: step.distanceMeters };
  }
  return {
    mode: step.mode,
    durationSeconds: step.durationSeconds,
    vehicleNames: [...step.vehicleNames],
    boardAt: step.boardAt,
    alightAt: step.alightAt,
    guidance: step.guidance,
  };
}

function toRoute(route: JourneyRoute): JourneyRoute {
  return {
    durationSeconds: route.durationSeconds,
    transfers: route.transfers,
    walking: toWalking(route.walking),
    steps: route.steps.map(toStep),
    stepsComplete: route.stepsComplete,
  };
}

// 본인 조회 응답. 시간·환승·도보와 구간(이동 수단, 노선, 탄 곳·내린 곳, 안내)을 허용 필드만 골라 새 객체로 만든다.
// 지도 좌표(segments)는 내보내지 않는다. 정류장 이름과 안내는 위치를 드러내므로 주최자용 응답에는 이 함수를 쓰지 않는다.
export function toJourneyLeg(result: TransitResult): JourneyLeg {
  if (result.kind === "ok") {
    return {
      kind: "ok",
      alternatives: result.routes.map(toRoute),
      directionsUrl: result.directionsUrl,
    };
  }
  return { kind: result.kind };
}

export async function safeTransit(getRoutes: GetTransitRoutes, start: Coordinates, end: Coordinates): Promise<JourneyLeg> {
  try {
    return toJourneyLeg(await getRoutes(start, end));
  } catch {
    return { kind: "upstream-error" };
  }
}

function placeFailureCode(kind: Exclude<PlaceSearchResult["kind"], "ok">): ApiErrorCode {
  switch (kind) {
    case "quota":
      return "QUOTA_EXCEEDED";
    case "timeout":
      return "UPSTREAM_TIMEOUT";
    case "configuration":
      return "CONFIGURATION";
    case "upstream-error":
      return "UPSTREAM_ERROR";
  }
}

export function createPlacesHandler(searchPlaces: SearchPlaces) {
  return async function POST(request: Request): Promise<Response> {
    const query = parsePlaceQuery(await readJsonBody(request));
    if (!query) return errorResponse("VALIDATION");

    let result: PlaceSearchResult;
    try {
      result = await searchPlaces(query);
    } catch {
      return errorResponse("UPSTREAM_ERROR");
    }
    if (result.kind !== "ok") return errorResponse(placeFailureCode(result.kind));

    const data: PlaceSearchData = { places: result.places.map(toPlace) };
    return json(data);
  };
}

export function createJourneysHandler(getRoutes: GetTransitRoutes) {
  return async function POST(request: Request): Promise<Response> {
    const input = parseJourneyRequest(await readJsonBody(request));
    if (!input) return errorResponse("VALIDATION");

    // 가는 편과 돌아오는 편은 방향이 달라 따로 조회한다. 한쪽 실패가 다른 쪽 결과를 지우지 않는다.
    const [outbound, returning] = await Promise.all([
      safeTransit(getRoutes, input.origin, input.meeting),
      safeTransit(getRoutes, input.meeting, input.returnTo),
    ]);
    const data: JourneyData = { outbound, returning };
    return json(data);
  };
}
