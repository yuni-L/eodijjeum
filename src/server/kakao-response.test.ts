import { describe, expect, it } from "vitest";
import {
  normalizeKakaoHttpError,
  normalizePlaceResponse,
  normalizeTransitResponse,
} from "./kakao-response";

// 합성 데이터만 쓴다. 카카오 공식 문서의 응답 구조를 본떴고, 실제 응답·좌표·정류장 값은 넣지 않았다.
// 좌표는 [x(경도), y(위도)] 순서이고, 시간은 초, 거리는 미터다.

const directionsUrl = "https://map.kakao.com/example";

type StepInput = {
  type?: unknown;
  distance?: unknown;
  points?: unknown;
};

function step({ type, distance, points = [[127.0, 37.5], [127.001, 37.501]] }: StepInput) {
  const properties: Record<string, unknown> = { guidance: "합성 안내", time: 60 };
  if (type !== undefined) properties.type = type;
  if (distance !== undefined) properties.distance = distance;
  return { properties, path: { points } };
}

function route(totalTime: unknown, transfers: unknown, steps?: unknown) {
  const value: Record<string, unknown> = {
    properties: {
      type: "BUS_AND_SUBWAY",
      totalDistance: 9000,
      totalTime,
      transfers,
      fare: { value: 1500 },
    },
  };
  if (steps !== undefined) value.steps = steps;
  return value;
}

// 두 번째 인수로 최상위 properties를 통째로 바꿀 수 있다. landingURL 누락을 시험할 때 쓴다.
function transitBody(routes: unknown[], properties: Record<string, unknown> = { landingURL: directionsUrl }) {
  return {
    status: "OK",
    properties: { total: routes.length, bus: 0, subway: 0, busAndSubway: routes.length, ...properties },
    routes,
  };
}

function okRoutes(body: unknown) {
  const result = normalizeTransitResponse(body);
  if (result.kind !== "ok") {
    throw new Error(`ok 결과를 기대했지만 ${result.kind}`);
  }
  return result;
}

const walkingStep = step({ type: "WALKING", distance: 10 });

describe("normalizeTransitResponse: 정상 응답", () => {
  const body = transitBody([
    route(1800, 1, [
      step({ type: "WALKING", distance: 120 }),
      step({ type: "SUBWAY", distance: 7000 }),
      step({ type: "BUS", distance: 1500 }),
      step({ type: "WALKING", distance: 230 }),
    ]),
    route(1500, 0, [step({ type: "WALKING", distance: 90 }), step({ type: "SUBWAY", distance: 8000 })]),
  ]);

  it("초 단위 시간과 환승 횟수를 그대로 옮긴다", () => {
    const result = okRoutes(body);
    expect(result.routes.map((item) => item.durationSeconds)).toEqual([1800, 1500]);
    expect(result.routes.map((item) => item.transfers)).toEqual([1, 0]);
  });

  it("응답의 모든 대안을 응답 순서대로 유지하고 첫 대안이 가장 빠르다고 가정하지 않는다", () => {
    const result = okRoutes(body);
    expect(result.routes).toHaveLength(2);
    const fastest = Math.min(...result.routes.map((item) => item.durationSeconds));
    expect(result.routes[1].durationSeconds).toBe(fastest);
  });

  it("WALKING 단계의 거리를 합산한다", () => {
    const result = okRoutes(body);
    expect(result.routes[0].walking).toEqual({ kind: "known", meters: 350 });
    expect(result.routes[1].walking).toEqual({ kind: "known", meters: 90 });
  });

  it("단계별 이동 수단과 좌표를 순서대로 남기고 [x, y]를 { lat, lng }로 바꾼다", () => {
    const result = okRoutes(
      transitBody([
        route(600, 0, [
          step({ type: "WALKING", distance: 50, points: [[127.1234, 37.5678], [127.2, 37.6]] }),
          step({ type: "BUS", distance: 900, points: [[127.3, 37.7]] }),
        ]),
      ]),
    );
    expect(result.routes[0].segments).toEqual([
      { mode: "WALKING", points: [{ lat: 37.5678, lng: 127.1234 }, { lat: 37.6, lng: 127.2 }] },
      { mode: "BUS", points: [{ lat: 37.7, lng: 127.3 }] },
    ]);
  });

  it("명시적인 도보 0m는 알려진 값으로 유지한다", () => {
    const result = okRoutes(
      transitBody([route(600, 0, [step({ type: "WALKING", distance: 0 }), step({ type: "SUBWAY", distance: 900 })])]),
    );
    expect(result.routes[0].walking).toEqual({ kind: "known", meters: 0 });
  });
});

