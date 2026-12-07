import "server-only";

// 자동차 길찾기 실제 연결. 키는 KAKAO_MOBILITY_REST_API_KEY를 먼저, 없으면 KAKAO_REST_API_KEY를 쓴다.
// 호출 예산은 대중교통 경로 조회와 같은 하루 상한(EODIJJEUM_ROUTE_DAILY_LIMIT, route-budget.json)을 함께 쓴다.
// fetch는 호출 시점의 전역 fetch를 쓴다(테스트·QA 스텁이 바꿔 끼울 수 있게).

import { createDrivingClient, resolveDrivingKey } from "./driving-client";
import type { TransitResult } from "./journey-api";
import type { Coordinates } from "@/shared/journey";
import { getRouteBudget, reserveRouteCall } from "./route-budget";

const client = createDrivingClient({
  fetch: (input, init) => fetch(input, init),
  getKey: () => resolveDrivingKey(process.env),
  reserve: () => reserveRouteCall(getRouteBudget()),
});

export function getKakaoDrivingRoutes(start: Coordinates, end: Coordinates): Promise<TransitResult> {
  return client(start, end);
}
