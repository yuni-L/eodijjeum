import type { Coordinates, JourneyRoute, JourneyStep, KakaoPlace, WalkingDistance } from "@/shared/journey";

// 좌표·장소·도보·구간 타입은 shared/journey.ts가 유일한 원본이다. 기존 import 경로를 위해 다시 내보낸다.
export type { Coordinates, JourneyStep, KakaoPlace, WalkingDistance };

type TransitMode = "BUS" | "SUBWAY" | "WALKING";

// 화면에 보내는 경로(JourneyRoute)에 서버 안에서만 쓰는 지도 좌표를 더한 모양.
export type TransitRoute = JourneyRoute & {
  segments: { mode: TransitMode; points: Coordinates[] }[];
};

type UpstreamError = { kind: "upstream-error" };

export type KakaoPlaceResponse =
  | { kind: "ok"; places: KakaoPlace[] }
  | UpstreamError;

export type KakaoTransitResponse =
  | { kind: "ok"; routes: TransitRoute[]; directionsUrl: string | null }
  | { kind: "same-point" }
  | { kind: "no-route" }
  | UpstreamError;

export type KakaoHttpError = { kind: "quota" } | UpstreamError;

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function nonnegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function coordinates(lng: unknown, lat: unknown): Coordinates | undefined {
  if (typeof lng !== "number" || typeof lat !== "number") return undefined;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return undefined;
  return { lat, lng };
}

function coordinateNumber(value: unknown): number | undefined {
  return typeof value === "string" && value.trim() ? Number(value) : undefined;
}

function parsePlace(value: unknown): KakaoPlace | undefined {
  const item = record(value);
  if (!item || typeof item.id !== "string" || !item.id || typeof item.place_name !== "string" || !item.place_name) {
    return undefined;
  }

  const location = coordinates(coordinateNumber(item.x), coordinateNumber(item.y));
  if (!location) return undefined;

  const roadAddress = typeof item.road_address_name === "string" ? item.road_address_name.trim() : "";
  const address = roadAddress || (typeof item.address_name === "string" ? item.address_name : "");

  return { id: item.id, name: item.place_name, address, location };
}

export function normalizePlaceResponse(body: unknown): KakaoPlaceResponse {
  const documents = record(body)?.documents;
  if (!Array.isArray(documents)) return { kind: "upstream-error" };

  const places = documents.map(parsePlace).filter((place) => place !== undefined);
  if (documents.length > 0 && places.length === 0) return { kind: "upstream-error" };
  return { kind: "ok", places };
}

function transitMode(value: unknown): TransitMode | undefined {
  if (value === "BUS" || value === "SUBWAY" || value === "WALKING") return value;
  return undefined;
}

function segmentPoints(path: unknown): Coordinates[] {
  const points = record(path)?.points;
  if (!Array.isArray(points)) return [];

  const parsed: Coordinates[] = [];
  for (const point of points) {
    const coordinate = Array.isArray(point) ? coordinates(point[0], point[1]) : undefined;
    if (!coordinate) return [];
    parsed.push(coordinate);
  }
  return parsed;
}

function nonEmptyText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function stopName(value: unknown): string | null {
  return nonEmptyText(record(value)?.name);
}

function parseStep(mode: TransitMode, properties: Record<string, unknown> | undefined): JourneyStep {
  const time = properties?.time;
  const durationSeconds = nonnegativeNumber(time) ? time : null;

  if (mode === "WALKING") {
    const distance = properties?.distance;
    return { mode, durationSeconds, distanceMeters: nonnegativeNumber(distance) ? distance : null };
  }

  const vehicles = Array.isArray(properties?.vehicles) ? properties.vehicles : [];
  const vehicleNames = vehicles
    .map((vehicle) => nonEmptyText(record(vehicle)?.name))
    .filter((name) => name !== null);

  // 탄 곳과 내린 곳은 정류장 목록의 실제 첫 항목과 끝 항목에서만 읽는다.
  // 그 항목의 이름이 비어 있으면 중간 정류장으로 대신하지 않고 null로 둔다.
  const stops = Array.isArray(properties?.stops) ? properties.stops : [];
  const boardAt = stops.length > 0 ? stopName(stops[0]) : null;
  const alightAt = stops.length > 1 ? stopName(stops[stops.length - 1]) : null;

  return { mode, durationSeconds, vehicleNames, boardAt, alightAt, guidance: nonEmptyText(properties?.guidance) };
}

function parseRoute(value: unknown): TransitRoute | undefined {
  const route = record(value);
  const properties = record(route?.properties);
  const durationSeconds = properties?.totalTime;
  const transfers = properties?.transfers;
  if (!nonnegativeNumber(durationSeconds) || !nonnegativeNumber(transfers) || !Number.isInteger(transfers)) {
    return undefined;
  }

  const rawSteps = Array.isArray(route?.steps) ? route.steps : [];
  const steps: JourneyStep[] = [];
  const segments: TransitRoute["segments"] = [];
  let missing = rawSteps.length === 0;
  let unknownStep = false;
  let sawWalking = false;
  let walkMeters = 0;

  for (const value of rawSteps) {
    const step = record(value);
    const stepProperties = record(step?.properties);
    const mode = transitMode(stepProperties?.type);
    if (!mode) {
      missing = true;
      unknownStep = true;
      continue;
    }

    steps.push(parseStep(mode, stepProperties));
    segments.push({ mode, points: segmentPoints(step?.path) });
    if (mode !== "WALKING") continue;

    sawWalking = true;
    const distance = stepProperties?.distance;
    if (nonnegativeNumber(distance)) {
      walkMeters += distance;
    } else {
      missing = true;
    }
  }

  let walking: WalkingDistance = { kind: "no-walking-steps" };
  if (missing) walking = { kind: "missing" };
  else if (sawWalking) walking = { kind: "known", meters: walkMeters };

  const stepsComplete = rawSteps.length > 0 && !unknownStep;
  return { durationSeconds, transfers, walking, steps, stepsComplete, segments };
}

function kakaoMapUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.origin !== "https://map.kakao.com" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function normalizeTransitResponse(body: unknown): KakaoTransitResponse {
  const payload = record(body);
  const status = payload?.status;
  if (status === "EQUAL_POINTS") return { kind: "same-point" };
  if (status === "NO_RESULTS" || status === "STARTNODES_NULL" || status === "ENDNODES_NULL") {
    return { kind: "no-route" };
  }
  if (status !== "OK" || !Array.isArray(payload?.routes)) return { kind: "upstream-error" };

  const routes = payload.routes.map(parseRoute).filter((route) => route !== undefined);
  if (routes.length === 0) return { kind: "upstream-error" };

  return { kind: "ok", routes, directionsUrl: kakaoMapUrl(record(payload.properties)?.landingURL) };
}

export function normalizeKakaoHttpError(status: number, body: unknown): KakaoHttpError {
  const code = record(body)?.code;
  if (status === 429 || (status === 400 && (code === -10 || code === "-10"))) return { kind: "quota" };
  return { kind: "upstream-error" };
}