describe("normalizeTransitResponse: 길찾기 URL", () => {
  it("카카오맵 길찾기 URL을 옮긴다", () => {
    expect(okRoutes(transitBody([route(600, 0, [walkingStep])])).directionsUrl).toBe(directionsUrl);
  });

  it("landingURL이 없으면 null", () => {
    expect(okRoutes(transitBody([route(600, 0, [walkingStep])], {})).directionsUrl).toBeNull();
  });

  it("landingURL이 null이면 null", () => {
    expect(okRoutes(transitBody([route(600, 0, [walkingStep])], { landingURL: null })).directionsUrl).toBeNull();
  });

  it.each([
    ["다른 도메인", "https://example.com/map"],
    ["http", "http://map.kakao.com/example"],
    ["사용자 정보 포함", "https://user:pass@map.kakao.com/example"],
    ["URL이 아닌 문자열", "카카오맵"],
  ])("카카오맵 HTTPS 주소가 아니면 null: %s", (_label, landingURL) => {
    expect(okRoutes(transitBody([route(600, 0, [walkingStep])], { landingURL })).directionsUrl).toBeNull();
  });
});

describe("normalizeTransitResponse: 도보 거리를 0으로 채우지 않는다", () => {
  it("모든 단계의 타입을 알고 WALKING이 없으면 no-walking-steps", () => {
    const result = okRoutes(transitBody([route(900, 0, [step({ type: "SUBWAY", distance: 9000 })])]));
    expect(result.routes[0].walking).toEqual({ kind: "no-walking-steps" });
  });

  it("WALKING 단계에 거리가 없으면 missing", () => {
    const result = okRoutes(
      transitBody([
        route(900, 0, [step({ type: "WALKING", distance: 100 }), step({ type: "WALKING" }), step({ type: "BUS", distance: 800 })]),
      ]),
    );
    expect(result.routes[0].walking).toEqual({ kind: "missing" });
  });

  it("단계의 타입이 없거나 모르는 값이면 WALKING 여부를 알 수 없으므로 missing", () => {
    const result = okRoutes(
      transitBody([
        route(900, 0, [step({ type: "SUBWAY", distance: 800 }), step({ distance: 100 })]),
        route(900, 0, [step({ type: "SUBWAY", distance: 800 }), step({ type: "TRAIN", distance: 100 })]),
      ]),
    );
    expect(result.routes.map((item) => item.walking)).toEqual([{ kind: "missing" }, { kind: "missing" }]);
  });

  it("단계 배열이 없거나 비어 있으면 missing", () => {
    const result = okRoutes(transitBody([route(900, 0), route(900, 0, [])]));
    expect(result.routes.map((item) => item.walking)).toEqual([{ kind: "missing" }, { kind: "missing" }]);
  });

  it("거리가 숫자가 아니거나 음수면 missing", () => {
    const result = okRoutes(
      transitBody([
        route(900, 0, [step({ type: "WALKING", distance: "120" })]),
        route(900, 0, [step({ type: "WALKING", distance: -5 })]),
      ]),
    );
    expect(result.routes.map((item) => item.walking)).toEqual([{ kind: "missing" }, { kind: "missing" }]);
  });
});

describe("normalizeTransitResponse: 본문 status", () => {
  it.each(["NO_RESULTS", "STARTNODES_NULL", "ENDNODES_NULL"])("%s는 no-route", (status) => {
    expect(normalizeTransitResponse({ status })).toEqual({ kind: "no-route" });
  });

  it("EQUAL_POINTS는 same-point", () => {
    expect(normalizeTransitResponse({ status: "EQUAL_POINTS" })).toEqual({ kind: "same-point" });
  });

  it("INVALID_REQUEST는 경로 없음이 아니라 upstream-error", () => {
    expect(normalizeTransitResponse({ status: "INVALID_REQUEST" })).toEqual({ kind: "upstream-error" });
  });

  it("알 수 없는 status는 upstream-error", () => {
    expect(normalizeTransitResponse({ status: "SOMETHING_NEW" })).toEqual({ kind: "upstream-error" });
  });
});

