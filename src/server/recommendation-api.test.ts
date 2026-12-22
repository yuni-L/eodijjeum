import { describe, expect, it, vi } from "vitest";
import type { CandidateStation } from "@/engine/candidate-stations";
import type { Coordinates } from "@/shared/journey";
import type { RecommendationResult } from "@/shared/recommendation";
import type { GetTransitRoutes, TransitResult } from "./journey-api";
import { createRecommendHandler } from "./recommendation-api";

// 실제 카카오를 호출하지 않는다. 좌표마다 합성 결과를 돌려주는 가짜 조회 함수를 쓴다.

const stations: CandidateStation[] = [
  { id: "s1", name: "합성1역", location: { lat: 37.5, lng: 127.0 }, wikidata: "Q1" },
  { id: "s2", name: "합성2역", location: { lat: 37.52, lng: 127.0 }, wikidata: "Q2" },
  { id: "s3", name: "합성3역", location: { lat: 37.54, lng: 127.0 }, wikidata: "Q3" },
  { id: "s4", name: "합성4역", location: { lat: 37.56, lng: 127.0 }, wikidata: "Q4" },
  { id: "s5", name: "합성5역", location: { lat: 37.9, lng: 127.5 }, wikidata: "Q5" },
];

const a = { id: "a", origin: { lat: 37.48, lng: 127.01 }, returnTo: { lat: 37.48, lng: 127.01 } };
const b = { id: "b", origin: { lat: 37.58, lng: 126.99 }, returnTo: { lat: 37.58, lng: 126.99 } };

function post(body: unknown): Request {
  return new Request("http://localhost/api/recommend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function okRoute(seconds: number): TransitResult {
  return {
    kind: "ok",
    directionsUrl: "https://map.kakao.com/example",
    routes: [
      {
        durationSeconds: seconds,
        transfers: 1,
        walking: { kind: "known", meters: 100 },
        steps: [{ mode: "WALKING", durationSeconds: 60, distanceMeters: 100 }],
        stepsComplete: true,
        segments: [{ mode: "WALKING", points: [{ lat: 37.123456, lng: 127.654321 }] }],
      },
      {
        durationSeconds: seconds + 300,
        transfers: 0,
        walking: { kind: "missing" },
        steps: [],
        stepsComplete: false,
        segments: [],
      },
    ],
  };
}

// 후보 위도에 따라 시간이 달라지는 합성 조회: 출발지에서 멀수록 오래 걸린다.
function syntheticRoutes(override?: (start: Coordinates, end: Coordinates) => TransitResult | undefined): GetTransitRoutes {
  return vi.fn<GetTransitRoutes>(async (start, end) => {
    const custom = override?.(start, end);
    if (custom) return custom;
    const meters = Math.round(Math.hypot(start.lat - end.lat, start.lng - end.lng) * 100000);
    return okRoute(600 + meters / 10);
  });
}

const handler = (getRoutes: GetTransitRoutes) => createRecommendHandler(getRoutes, { stations });

async function recommend(getRoutes: GetTransitRoutes, participants: unknown[] = [a, b]) {
  const response = await handler(getRoutes)(post({ participants }));
  return { response, body: await response.json() };
}

describe("POST /api/recommend: 입력", () => {
  it.each([
    ["1명", [a]],
    ["7명", Array.from({ length: 7 }, (_, i) => ({ ...a, id: `p${i}` }))],
    ["id 중복", [a, { ...b, id: "a" }]],
    ["빈 id", [a, { ...b, id: "" }]],
    ["좌표가 문자열", [a, { ...b, origin: { lat: "37.5", lng: 127 } }]],
    ["귀가지 없음", [a, { id: "b", origin: b.origin }]],
    ["지원하지 않는 이동 수단", [a, { ...b, travelMode: "flight" }]],
    ["참여자가 배열이 아님", { a }],
  ])("%s는 400 VALIDATION이고 조회하지 않는다", async (_label, participants) => {
    const getRoutes = syntheticRoutes();
    const response = await handler(getRoutes)(post({ participants }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "VALIDATION", message: expect.any(String) } });
    expect(getRoutes).not.toHaveBeenCalled();
  });

  it("경계값: 정확히 2명과 6명, 64자 id는 받는다", async () => {
    const longId = "x".repeat(64);
    expect((await recommend(syntheticRoutes(), [{ ...a, id: longId }, b])).response.status).toBe(200);
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, origin: { lat: 37.45 + i / 100, lng: 127.0 }, returnTo: { lat: 37.6, lng: 127.0 } }));
    expect((await recommend(syntheticRoutes(), six)).response.status).toBe(200);
  });

  it("경계값: 65자 id는 400", async () => {
    const getRoutes = syntheticRoutes();
    const { response } = await recommend(getRoutes, [{ ...a, id: "x".repeat(65) }, b]);
    expect(response.status).toBe(400);
    expect(getRoutes).not.toHaveBeenCalled();
  });

  it("가장 큰 정상 요청(6명, 64자 id, 긴 소수 좌표)도 본문 2KB 제한 안에 들어간다", async () => {
    const coordinate = (i: number) => ({ lat: 37.123456789012345 + i / 1000, lng: 127.12345678901234 + i / 1000 });
    const largest = Array.from({ length: 6 }, (_, i) => ({ id: `${i}`.padStart(64, "x"), origin: coordinate(i), returnTo: coordinate(i + 10), travelMode: "driving" }));
    expect(new TextEncoder().encode(JSON.stringify({ participants: largest })).byteLength).toBeLessThanOrEqual(2048);
    const getRoutes = syntheticRoutes();
    const response = await createRecommendHandler(getRoutes, { stations, getDrivingRoutes: getRoutes })(post({ participants: largest }));
    expect(response.status).toBe(200);
  });

  it("참여자 이름 같은 계약 밖 필드는 응답에 나오지 않는다", async () => {
    const response = await handler(syntheticRoutes())(post({ participants: [{ ...a, name: "우리집 유니" }, b] }));
    expect(await response.text()).not.toContain("우리집 유니");
  });
});

