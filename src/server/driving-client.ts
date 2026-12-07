// 자동차 길찾기 호출부. fetch·키·예산을 인수로 받아 테스트에서 바꿔 끼운다(비밀 값을 직접 읽지 않는다).
// 실제 연결은 driving.ts가 한다.
//
// - 좌표가 국내 범위를 벗어나면 호출하지 않는다. 좌표가 같으면 호출하지 않고 same-point.
// - 키 확인 → 예산 차감 → 요청 순서. 키가 없거나 예산이 거절하면 요청하지 않는다(다시 시도하지 않음).
// - 키는 Authorization 헤더에만 담는다. 주소에는 좌표만 들어간다. 로그를 남기지 않는다.

import type { Coordinates } from "@/shared/journey";
import { isValidCoordinates } from "@/shared/journey";
import { kakaoDirectionsUrl } from "@/shared/kakao-directions";
import type { GetTransitRoutes, TransitResult } from "./journey-api";
import { normalizeDrivingHttpError, normalizeDrivingResponse } from "./driving-response";
import type { RouteBudgetRefusal } from "./route-budget";

export const drivingDirectionsUrl = "https://apis-navi.kakaomobility.com/v1/directions";
const defaultTimeoutMs = 5000;

// 남한과 주변 섬을 넉넉히 감싸는 범위. 이 밖의 좌표는 외부 API로 보내지 않는다.
const korea = { minLat: 33, maxLat: 39, minLng: 124, maxLng: 132 };

export function isWithinKorea({ lat, lng }: Coordinates): boolean {
  return (
    isValidCoordinates(lat, lng) && lat >= korea.minLat && lat <= korea.maxLat && lng >= korea.minLng && lng <= korea.maxLng
  );
}

// 자차 전용 키를 먼저 쓰고, 없으면 기존 카카오 REST 키를 쓴다.
export function resolveDrivingKey(env: Record<string, string | undefined>): string | undefined {
  return env.KAKAO_MOBILITY_REST_API_KEY?.trim() || env.KAKAO_REST_API_KEY?.trim() || undefined;
}

export type DrivingClientOptions = {
  fetch: (input: URL, init: RequestInit) => Promise<Response>;
  getKey: () => string | undefined;
  reserve: () => Promise<RouteBudgetRefusal | undefined>;
  timeoutMs?: number;
};

export function createDrivingClient(options: DrivingClientOptions): GetTransitRoutes {
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;

  return async function getDrivingRoutes(start: Coordinates, end: Coordinates): Promise<TransitResult> {
    if (!isWithinKorea(start) || !isWithinKorea(end)) return { kind: "upstream-error" };
    if (start.lat === end.lat && start.lng === end.lng) return { kind: "same-point" };

    const key = options.getKey();
    if (!key) return { kind: "configuration" };
    const refusal = await options.reserve();
    if (refusal) return refusal;

    const url = new URL(drivingDirectionsUrl);
    // 좌표 순서는 경도,위도다. 추천의 최단 시간 원칙에 맞춰 시간 우선 경로를 받고,
    // 요약만 받아 도로 좌표(sections)를 내려받지 않는다.
    url.search = new URLSearchParams({
      origin: `${start.lng},${start.lat}`,
      destination: `${end.lng},${end.lat}`,
      priority: "TIME",
      summary: "true",
    }).toString();
    const signal = AbortSignal.timeout(timeoutMs);

    try {
      const response = await options.fetch(url, {
        cache: "no-store",
        headers: { Accept: "application/json", Authorization: `KakaoAK ${key}` },
        redirect: "error",
        signal,
      });
      if (!response.ok) return normalizeDrivingHttpError(response.status);
      const result = normalizeDrivingResponse(await response.json());
      return result.kind === "ok" ? { ...result, directionsUrl: kakaoDirectionsUrl(start, end, "car") } : result;
    } catch {
      return signal.aborted ? { kind: "timeout" } : { kind: "upstream-error" };
    }
  };
}
