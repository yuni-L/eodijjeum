import { describe, expect, it, vi } from "vitest";
import type { Coordinates } from "@/shared/journey";
import {
  createJourneysHandler,
  createPlacesHandler,
  type GetTransitRoutes,
  type PlaceSearchResult,
  type SearchPlaces,
  type TransitResult,
} from "./journey-api";

// 실제 카카오를 호출하지 않는다. 어댑터 결과 모양의 합성 값을 주입한다.

const origin: Coordinates = { lat: 37.39, lng: 127.11 };
const meeting: Coordinates = { lat: 37.42, lng: 127.12 };
const returnTo: Coordinates = { lat: 37.5, lng: 127.03 };

function post(body: unknown, raw?: string): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: raw ?? JSON.stringify(body),
  });
}

const okTransit: TransitResult = {
  kind: "ok",
  directionsUrl: "https://map.kakao.com/example",
  routes: [
    {
      durationSeconds: 1574,
      transfers: 1,
      walking: { kind: "known", meters: 350 },
      steps: [
        { mode: "WALKING", durationSeconds: 240, distanceMeters: 350 },
        {
          mode: "SUBWAY",
          durationSeconds: 1200,
          vehicleNames: ["합성선"],
          boardAt: "합성 출발역",
          alightAt: "합성 도착역",
          guidance: "합성선 탑승",
        },
      ],
      stepsComplete: true,
      segments: [{ mode: "WALKING", points: [{ lat: 37.391234, lng: 127.111234 }] }],
    },
    {
      durationSeconds: 1500,
      transfers: 0,
      walking: { kind: "missing" },
      steps: [
        { mode: "BUS", durationSeconds: null, vehicleNames: [], boardAt: "합성 정류장", alightAt: null, guidance: null },
      ],
      stepsComplete: false,
      segments: [{ mode: "SUBWAY", points: [{ lat: 37.401234, lng: 127.121234 }] }],
    },
  ],
};

describe("POST /api/places", () => {
  const okPlaces: PlaceSearchResult = {
    kind: "ok",
    places: [{ id: "1", name: "합성역", address: "합성시 도로 1", location: { lat: 37.39, lng: 127.11 } }],
  };

  it("검색어를 다듬어 넘기고 장소 목록을 돌려준다", async () => {
    const search = vi.fn<SearchPlaces>().mockResolvedValue(okPlaces);
    const response = await createPlacesHandler(search)(post({ query: "  합성역  " }));
    expect(search).toHaveBeenCalledWith("합성역");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      places: [{ id: "1", name: "합성역", address: "합성시 도로 1", location: { lat: 37.39, lng: 127.11 } }],
    });
  });

  it("어댑터 결과에 다른 필드가 있어도 계약에 있는 필드만 내보낸다", async () => {
    const leaky = {
      kind: "ok",
      places: [{ id: "1", name: "합성역", address: "주소", location: { lat: 37.39, lng: 127.11, raw: "x" }, phone: "010" }],
    } as unknown as PlaceSearchResult;
    const response = await createPlacesHandler(vi.fn<SearchPlaces>().mockResolvedValue(leaky))(post({ query: "합성" }));
    const text = await response.text();
    expect(text).not.toContain("phone");
    expect(text).not.toContain("raw");
  });

  it.each([
    ["빈 검색어", { query: "   " }],
    ["문자열이 아닌 검색어", { query: 3 }],
    ["검색어 없음", {}],
    ["100자 초과", { query: "가".repeat(101) }],
    ["배열 본문", [{ query: "합성" }]],
  ])("%s는 400 VALIDATION이고 카카오를 부르지 않는다", async (_label, body) => {
    const search = vi.fn<SearchPlaces>();
    const response = await createPlacesHandler(search)(post(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "VALIDATION", message: expect.any(String) } });
    expect(search).not.toHaveBeenCalled();
  });

  it.each([
    ["JSON이 아닌 본문", "query=합성"],
    ["빈 본문", ""],
    ["2KB를 넘는 본문", JSON.stringify({ query: "합성", pad: "x".repeat(3000) })],
    ["2KB를 넘는 한글 본문(바이트 기준)", JSON.stringify({ query: "합성", pad: "가".repeat(700) })],
  ])("%s는 400 VALIDATION", async (_label, raw) => {
    const search = vi.fn<SearchPlaces>();
    const response = await createPlacesHandler(search)(post(undefined, raw));
    expect(response.status).toBe(400);
    expect(search).not.toHaveBeenCalled();
  });

  it.each([
    ["quota", 429, "QUOTA_EXCEEDED"],
    ["timeout", 504, "UPSTREAM_TIMEOUT"],
    ["configuration", 503, "CONFIGURATION"],
    ["upstream-error", 502, "UPSTREAM_ERROR"],
  ] as const)("어댑터 %s는 %i %s", async (kind, status, code) => {
    const search = vi.fn<SearchPlaces>().mockResolvedValue({ kind });
    const response = await createPlacesHandler(search)(post({ query: "합성" }));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: { code, message: expect.any(String) } });
  });

  it("어댑터가 예외를 던져도 502로 감싸고 검색어를 오류에 넣지 않는다", async () => {
    const search = vi.fn<SearchPlaces>().mockRejectedValue(new Error("합성 내부 오류: 우리집"));
    const response = await createPlacesHandler(search)(post({ query: "우리집" }));
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("우리집");
  });
});

