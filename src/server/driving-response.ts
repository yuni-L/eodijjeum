// 카카오모빌리티 자동차 길찾기(GET /v1/directions) 응답을 TransitResult 모양으로 바꾸는 순수 함수.
//
// 결과 코드(공식 레퍼런스 https://developers.kakaomobility.com/guide/navi-api/reference.html):
// - 0 성공: 요약의 duration(초)·distance(m)를 쓴다.
// - 104 출발지와 도착지가 5m 이내: same-point(0초). 근거리 때문에 후보 전체가 탈락하지 않게 한다.
// - 1 길 없음, 101~103 지점 주변 도로 탐색 불가, 105~107 교통 장애: no-route.
// - 그 밖의 코드는 의미를 단정하지 않고 upstream-error로 둔다.
// 허용한 값만 새 객체로 옮긴다. sections(도로 좌표·안내)는 읽지 않는다.

import type { KakaoTransitResponse, TransitRoute } from "./kakao-response";

type HttpFailure = { kind: "quota" } | { kind: "configuration" } | { kind: "upstream-error" };

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

const noRouteCodes = new Set([1, 101, 102, 103, 105, 106, 107]);

// 대중교통 경로와 같은 모양에 자차 거리를 더한다. 자차에는 환승·도보 구간·정류장이 없다.
export type DrivingRoute = TransitRoute & { drivingDistanceMeters: number };

export function normalizeDrivingResponse(body: unknown): KakaoTransitResponse {
  const routes = record(body)?.routes;
  if (!Array.isArray(routes) || routes.length === 0) return { kind: "upstream-error" };

  const first = record(routes[0]);
  const code = first?.result_code;
  if (code === 104) return { kind: "same-point" };
  if (typeof code === "number" && noRouteCodes.has(code)) return { kind: "no-route" };
  if (code !== 0) return { kind: "upstream-error" };

  const summary = record(first?.summary);
  const duration = summary?.duration;
  const distance = summary?.distance;
  if (!nonnegative(duration) || !nonnegative(distance)) return { kind: "upstream-error" };

  const route: DrivingRoute = {
    durationSeconds: duration,
    transfers: 0,
    walking: { kind: "no-walking-steps" },
    steps: [],
    stepsComplete: false,
    segments: [],
    drivingDistanceMeters: distance,
  };
  // JourneyAlternative에 drivingDistanceMeters가 추가되기 전에도 컴파일되도록 변수로 넘긴다.
  const driving: TransitRoute[] = [route];
  return { kind: "ok", routes: driving, directionsUrl: null };
}

// 429는 사용량 한도, 401·403은 키·권한·앱 설정 문제로 본다. 그 밖의 비정상 응답은 장애로 둔다.
export function normalizeDrivingHttpError(status: number): HttpFailure {
  if (status === 429) return { kind: "quota" };
  if (status === 401 || status === 403) return { kind: "configuration" };
  return { kind: "upstream-error" };
}