describe("POST /api/recommend: 조회", () => {
  it("조회 예약 시간이 지나면 새 카카오 요청을 시작하지 않고 504를 반환한다", async () => {
    const getRoutes = syntheticRoutes();
    const response = await createRecommendHandler(getRoutes, { stations, scheduleTimeoutMs: 0 })(post({ participants: [a, b] }));
    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({ error: { code: "UPSTREAM_TIMEOUT" } });
    expect(getRoutes).not.toHaveBeenCalled();
  });

  it("후보 4곳 × 2명 × 왕복 = 최대 16회, 같은 방향·같은 좌표 쌍은 한 번만", async () => {
    const getRoutes = syntheticRoutes();
    await recommend(getRoutes);
    expect(getRoutes).toHaveBeenCalledTimes(16);
    const pairs = vi.mocked(getRoutes).mock.calls.map(([s, e]) => `${s.lat},${s.lng}>${e.lat},${e.lng}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it("두 사람의 출발지와 귀가지가 같으면 그 방향은 한 번만 조회한다", async () => {
    const getRoutes = syntheticRoutes();
    await recommend(getRoutes, [a, { ...a, id: "twin" }]);
    expect(getRoutes).toHaveBeenCalledTimes(8);
  });

  it("같은 좌표를 쓰는 참여자라도 이동 수단이 다르면 각각의 왕복으로 계산한다", async () => {
    const transit = vi.fn<GetTransitRoutes>(async () => okRoute(1800));
    const driving = vi.fn<GetTransitRoutes>(async () => okRoute(600));
    const response = await createRecommendHandler(transit, { stations, getDrivingRoutes: driving, candidateLimit: 1 })(post({
      participants: [a, { ...a, id: "driver", travelMode: "driving" }],
    }));
    expect(response.status).toBe(200);
    expect(driving).toHaveBeenCalledTimes(2);
    expect(transit.mock.calls).toEqual(driving.mock.calls);
    expect(await response.json()).toMatchObject({ candidates: [expect.objectContaining({ participants: [
      expect.objectContaining({ id: "a", roundTripSeconds: 3600 }),
      expect.objectContaining({ id: "driver", roundTripSeconds: 1200 }),
    ] })] });
  });

  it("6명이면 최대 48회", async () => {
    const getRoutes = syntheticRoutes();
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, origin: { lat: 37.45 + i / 100, lng: 127.0 + i / 1000 }, returnTo: { lat: 37.6, lng: 127.0 + i / 1000 } }));
    const { body } = await recommend(getRoutes, six);
    expect(getRoutes).toHaveBeenCalledTimes(48);
    expect(body.estimatedCandidates).toBe(4);
  });

  it("동시에 6개를 넘게 조회하지 않는다", async () => {
    let inFlight = 0;
    let peak = 0;
    const getRoutes = vi.fn<GetTransitRoutes>(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return okRoute(1000);
    });
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, origin: { lat: 37.45 + i / 100, lng: 127.0 }, returnTo: { lat: 37.47 + i / 100, lng: 127.0 } }));
    await recommend(getRoutes, six);
    expect(peak).toBeLessThanOrEqual(6);
    expect(peak).toBeGreaterThan(1);
  });

  it("한도 응답 뒤에는 새 조회를 시작하지 않는다", async () => {
    let calls = 0;
    const getRoutes = vi.fn<GetTransitRoutes>(async () => {
      calls += 1;
      return calls === 3 ? { kind: "quota" } : okRoute(1000);
    });
    const response = await createRecommendHandler(getRoutes, { stations, concurrency: 1 })(post({ participants: [a, b] }));
    expect(getRoutes).toHaveBeenCalledTimes(3);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: { code: "QUOTA_EXCEEDED", message: expect.any(String) } });
  });

  it.each([
    ["ok", 200],
    ["no-route", 429],
  ] as const)("첫 후보가 %s인 뒤 한도에 닿으면 %i를 반환하고 후보를 추가 조회하지 않는다", async (kind, status) => {
    let calls = 0;
    const getRoutes = vi.fn<GetTransitRoutes>(async () => {
      calls += 1;
      if (calls > 4) return { kind: "quota" };
      return kind === "ok" ? okRoute(1000) : { kind: "no-route" };
    });
    const response = await createRecommendHandler(getRoutes, { stations, concurrency: 1 })(post({ participants: [a, b] }));
    expect(getRoutes).toHaveBeenCalledTimes(5);
    expect(response.status).toBe(status);
    if (status === 200) expect(await response.json()).toMatchObject({ comparedCandidates: 1, estimatedCandidates: 4, quotaReached: true });
  });
});

describe("POST /api/recommend: 요청 중단", () => {
  it("요청이 중단되면 이미 시작한 조회만 끝내고 새 조회는 시작하지 않는다", async () => {
    const controller = new AbortController();
    let calls = 0;
    const getRoutes = vi.fn<GetTransitRoutes>(async () => {
      calls += 1;
      if (calls === 2) controller.abort();
      return okRoute(1000);
    });
    const request = new Request("http://localhost/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participants: [a, b] }),
      signal: controller.signal,
    });
    await createRecommendHandler(getRoutes, { stations, concurrency: 1 })(request);
    expect(getRoutes).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/recommend: 결과", () => {
  it("공평한 곳·빠른 곳과 비교 개수, no-store, 지도 좌표 없음", async () => {
    const { response, body } = await recommend(syntheticRoutes());
    const result = body as RecommendationResult;
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(result).toMatchObject({ estimatedCandidates: 4, comparedCandidates: 4, unavailableCandidates: 0, quotaReached: false });
    expect(result.candidates.length).toBe(2);
    expect(result.candidates[0].id).toBe(result.fairId);
    const text = JSON.stringify(body);
    for (const forbidden of ["segments", "points", "127.654321"]) expect(text).not.toContain(forbidden);
  });

  it("참여자별 왕복은 방향별 최단 대안의 합이고 경로 상세(JourneyData)를 함께 준다", async () => {
    const { body } = await recommend(syntheticRoutes());
    const [first] = (body as RecommendationResult).candidates;
    for (const person of first.participants) {
      const outbound = person.journey.outbound;
      const returning = person.journey.returning;
      expect(outbound.kind).toBe("ok");
      expect(returning.kind).toBe("ok");
      if (outbound.kind !== "ok" || returning.kind !== "ok") continue;
      const fastest = (leg: typeof outbound) => Math.min(...leg.alternatives.map((route) => route.durationSeconds));
      expect(person.roundTripSeconds).toBe(fastest(outbound) + fastest(returning));
      expect(outbound.alternatives[0].steps.length).toBeGreaterThan(0);
    }
    expect(first.participants.map((person) => person.id)).toEqual(["a", "b"]);
    expect(first.maxRoundTripSeconds).toBe(Math.max(...first.participants.map((p) => p.roundTripSeconds)));
  });

  it("출발지가 후보와 같은 사람은 그 방향이 0초", async () => {
    const atStation = { id: "c", origin: stations[0].location, returnTo: stations[0].location };
    const getRoutes = syntheticRoutes((start, end) =>
      start.lat === end.lat && start.lng === end.lng ? { kind: "same-point" } : undefined,
    );
    const { body } = await recommend(getRoutes, [a, atStation]);
    const s1 = (body as RecommendationResult).candidates.find((item) => item.id === "s1");
    expect(s1?.participants.find((person) => person.id === "c")?.roundTripSeconds).toBe(0);
  });

  it("경로 없음 후보는 비교에서 빠지지만 unavailable로 세지 않는다", async () => {
    const getRoutes = syntheticRoutes((_start, end) => (end.lat === 37.5 ? { kind: "no-route" } : undefined));
    const { body } = await recommend(getRoutes);
    expect(body).toMatchObject({ estimatedCandidates: 4, comparedCandidates: 3, unavailableCandidates: 0 });
    expect(body.candidates.every((item: { id: string }) => item.id !== "s1")).toBe(true);
  });

  it("장애 후보는 unavailable로 세고 나머지로 비교한다(부분 결과)", async () => {
    const getRoutes = syntheticRoutes((_start, end) => (end.lat === 37.52 ? { kind: "timeout" } : undefined));
    const { response, body } = await recommend(getRoutes);
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ comparedCandidates: 3, unavailableCandidates: 1, quotaReached: false });
  });

  it("모든 후보가 경로 없음이면 200과 빈 후보", async () => {
    const getRoutes = syntheticRoutes(() => ({ kind: "no-route" }));
    const { response, body } = await recommend(getRoutes);
    expect(response.status).toBe(200);
    expect(getRoutes).toHaveBeenCalledTimes(20);
    expect(body).toEqual({
      candidates: [],
      estimatedCandidates: 5,
      comparedCandidates: 0,
      unavailableCandidates: 0,
      quotaReached: false,
      fairId: null,
      fastestId: null,
    });
  });

  it("처음 네 후보가 경로 없음이면 다음 후보를 조회해 실제 왕복이 가능한 곳을 반환한다", async () => {
    const getRoutes = syntheticRoutes((_start, end) => {
      if (stations.slice(0, 4).some(({ location }) => location === end)) return { kind: "no-route" };
    });
    const { response, body } = await recommend(getRoutes);
    expect(response.status).toBe(200);
    expect(getRoutes).toHaveBeenCalledTimes(20);
    expect(body).toMatchObject({ estimatedCandidates: 5, comparedCandidates: 1, fairId: "s5" });
  });

  it("전원이 오갈 수 없을 때 확인한 방향이 가장 많은 거점의 상태를 별도로 돌려준다", async () => {
    const getRoutes = syntheticRoutes((start, end) => {
      const reachesFirstStation = start === stations[0].location || end === stations[0].location;
      const firstPerson = start.lat === a.origin.lat || end.lat === a.returnTo.lat;
      return reachesFirstStation && firstPerson ? undefined : { kind: "no-route" };
    });
    const response = await createRecommendHandler(getRoutes, { stations, includeDetails: true })(post({ participants: [a, b] }));
    const result = await response.json();
    expect(result.candidates).toEqual([]);
    expect(result.routeCheck).toMatchObject({ id: "s1", participants: [
      { id: "a", journey: { outbound: { kind: "ok" }, returning: { kind: "ok" } } },
      { id: "b", journey: { outbound: { kind: "no-route" }, returning: { kind: "no-route" } } },
    ] });
  });

  it("첫 조회가 장애로 끝나면 다음 후보를 조회하지 않는다", async () => {
    const getRoutes = syntheticRoutes(() => ({ kind: "timeout" }));
    const { response } = await recommend(getRoutes);
    expect(response.status).toBe(504);
    expect(getRoutes).toHaveBeenCalledTimes(16);
  });

  it.each([
    ["configuration", 503, "CONFIGURATION"],
    ["timeout", 504, "UPSTREAM_TIMEOUT"],
    ["upstream-error", 502, "UPSTREAM_ERROR"],
  ] as const)("비교할 후보 없이 모두 %s면 %i %s", async (kind, status, code) => {
    const { response, body } = await recommend(syntheticRoutes(() => ({ kind })));
    expect(response.status).toBe(status);
    expect(body).toEqual({ error: { code, message: expect.any(String) } });
  });

  it("조회 함수가 예외를 던지면 그 방향은 장애로 처리한다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>(async () => {
      throw new Error("합성 네트워크 오류: 우리집");
    });
    const { response, body } = await recommend(getRoutes);
    expect(response.status).toBe(502);
    expect(JSON.stringify(body)).not.toContain("우리집");
  });
});
