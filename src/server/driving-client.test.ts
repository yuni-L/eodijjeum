import { describe, expect, it, vi } from "vitest";
import { createDrivingClient, drivingDirectionsUrl, isWithinKorea, resolveDrivingKey, type DrivingClientOptions } from "./driving-client";

// 실제 네트워크를 쓰지 않는다. 합성 키와 가짜 fetch만 쓴다.
const seoul = { lat: 37.5547, lng: 126.9707 };
const daejeon = { lat: 36.3323, lng: 127.4342 };
const success = { routes: [{ result_code: 0, result_msg: "길찾기 성공", summary: { duration: 5520, distance: 154321 } }] };

function setup(overrides: Partial<DrivingClientOptions> & { respond?: () => Promise<Response> } = {}) {
  const fetch = vi.fn<DrivingClientOptions["fetch"]>(overrides.respond ?? (async () => Response.json(success)));
  const reserve = vi.fn<DrivingClientOptions["reserve"]>(overrides.reserve ?? (async () => undefined));
  const client = createDrivingClient({ fetch, getKey: overrides.getKey ?? (() => "synthetic-key"), reserve, timeoutMs: overrides.timeoutMs });
  return { client, fetch, reserve };
}

describe("요청", () => {
  it("경도,위도 순서, 시간 우선, 요약만 요청하고, 키는 헤더에만 담는다", async () => {
    const { client, fetch } = setup();
    await client(seoul, daejeon);
    const [url, init] = fetch.mock.calls[0];
    expect(`${url.origin}${url.pathname}`).toBe(drivingDirectionsUrl);
    expect(Object.fromEntries(url.searchParams)).toEqual({ origin: "126.9707,37.5547", destination: "127.4342,36.3323", priority: "TIME", summary: "true" });
    expect(url.href).not.toContain("synthetic-key");
    expect(new Headers(init.headers).get("Authorization")).toBe("KakaoAK synthetic-key");
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("성공 응답을 경로로 돌려준다", async () => {
    const { client } = setup();
    expect(await client(seoul, daejeon)).toMatchObject({
      kind: "ok",
      directionsUrl: expect.stringMatching(/^https:\/\/map\.kakao\.com\/link\/by\/car\/[^/]+,37\.5547,126\.9707\/[^/]+,36\.3323,127\.4342$/),
      routes: [{ durationSeconds: 5520, drivingDistanceMeters: 154321 }],
    });
  });
});

describe("호출하지 않는 경우", () => {
  it("같은 좌표면 same-point, 키·예산·요청 모두 건너뛴다", async () => {
    const getKey = vi.fn(() => "synthetic-key");
    const { client, fetch, reserve } = setup({ getKey });
    expect(await client(seoul, { ...seoul })).toEqual({ kind: "same-point" });
    expect(fetch).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(getKey).not.toHaveBeenCalled();
  });

  it.each([
    ["국외(도쿄)", { lat: 35.68, lng: 139.76 }],
    ["범위 밖 위도", { lat: 91, lng: 127 }],
    ["NaN", { lat: Number.NaN, lng: 127 }],
  ])("%s 좌표는 보내지 않는다", async (_label, point) => {
    const { client, fetch, reserve } = setup();
    expect(await client(seoul, point)).toEqual({ kind: "upstream-error" });
    expect(await client(point, seoul)).toEqual({ kind: "upstream-error" });
    expect(fetch).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });

  it("키가 없으면 configuration, 예산을 차감하지 않는다", async () => {
    const { client, fetch, reserve } = setup({ getKey: () => undefined });
    expect(await client(seoul, daejeon)).toEqual({ kind: "configuration" });
    expect(fetch).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
  });

  it.each([[{ kind: "quota" }], [{ kind: "configuration" }], [{ kind: "upstream-error" }]] as const)("예산 거절 %j은 그대로 돌려주고 요청하지 않는다", async (refusal) => {
    const { client, fetch } = setup({ reserve: async () => refusal });
    expect(await client(seoul, daejeon)).toEqual(refusal);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("실패 응답", () => {
  it.each([
    [429, "quota"],
    [401, "configuration"],
    [403, "configuration"],
    [500, "upstream-error"],
  ] as const)("HTTP %i → %s", async (status, kind) => {
    const { client } = setup({ respond: async () => Response.json({ code: -1, msg: "synthetic" }, { status }) });
    expect(await client(seoul, daejeon)).toEqual({ kind });
  });

  it("JSON이 아닌 본문은 upstream-error", async () => {
    const { client } = setup({ respond: async () => new Response("<html>", { status: 200 }) });
    expect(await client(seoul, daejeon)).toEqual({ kind: "upstream-error" });
  });

  it("네트워크 오류(리다이렉트 거부 포함)는 upstream-error", async () => {
    const { client } = setup({ respond: async () => { throw new TypeError("redirect mode is set to error"); } });
    expect(await client(seoul, daejeon)).toEqual({ kind: "upstream-error" });
  });

  it("시간 제한을 넘으면 timeout", async () => {
    // 응답하지 않다가 중단 신호를 받으면 실패하는 가짜 fetch.
    const { client } = setup({ timeoutMs: 20 });
    const hanging: DrivingClientOptions["fetch"] = (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true }));
    const timed = createDrivingClient({ fetch: hanging, getKey: () => "synthetic-key", reserve: async () => undefined, timeoutMs: 20 });
    expect(await timed(seoul, daejeon)).toEqual({ kind: "timeout" });
    expect(await client(seoul, daejeon)).toMatchObject({ kind: "ok" });
  });
});

describe("키와 좌표 도우미", () => {
  it("자차 전용 키를 먼저, 없거나 공백이면 기존 카카오 키", () => {
    expect(resolveDrivingKey({ KAKAO_MOBILITY_REST_API_KEY: "mobility", KAKAO_REST_API_KEY: "kakao" })).toBe("mobility");
    expect(resolveDrivingKey({ KAKAO_MOBILITY_REST_API_KEY: "  ", KAKAO_REST_API_KEY: " kakao " })).toBe("kakao");
    expect(resolveDrivingKey({})).toBeUndefined();
  });

  it("국내 범위", () => {
    expect(isWithinKorea(seoul)).toBe(true);
    expect(isWithinKorea({ lat: 33.5, lng: 126.5 })).toBe(true);
    expect(isWithinKorea({ lat: 35.68, lng: 139.76 })).toBe(false);
  });
});