describe("normalizeTransitResponse: 형식이 깨진 응답", () => {
  it.each([
    ["null", null],
    ["문자열", "OK"],
    ["빈 객체", {}],
    ["OK인데 routes 없음", { status: "OK", properties: {} }],
    ["OK인데 routes가 배열이 아님", { status: "OK", properties: {}, routes: {} }],
    ["OK인데 routes가 빈 배열", { status: "OK", properties: {}, routes: [] }],
  ])("%s는 예외 없이 upstream-error", (_label, body) => {
    expect(() => normalizeTransitResponse(body)).not.toThrow();
    expect(normalizeTransitResponse(body)).toEqual({ kind: "upstream-error" });
  });

  it("시간이나 환승이 잘못된 대안은 빼고 정상 대안만 남긴다", () => {
    const result = okRoutes(
      transitBody([
        route(undefined, 0, [walkingStep]),
        route(1200, "1", [walkingStep]),
        route(1300, 1.5, [walkingStep]),
        route(-1, 0, [walkingStep]),
        route(1400, 2, [walkingStep]),
      ]),
    );
    expect(result.routes.map((item) => [item.durationSeconds, item.transfers])).toEqual([[1400, 2]]);
  });

  it("대안이 있는데 전부 잘못됐으면 upstream-error", () => {
    expect(
      normalizeTransitResponse(transitBody([route(undefined, 0, [walkingStep]), route(1200, "1", [walkingStep])])),
    ).toEqual({ kind: "upstream-error" });
  });

  it("한 구간의 좌표가 깨지면 그 구간의 지도 점만 비우고 지표는 유지한다", () => {
    const result = okRoutes(
      transitBody([
        route(600, 0, [
          step({ type: "WALKING", distance: 10, points: [[127.0, 37.5], ["a", "b"]] }),
          step({ type: "BUS", distance: 900, points: [[127.3, 37.7]] }),
          step({ type: "WALKING", distance: 20, points: [[200, 37.5]] }),
        ]),
      ]),
    );
    const [item] = result.routes;
    expect(item.durationSeconds).toBe(600);
    expect(item.walking).toEqual({ kind: "known", meters: 30 });
    expect(item.segments).toEqual([
      { mode: "WALKING", points: [] },
      { mode: "BUS", points: [{ lat: 37.7, lng: 127.3 }] },
      { mode: "WALKING", points: [] },
    ]);
  });
});

describe("normalizePlaceResponse", () => {
  const document = {
    id: "1001",
    place_name: "합성 장소",
    category_name: "교통,수송 > 지하철,전철",
    address_name: "합성시 합성구 지번 1",
    road_address_name: "합성시 합성구 도로 1",
    x: "127.1234",
    y: "37.5678",
  };

  function okPlaces(body: unknown) {
    const result = normalizePlaceResponse(body);
    if (result.kind !== "ok") {
      throw new Error(`ok 결과를 기대했지만 ${result.kind}`);
    }
    return result;
  }

  it("문자열 좌표를 숫자 { lat, lng }로 바꾸고 도로명 주소를 우선한다", () => {
    const result = okPlaces({ meta: { total_count: 1, is_end: true }, documents: [document] });
    expect(result.places).toEqual([
      { id: "1001", name: "합성 장소", address: "합성시 합성구 도로 1", location: { lat: 37.5678, lng: 127.1234 } },
    ]);
  });

  it("도로명 주소가 비어 있거나 없으면 지번 주소를 쓴다", () => {
    const result = okPlaces({
      meta: {},
      documents: [
        { ...document, id: "1002", road_address_name: "" },
        { ...document, id: "1003", road_address_name: undefined },
      ],
    });
    expect(result.places.map((place) => place.address)).toEqual(["합성시 합성구 지번 1", "합성시 합성구 지번 1"]);
  });

  it("검색 결과가 없으면 빈 목록", () => {
    expect(normalizePlaceResponse({ meta: { total_count: 0, is_end: true }, documents: [] })).toEqual({
      kind: "ok",
      places: [],
    });
  });

  it.each([
    ["null", null],
    ["문자열", "documents"],
    ["documents 없음", { meta: {} }],
    ["documents가 배열이 아님", { meta: {}, documents: {} }],
  ])("%s는 예외 없이 upstream-error", (_label, body) => {
    expect(() => normalizePlaceResponse(body)).not.toThrow();
    expect(normalizePlaceResponse(body)).toEqual({ kind: "upstream-error" });
  });

  it("좌표·ID·이름이 잘못된 장소는 빼고 정상 장소만 남긴다", () => {
    const result = okPlaces({
      meta: {},
      documents: [
        { ...document, id: "bad-x", x: "경도 없음" },
        { ...document, id: "bad-range", y: "95" },
        { ...document, id: "" },
        { ...document, id: "no-name", place_name: "" },
        document,
      ],
    });
    expect(result.places.map((place) => place.id)).toEqual(["1001"]);
  });

  it("장소가 있는데 전부 잘못됐으면 upstream-error", () => {
    expect(
      normalizePlaceResponse({ meta: {}, documents: [{ ...document, x: "" }, { ...document, id: 1001 }] }),
    ).toEqual({ kind: "upstream-error" });
  });
});

