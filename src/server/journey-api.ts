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
import { compareJourneyAlternatives } from "@/shared/route-comparison";
import type { KakaoHttpError, KakaoPlaceResponse, KakaoTransitResponse, TransitRoute } from "./kakao-response";

type RequestFailure = KakaoHttpError | { kind: "timeout" } | { kind: "configuration" };

export type PlaceSearchResult = KakaoPlaceResponse | RequestFailure;
export type TransitResult = KakaoTransitResponse | RequestFailure;

export type SearchPlaces = (query: string) => Promise<PlaceSearchResult>;
export type GetTransitRoutes = (start: Coordinates, end: Coordinates) => Promise<TransitResult>;

// 요청 본문은 짧은 JSON만 받는다. Content-Length가 크면 읽지 않고, 스트림은 이 바이트 수를 넘는 순간 읽기를 멈춘다.
// 참여 링크처럼 장소 정보를 여러 개 담는 API는 readJsonBody에 더 큰 상한을 따로 넘긴다.
const defaultMaxBodyBytes = 2048;

const noStore = { "Cache-Control": "no-store" };

const errorStatus: Record<ApiErrorCode, number> = {
  VALIDATION: 400,
  QUOTA_EXCEEDED: 429,
  UPSTREAM_TIMEOUT: 504,
  UPSTREAM_ERROR: 502,
  CONFIGURATION: 503,
  NOT_FOUND: 404,
  EXPIRED: 410,
  FULL: 409,
};

const errorMessage: Record<ApiErrorCode, string> = {
  VALIDATION: "요청 내용을 확인해 주세요.",
  QUOTA_EXCEEDED: "오늘 조회할 수 있는 양을 모두 썼어요. 잠시 뒤 다시 시도해 주세요.",
  UPSTREAM_TIMEOUT: "응답이 늦어지고 있어요. 잠시 뒤 다시 시도해 주세요.",
  UPSTREAM_ERROR: "지금은 조회할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
  CONFIGURATION: "지금은 조회할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
  NOT_FOUND: "링크를 찾을 수 없어요. 주소를 확인해 주세요.",
  EXPIRED: "링크가 만료됐어요.",
  FULL: "참여 인원이 다 찼어요.",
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

async function readLimitedText(request: Request, maxBodyBytes: number): Promise<string | undefined> {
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

export async function readJsonBody(
  request: Request,
  maxBodyBytes = defaultMaxBodyBytes,
): Promise<Record<string, unknown> | undefined> {
  const text = await readLimitedText(request, maxBodyBytes);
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

function toRoute(route: TransitRoute, includeMap: boolean): JourneyRoute {
  return {
    durationSeconds: route.durationSeconds,
    transfers: route.transfers,
    walking: toWalking(route.walking),
    ...(route.drivingDistanceMeters !== undefined && { drivingDistanceMeters: route.drivingDistanceMeters }),
    steps: route.steps.map(toStep),
    stepsComplete: route.stepsComplete,
    ...(includeMap && {
      mapSegments: route.segments
        .filter(({ points }) => points.length > 0)
        .map(({ mode, points }) => ({ mode, points })),
    }),
  };
}

function visibleMapRoutes(routes: readonly TransitRoute[]) {
  const featured = compareJourneyAlternatives(routes).map(({ route }) => route);
  const shortWalk = routes.flatMap((route) => route.walking.kind === "known"
    ? [{ route, meters: route.walking.meters }] : [])
    .sort((a, b) => a.meters - b.meters || a.route.durationSeconds - b.route.durationSeconds)[0];
  return shortWalk ? [...featured, shortWalk.route] : featured;
}

// 본인 조회 응답. 시간·환승·도보와 구간(이동 수단, 노선, 탄 곳·내린 곳, 안내)을 허용 필드만 골라 새 객체로 만든다.
// 지도 좌표와 정류장 이름은 위치를 드러내므로 참여 링크 제출자의 주최자용 응답은 별도로 정리한다.
export function toJourneyLeg(result: TransitResult, includeMap = false): JourneyLeg {
  if (result.kind === "ok") {
    const mappedRoutes = includeMap ? visibleMapRoutes(result.routes) : [];
    return {
      kind: "ok",
      alternatives: result.routes.map((route) => toRoute(route, mappedRoutes.includes(route))),
      directionsUrl: result.directionsUrl,
    };
  }
  return { kind: result.kind };
}

export async function safeTransit(getRoutes: GetTransitRoutes, start: Coordinates, end: Coordinates, includeMap = false): Promise<JourneyLeg> {
  try {
    return toJourneyLeg(await getRoutes(start, end), includeMap);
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

export function createJourneysHandler(getRoutes: GetTransitRoutes, includeMap = false) {
  return async function POST(request: Request): Promise<Response> {
    const input = parseJourneyRequest(await readJsonBody(request));
    if (!input) return errorResponse("VALIDATION");

    // 가는 편과 돌아오는 편은 방향이 달라 따로 조회한다. 한쪽 실패가 다른 쪽 결과를 지우지 않는다.
    const [outbound, returning] = await Promise.all([
      safeTransit(getRoutes, input.origin, input.meeting, includeMap),
      safeTransit(getRoutes, input.meeting, input.returnTo, includeMap),
    ]);
    const data: JourneyData = { outbound, returning };
    return json(data);
  };
}