describe("요청 본문 크기 제한", () => {
  function streamRequest(chunks: string[], contentLength?: string): { request: Request; pulled: () => number } {
    let pulled = 0;
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled >= chunks.length) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(chunks[pulled]));
        pulled += 1;
      },
    }, { highWaterMark: 0 });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (contentLength) headers["Content-Length"] = contentLength;
    const request = new Request("http://localhost/api/test", { method: "POST", headers, body, duplex: "half" } as RequestInit);
    return { request, pulled: () => pulled };
  }

  it("Content-Length가 한도를 넘으면 본문을 읽지 않고 400", async () => {
    const search = vi.fn<SearchPlaces>();
    const { request, pulled } = streamRequest(['{"query":"합성"}'], "999999");
    const response = await createPlacesHandler(search)(request);
    expect(response.status).toBe(400);
    expect(pulled()).toBe(0);
    expect(request.bodyUsed).toBe(false);
    expect(search).not.toHaveBeenCalled();
  });

  it("길이 헤더 없이 흘러오는 본문은 한도를 넘는 순간 읽기를 멈춘다", async () => {
    const search = vi.fn<SearchPlaces>();
    const chunks = ['{"query":"합성","pad":"', ...Array.from({ length: 50 }, () => "x".repeat(1000)), '"}'];
    const { request, pulled } = streamRequest(chunks);
    const response = await createPlacesHandler(search)(request);
    expect(response.status).toBe(400);
    expect(pulled()).toBeLessThan(chunks.length);
    expect(search).not.toHaveBeenCalled();
  });

  it("한도 안의 스트림 본문은 정상 처리한다", async () => {
    const search = vi.fn<SearchPlaces>().mockResolvedValue({ kind: "ok", places: [] });
    const { request } = streamRequest(['{"query":', '"합성"}']);
    const response = await createPlacesHandler(search)(request);
    expect(response.status).toBe(200);
    expect(search).toHaveBeenCalledWith("합성");
  });
});