describe("normalizeKakaoHttpError", () => {
  it("429는 quota", () => {
    expect(normalizeKakaoHttpError(429, null)).toEqual({ kind: "quota" });
  });

  it.each([
    ["숫자", -10],
    ["문자열", "-10"],
  ])("400과 코드 -10(%s)은 quota", (_label, code) => {
    expect(normalizeKakaoHttpError(400, { code, msg: "합성 한도 초과" })).toEqual({ kind: "quota" });
  });

  it.each([
    ["400과 다른 코드", 400, { code: -2, msg: "합성 오류" }],
    ["400과 본문 없음", 400, null],
    ["401 인증 실패", 401, { code: -401, msg: "합성 인증 오류" }],
    ["403 권한 없음", 403, { code: -3, msg: "합성 권한 오류" }],
    ["403과 코드 -10", 403, { code: -10, msg: "합성 오류" }],
    ["500", 500, "Internal Server Error"],
    ["502", 502, null],
    ["503", 503, {}],
  ])("%s는 upstream-error", (_label, status, body) => {
    expect(normalizeKakaoHttpError(status, body)).toEqual({ kind: "upstream-error" });
  });
});

describe("normalizeTransitResponse: 구간", () => {
  // 공식 문서의 steps[].properties 모양(type, guidance, distance, time, stops[].name, vehicles[].name/type)을 본뜬다.
  function transitStep(properties: Record<string, unknown>) {
    return { properties, path: { points: [[127.0, 37.5]] } };
  }

  function stepsOf(steps: unknown[]) {
    return okRoutes(transitBody([route(1800, 1, steps)])).routes[0].steps;
  }

  it("원래 순서대로 도보와 대중교통 구간을 옮긴다", () => {
    const steps = stepsOf([
      transitStep({ type: "WALKING", distance: 120, time: 90, guidance: "합성 도보" }),
      transitStep({
        type: "BUS",
        distance: 5000,
        time: 900,
        guidance: "합성 버스 탑승",
        stops: [{ name: "합성 출발 정류장" }, { name: "합성 중간 정류장" }, { name: "합성 도착 정류장" }],
        vehicles: [{ name: "101", type: "간선" }, { name: "102", type: "지선" }],
      }),
      transitStep({
        type: "SUBWAY",
        distance: 8000,
        time: 600,
        guidance: "합성선 탑승",
        stops: [{ name: "합성 출발역" }, { name: "합성 도착역" }],
        vehicles: [{ name: "합성선" }],
      }),
    ]);
    expect(steps).toEqual([
      { mode: "WALKING", durationSeconds: 90, distanceMeters: 120 },
      {
        mode: "BUS",
        durationSeconds: 900,
        vehicleNames: ["101", "102"],
        boardAt: "합성 출발 정류장",
        alightAt: "합성 도착 정류장",
        guidance: "합성 버스 탑승",
      },
      {
        mode: "SUBWAY",
        durationSeconds: 600,
        vehicleNames: ["합성선"],
        boardAt: "합성 출발역",
        alightAt: "합성 도착역",
        guidance: "합성선 탑승",
      },
    ]);
  });

  it("정류장이 하나면 탄 곳만 두고 내린 곳은 추정하지 않는다", () => {
    const [step] = stepsOf([transitStep({ type: "BUS", time: 300, stops: [{ name: "합성 정류장" }] })]);
    expect(step).toMatchObject({ boardAt: "합성 정류장", alightAt: null });
  });

  it("첫 정류장이나 끝 정류장 이름이 비면 중간 정류장으로 대신하지 않는다", () => {
    const [step] = stepsOf([
      transitStep({ type: "SUBWAY", time: 300, stops: [{ name: " " }, { name: "합성 중간역" }, {}] }),
    ]);
    expect(step).toMatchObject({ boardAt: null, alightAt: null });
  });

  it("빠진 값은 0이나 빈 값으로 채우지 않고 null로 둔다", () => {
    const steps = stepsOf([
      transitStep({ type: "WALKING" }),
      transitStep({ type: "BUS", time: -1, guidance: "  ", vehicles: [{ type: "간선" }, { name: "" }, "101"] }),
      transitStep({ type: "SUBWAY", time: "600", stops: "합성역", vehicles: {} }),
    ]);
    expect(steps).toEqual([
      { mode: "WALKING", durationSeconds: null, distanceMeters: null },
      { mode: "BUS", durationSeconds: null, vehicleNames: [], boardAt: null, alightAt: null, guidance: null },
      { mode: "SUBWAY", durationSeconds: null, vehicleNames: [], boardAt: null, alightAt: null, guidance: null },
    ]);
  });

  it("명시적인 0초·0m는 알려진 값으로 유지한다", () => {
    expect(stepsOf([transitStep({ type: "WALKING", time: 0, distance: 0 })])).toEqual([
      { mode: "WALKING", durationSeconds: 0, distanceMeters: 0 },
    ]);
  });

  it("정류장·노선 이름의 앞뒤 공백을 지운다", () => {
    const [step] = stepsOf([
      transitStep({ type: "BUS", stops: [{ name: " 합성 정류장 " }, { name: "합성 종점  " }], vehicles: [{ name: " 101 " }] }),
    ]);
    expect(step).toMatchObject({ vehicleNames: ["101"], boardAt: "합성 정류장", alightAt: "합성 종점" });
  });

  it("타입을 모르는 구간은 구간 목록에서 빠지고 도보는 missing이 된다", () => {
    const result = okRoutes(
      transitBody([
        route(1800, 1, [transitStep({ type: "WALKING", distance: 50, time: 40 }), transitStep({ type: "TRAIN", time: 900 })]),
      ]),
    );
    expect(result.routes[0].steps).toEqual([{ mode: "WALKING", durationSeconds: 40, distanceMeters: 50 }]);
    expect(result.routes[0].walking).toEqual({ kind: "missing" });
  });

  it("구간 배열이 없으면 빈 구간 목록", () => {
    expect(okRoutes(transitBody([route(1800, 1)])).routes[0].steps).toEqual([]);
  });

  it("구간과 지도 좌표는 같은 순서와 개수를 유지한다", () => {
    const result = okRoutes(
      transitBody([
        route(1800, 1, [
          transitStep({ type: "WALKING", distance: 50 }),
          transitStep({ type: "BUS" }),
          transitStep({ type: "SUBWAY" }),
        ]),
      ]),
    );
    const [item] = result.routes;
    expect(item.steps.map((step) => step.mode)).toEqual(item.segments.map((segment) => segment.mode));
  });
});

