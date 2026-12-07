import "server-only";

import { getKakaoRestApiKey } from "./env";
import { getRouteBudget, reserveRouteCall, type RouteBudgetRefusal } from "./route-budget";
import {
  normalizeKakaoHttpError,
  normalizePlaceResponse,
  normalizeTransitResponse,
  type Coordinates,
  type KakaoHttpError,
  type KakaoPlaceResponse,
  type KakaoTransitResponse,
} from "./kakao-response";

type KakaoRequestError = KakaoHttpError | { kind: "timeout" } | { kind: "configuration" };

const requestTimeoutMilliseconds = 5000;

async function requestKakao<T>(
  path: string,
  params: Record<string, string>,
  normalize: (body: unknown) => T,
  // 키를 확인한 뒤, 실제로 요청하기 직전에 부른다. 거절하면 요청하지 않고 그 결과를 돌려준다.
  reserve?: () => Promise<RouteBudgetRefusal | undefined>,
): Promise<T | KakaoRequestError> {
  const key = getKakaoRestApiKey();
  if (!key) return { kind: "configuration" };
  const refusal = await reserve?.();
  if (refusal) return refusal;

  const url = new URL(path, "https://dapi.kakao.com");
  url.search = new URLSearchParams(params).toString();
  const signal = AbortSignal.timeout(requestTimeoutMilliseconds);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json", Authorization: `KakaoAK ${key}` },
      redirect: "error",
      signal,
    });
    if (response.status === 429) return { kind: "quota" };

    const body: unknown = await response.json();
    return response.ok ? normalize(body) : normalizeKakaoHttpError(response.status, body);
  } catch {
    return signal.aborted ? { kind: "timeout" } : { kind: "upstream-error" };
  }
}

export async function searchKakaoPlaces(query: string): Promise<KakaoPlaceResponse | KakaoRequestError> {
  const trimmed = query.trim();
  if (!trimmed) return { kind: "ok", places: [] };
  return requestKakao("/v2/local/search/keyword.json", { query: trimmed }, normalizePlaceResponse);
}

export async function getKakaoTransitRoutes(
  start: Coordinates,
  end: Coordinates,
): Promise<KakaoTransitResponse | KakaoRequestError> {
  if (start.lat === end.lat && start.lng === end.lng) return { kind: "same-point" };
  return requestKakao(
    "/v2/routing/publictraffic",
    { start_x: String(start.lng), start_y: String(start.lat), end_x: String(end.lng), end_y: String(end.lat) },
    normalizeTransitResponse,
    () => reserveRouteCall(getRouteBudget()),
  );
}