describe("POST /api/journeys", () => {
  it("가는 편은 출발지→약속 장소, 돌아오는 편은 약속 장소→복귀지로 따로 조회한다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue(okTransit);
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(getRoutes).toHaveBeenCalledTimes(2);
    expect(getRoutes).toHaveBeenNthCalledWith(1, origin, meeting);
    expect(getRoutes).toHaveBeenNthCalledWith(2, meeting, returnTo);
  });

  it("복귀지가 출발지와 같아도 돌아오는 방향을 따로 조회한다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue(okTransit);
    await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo: origin }));
    expect(getRoutes).toHaveBeenNthCalledWith(2, meeting, origin);
  });

  it("대안의 시간·환승·도보·구간과 길찾기 URL만 내보내고 지도 좌표는 내보내지 않는다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue(okTransit);
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    const text = await response.text();
    const leg = {
      kind: "ok",
      directionsUrl: "https://map.kakao.com/example",
      alternatives: [
        {
          durationSeconds: 1574,
          transfers: 1,
          walking: { kind: "known", meters: 350 },
          steps: [
            { mode: "WALKING", durationSeconds: 240, distanceMeters: 350 },
            {
              mode: "SUBWAY",
              durationSeconds: 1200,
              vehicleNames: ["합성선"],
              boardAt: "합성 출발역",
              alightAt: "합성 도착역",
              guidance: "합성선 탑승",
            },
          ],
          stepsComplete: true,
        },
        {
          durationSeconds: 1500,
          transfers: 0,
          walking: { kind: "missing" },
          steps: [
            { mode: "BUS", durationSeconds: null, vehicleNames: [], boardAt: "합성 정류장", alightAt: null, guidance: null },
          ],
          stepsComplete: false,
        },
      ],
    };
    expect(JSON.parse(text)).toEqual({ outbound: leg, returning: leg });
    for (const forbidden of ["segments", "points", "127.111234", "37.401234"]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it("구간 완전성 표시는 경로마다 그대로 전달한다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue(okTransit);
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    const body = await response.json();
    expect(body.outbound.alternatives.map((route: { stepsComplete: boolean }) => route.stepsComplete)).toEqual([true, false]);
  });

  it("구간에 계약 밖 필드가 붙어 있어도 내보내지 않는다", async () => {
    const leaky = {
      kind: "ok",
      directionsUrl: null,
      routes: [
        {
          durationSeconds: 900,
          transfers: 0,
          walking: { kind: "no-walking-steps" },
          segments: [],
          steps: [
            {
              mode: "BUS",
              durationSeconds: 900,
              vehicleNames: ["합성 버스"],
              boardAt: "합성 정류장",
              alightAt: "합성 종점",
              guidance: null,
              stops: [{ name: "중간 정류장", x: 127.5, y: 37.5 }],
              vehicleTypes: ["간선"],
              path: { points: [[127.5, 37.5]] },
            },
            { mode: "WALKING", durationSeconds: 60, distanceMeters: 80, guidance: "합성 도보 안내" },
          ],
          stepsComplete: true,
        },
      ],
    } as unknown as TransitResult;
    const response = await createJourneysHandler(vi.fn<GetTransitRoutes>().mockResolvedValue(leaky))(
      post({ origin, meeting, returnTo }),
    );
    const text = await response.text();
    for (const forbidden of ["중간 정류장", "vehicleTypes", "간선", "stops", "path", "127.5", "합성 도보 안내"]) {
      expect(text).not.toContain(forbidden);
    }
    const body = JSON.parse(text);
    expect(body.outbound.alternatives[0].stepsComplete).toBe(true);
    expect(body.outbound.alternatives[0].steps).toEqual([
      { mode: "BUS", durationSeconds: 900, vehicleNames: ["합성 버스"], boardAt: "합성 정류장", alightAt: "합성 종점", guidance: null },
      { mode: "WALKING", durationSeconds: 60, distanceMeters: 80 },
    ]);
  });

  it("응답에 요청 좌표를 되돌려 넣지 않는다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue({ kind: "no-route" });
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    const text = await response.text();
    for (const value of [origin, meeting, returnTo].flatMap(({ lat, lng }) => [String(lat), String(lng)])) {
      expect(text).not.toContain(value);
    }
  });

  it("두 방향의 상태를 따로 돌려준다", async () => {
    const getRoutes = vi
      .fn<GetTransitRoutes>()
      .mockResolvedValueOnce(okTransit)
      .mockResolvedValueOnce({ kind: "quota" });
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.outbound.kind).toBe("ok");
    expect(body.returning).toEqual({ kind: "quota" });
  });

  it.each(["same-point", "no-route", "quota", "timeout", "configuration", "upstream-error"] as const)(
    "어댑터 %s를 그 방향의 상태로 옮긴다",
    async (kind) => {
      const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue({ kind });
      const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
      expect(await response.json()).toEqual({ outbound: { kind }, returning: { kind } });
    },
  );

  it("한 방향 조회가 예외를 던지면 그 방향만 upstream-error", async () => {
    const getRoutes = vi
      .fn<GetTransitRoutes>()
      .mockRejectedValueOnce(new Error("합성 네트워크 오류"))
      .mockResolvedValueOnce({ kind: "no-route" });
    const response = await createJourneysHandler(getRoutes)(post({ origin, meeting, returnTo }));
    expect(await response.json()).toEqual({ outbound: { kind: "upstream-error" }, returning: { kind: "no-route" } });
  });

  it.each([
    ["복귀지 없음", { origin, meeting }],
    ["좌표가 문자열", { origin: { lat: "37.39", lng: "127.11" }, meeting, returnTo }],
    ["좌표가 NaN", { origin, meeting: { lat: Number.NaN, lng: 127 }, returnTo }],
    ["위도 범위 밖", { origin, meeting, returnTo: { lat: 91, lng: 127 } }],
    ["경도 범위 밖", { origin, meeting, returnTo: { lat: 37.5, lng: 181 } }],
    ["좌표가 배열", { origin: [127.11, 37.39], meeting, returnTo }],
    ["본문이 배열", [origin, meeting, returnTo]],
  ])("%s는 400 VALIDATION이고 카카오를 부르지 않는다", async (_label, body) => {
    const getRoutes = vi.fn<GetTransitRoutes>();
    const response = await createJourneysHandler(getRoutes)(post(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "VALIDATION", message: expect.any(String) } });
    expect(getRoutes).not.toHaveBeenCalled();
  });

  it("국내가 아니어도 정상 범위의 좌표는 검증을 통과하고 지역 판단은 카카오 결과에 맡긴다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue({ kind: "no-route" });
    const abroad = { lat: 35.68, lng: 139.76 };
    const response = await createJourneysHandler(getRoutes)(post({ origin: abroad, meeting, returnTo }));
    expect(response.status).toBe(200);
    expect(getRoutes).toHaveBeenNthCalledWith(1, abroad, meeting);
  });

  it("좌표 객체의 추가 필드는 어댑터로 넘기지 않는다", async () => {
    const getRoutes = vi.fn<GetTransitRoutes>().mockResolvedValue({ kind: "no-route" });
    await createJourneysHandler(getRoutes)(
      post({ origin: { ...origin, name: "우리집" }, meeting, returnTo }),
    );
    expect(getRoutes.mock.calls[0][0]).toEqual(origin);
  });
});