describe("normalizeTransitResponse: 구간 완전성(stepsComplete)", () => {
  function completeOf(steps?: unknown) {
    return okRoutes(transitBody([route(1800, 1, steps)])).routes[0].stepsComplete;
  }

  it("모든 구간의 타입을 해석하면 true", () => {
    expect(completeOf([step({ type: "WALKING", distance: 50 }), step({ type: "BUS" }), step({ type: "SUBWAY" })])).toBe(true);
  });

  it("개별 필드가 비어 있어도 타입을 모두 해석했으면 true", () => {
    expect(completeOf([step({ type: "WALKING" }), step({ type: "BUS" })])).toBe(true);
  });

  it("모르는 타입이 하나라도 있으면 false", () => {
    expect(completeOf([step({ type: "WALKING", distance: 50 }), step({ type: "TRAIN" })])).toBe(false);
  });

  it("타입이 없는 구간이나 객체가 아닌 구간이 있으면 false", () => {
    expect(completeOf([step({ type: "BUS" }), step({ distance: 10 })])).toBe(false);
    expect(completeOf([step({ type: "BUS" }), "WALKING"])).toBe(false);
  });

  it("구간 배열이 비었거나 없으면 false", () => {
    expect(completeOf([])).toBe(false);
    expect(completeOf()).toBe(false);
  });
});
