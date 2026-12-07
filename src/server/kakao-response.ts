export type Coordinates = { lat: number; lng: number };

export type KakaoPlace = {
  id: string;
  name: string;
  address: string;
  location: Coordinates;
};

type TransitMode = "BUS" | "SUBWAY" | "WALKING";

export type WalkingDistance =
  | { kind: "known"; meters: number }
  | { kind: "no-walking-steps" }
  | { kind: "missing" };

export type TransitRoute = {
  durationSeconds: number;
  transfers: number;
  walking: WalkingDistance;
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

function parseRoute(value: unknown): TransitRoute | undefined {
  const route = record(value);
  const properties = record(route?.properties);
  const durationSeconds = properties?.totalTime;
  const transfers = properties?.transfers;
  if (!nonnegativeNumber(durationSeconds) || !nonnegativeNumber(transfers) || !Number.isInteger(transfers)) {
    return undefined;
  }

  const steps = Array.isArray(route?.steps) ? route.steps : [];
  const segments: TransitRoute["segments"] = [];
  let missing = steps.length === 0;
  let sawWalking = false;
  let walkMeters = 0;

  for (const value of steps) {
    const step = record(value);
    const stepProperties = record(step?.properties);
    const mode = transitMode(stepProperties?.type);
    if (!mode) {
      missing = true;
      continue;
    }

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

  return { durationSeconds, transfers, walking, segments };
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
