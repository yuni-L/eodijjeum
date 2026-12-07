import { describe, expect, it, vi } from "vitest";
import type { CandidateStation } from "@/engine/candidate-stations";
import type { DirectParticipant } from "@/shared/meeting";
import type { CreateMeetingLinkResponse, HostRecommendResponse, JoinInfoResponse, SharedRoster } from "@/shared/share";
import type { GetTransitRoutes, TransitResult } from "./journey-api";
import { createShareHandlers, hashShareToken } from "./share-api";
import { createMemoryShareStore } from "./share-store";

// 실제 카카오·파일을 쓰지 않는다. 합성 장소·경로와 메모리 저장소만 쓴다.
const stations: CandidateStation[] = [
  { id: "s1", name: "합성1역", location: { lat: 37.5, lng: 127.0 }, wikidata: "Q1" },
  { id: "s2", name: "합성2역", location: { lat: 37.52, lng: 127.0 }, wikidata: "Q2" },
];
const place = (id: string, lat: number, lng = 127.01) => ({ id, name: `${id}장소`, address: `${id}주소`, location: { lat, lng } });
const direct = (id: string, lat = 37.48): DirectParticipant => ({ id, name: `직접${id}`, origin: place(`o${id}`, lat), returnTo: null });
const guest = (n: number) => ({ name: `손님${n}`, origin: place(`손님비밀출발${n}`, 37.58 + n / 1000), returnTo: place(`손님비밀귀가${n}`, 37.6) });

function routeResult(seconds: number): TransitResult {
  return {
    kind: "ok",
    directionsUrl: "https://map.kakao.com/link-secret",
    routes: [
      {
        durationSeconds: seconds,
        transfers: 1,
        walking: { kind: "known", meters: 120 },
        steps: [{ mode: "SUBWAY", durationSeconds: 900, vehicleNames: ["합성선"], boardAt: "비밀역", alightAt: "도착역", guidance: "안내문" }],
        stepsComplete: true,
        segments: [{ mode: "SUBWAY", points: [{ lat: 37.123456, lng: 127.654321 }] }],
      },
    ],
  };
}

function setup(options: { getRoutes?: GetTransitRoutes; getDrivingRoutes?: GetTransitRoutes } = {}) {
  let clock = new Date("2026-12-07T03:00:00Z");
  const store = createMemoryShareStore({ now: () => clock });
  let counter = 0;
  const getRoutes = options.getRoutes ?? vi.fn<GetTransitRoutes>(async (start, end) => routeResult(600 + Math.round(Math.abs(start.lat - end.lat) * 10000)));
  const handlers = createShareHandlers({
    getStore: () => store,
    getRoutes,
    // 테스트용 결정적 토큰(43자).
    newToken: () => `tok${String(++counter).padStart(40, "0")}`,
    recommend: { stations, candidateLimit: 2, concurrency: 2, getDrivingRoutes: options.getDrivingRoutes },
  });
  const post = (handler: (r: Request) => Promise<Response>, body: unknown, headers: Record<string, string> = {}) =>
    handler(new Request("http://localhost/api/meeting-links", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) }));
  return {
    store,
    getRoutes,
    advance: (ms: number) => (clock = new Date(clock.getTime() + ms)),
    create: (body: unknown) => post(handlers.create, body),
    host: (token: string, body: unknown) => post(handlers.host, body, { Authorization: `Bearer ${token}` }),
    hostRaw: (headers: Record<string, string>, body: unknown) => post(handlers.host, body, headers),
    join: (body: unknown) => post(handlers.join, body),
  };
}

async function created(env: ReturnType<typeof setup>, participants: DirectParticipant[] = [direct("a")], date = "") {
  const res = await env.create({ meeting: { name: "합성 모임", date, time: "19:00" }, participants });
  expect(res.status).toBe(200);
  return (await res.json()) as CreateMeetingLinkResponse;
}

const submit = (env: ReturnType<typeof setup>, inviteToken: string, n: number, submissionId = `submission-${n}`) =>
  env.join({ inviteToken, action: "submit", submissionId, participant: guest(n) });

describe("모임 링크 만들기", () => {
  it("토큰 두 개와 목록을 주고, 저장소에는 토큰 원문 대신 해시만 둔다", async () => {
    const env = setup();
    const body = await created(env);
    expect(body.hostToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(body.inviteToken).not.toBe(body.hostToken);
    expect(body.roster).toEqual({
      meeting: { name: "합성 모임", date: "", time: "19:00" },
      expiresAt: "2026-12-10T03:00:00.000Z",
      participants: [{ kind: "direct", ...direct("a") }],
    });
    const saved = JSON.stringify(env.store.snapshot());
    expect(saved).not.toContain(body.hostToken);
    expect(saved).not.toContain(body.inviteToken);
    expect(saved).toContain(hashShareToken(body.hostToken));
  });

  it.each([
    ["모임 정보 없음", { participants: [] }],
    ["잘못된 날짜", { meeting: { name: "x", date: "2026-13-01", time: "" }, participants: [] }],
    ["잘못된 시각", { meeting: { name: "x", date: "", time: "25:00" }, participants: [] }],
    ["7명", { meeting: { name: "x", date: "", time: "" }, participants: ["1", "2", "3", "4", "5", "6", "7"].map((id) => direct(id)) }],
    ["좌표 오류", { meeting: { name: "x", date: "", time: "" }, participants: [{ ...direct("a"), origin: place("o", 999) }] }],
    ["빈 이름", { meeting: { name: "x", date: "", time: "" }, participants: [{ ...direct("a"), name: "  " }] }],
  ])("%s → 400", async (_label, body) => {
    expect((await setup().create(body)).status).toBe(400);
  });

  it("16KB를 넘는 본문은 400", async () => {
    const env = setup();
    const res = await env.create({ meeting: { name: "x".repeat(17_000), date: "", time: "" }, participants: [] });
    expect(res.status).toBe(400);
  });
});

describe("손님 참여", () => {
  it("모임 정보를 보고 제출하면 주최자 목록에 이름만 나타난다", async () => {
    const env = setup();
    const { hostToken, inviteToken } = await created(env);
    const info = await env.join({ inviteToken, action: "info" });
    expect((await info.json()) as JoinInfoResponse).toEqual({
      meeting: { name: "합성 모임", date: "", time: "19:00" },
      expiresAt: "2026-12-10T03:00:00.000Z",
      full: false,
    });
    const res = await submit(env, inviteToken, 1);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "submitted" });

    const roster = (await (await env.host(hostToken, { action: "roster" })).json()) as SharedRoster;
    expect(roster.participants).toHaveLength(2);
    expect(roster.participants[1]).toEqual({ kind: "link", id: expect.stringMatching(/^link-/), name: "손님1" });
    expect(JSON.stringify(roster)).not.toMatch(/손님비밀|37\.58/);
  });

  it("같은 submissionId 재시도는 한 번만 반영", async () => {
    const env = setup();
    const { hostToken, inviteToken } = await created(env);
    expect((await submit(env, inviteToken, 1)).status).toBe(200);
    expect((await submit(env, inviteToken, 1)).status).toBe(200);
    const roster = (await (await env.host(hostToken, { action: "roster" })).json()) as SharedRoster;
    expect(roster.participants).toHaveLength(2);
  });

  it("동시에 여러 명이 제출해도 6명까지만 받고 나머지는 409, 다 차면 info의 full이 true", async () => {
    const env = setup();
    const { inviteToken } = await created(env, [direct("a"), direct("b")]);
    const statuses = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(async (n) => (await submit(env, inviteToken, n)).status));
    expect(statuses.filter((s) => s === 200)).toHaveLength(4);
    expect(statuses.filter((s) => s === 409)).toHaveLength(3);
    const info = (await (await env.join({ inviteToken, action: "info" })).json()) as JoinInfoResponse;
    expect(info.full).toBe(true);
    const full = await submit(env, inviteToken, 9);
    expect(await full.json()).toMatchObject({ error: { code: "FULL" } });
  });

  it("틀린 토큰 404, 만료 410, 잘못된 입력 400", async () => {
    const env = setup();
    const { inviteToken } = await created(env);
    expect((await env.join({ inviteToken: "x".repeat(43), action: "info" })).status).toBe(404);
    expect((await env.join({ inviteToken: "짧음", action: "info" })).status).toBe(404);
    expect((await env.join({ inviteToken, action: "submit", submissionId: "short", participant: guest(1) })).status).toBe(400);
    expect((await env.join({ inviteToken, action: "submit", submissionId: "submission-1", participant: { name: "a" } })).status).toBe(400);
    expect((await env.join({ inviteToken, action: "other" })).status).toBe(400);
    env.advance(72 * 3_600_000);
    const expired = await env.join({ inviteToken, action: "info" });
    expect(expired.status).toBe(410);
    expect(await expired.json()).toMatchObject({ error: { code: "EXPIRED" } });
    expect(JSON.stringify(env.store.snapshot())).not.toContain("합성 모임");
  });
});

describe("주최자 동작", () => {
  it("Authorization이 없거나 틀리면 404, 손님 토큰으로는 주최자 동작을 못 한다", async () => {
    const env = setup();
    const { inviteToken } = await created(env);
    expect((await env.hostRaw({}, { action: "roster" })).status).toBe(404);
    expect((await env.hostRaw({ Authorization: "Basic abc" }, { action: "roster" })).status).toBe(404);
    expect((await env.host(inviteToken, { action: "roster" })).status).toBe(404);
  });

  it("모임 정보를 바꿔도 만료 시각은 그대로", async () => {
    const env = setup();
    const { hostToken, roster } = await created(env);
    const res = await env.host(hostToken, { action: "update-meeting", meeting: { name: "바뀐 모임", date: "2026-12-20", time: "" } });
    const updated = (await res.json()) as SharedRoster;
    expect(updated.meeting).toEqual({ name: "바뀐 모임", date: "2026-12-20", time: "" });
    expect(updated.expiresAt).toBe(roster.expiresAt);
  });

  it("직접 입력 교체와 삭제: 링크 제출자를 유지하고, 합쳐 6명을 넘으면 409", async () => {
    const env = setup();
    const { hostToken, inviteToken } = await created(env);
    await submit(env, inviteToken, 1);
    const replaced = (await (await env.host(hostToken, { action: "replace-direct", participants: [direct("b"), direct("c")] })).json()) as SharedRoster;
    expect(replaced.participants.map((p) => p.kind)).toEqual(["direct", "direct", "link"]);
    const tooMany = await env.host(hostToken, { action: "replace-direct", participants: ["1", "2", "3", "4", "5", "6"].map((id) => direct(id)) });
    expect(tooMany.status).toBe(409);
    const linkId = replaced.participants[2].id;
    const afterDelete = (await (await env.host(hostToken, { action: "delete", id: linkId })).json()) as SharedRoster;
    expect(afterDelete.participants.map((p) => p.id)).toEqual(["b", "c"]);
    expect((await env.host(hostToken, { action: "delete", id: "none" })).status).toBe(200);
    expect((await env.host(hostToken, { action: "unknown" })).status).toBe(400);
  });

  it("추천: 같은 시점의 목록을 함께 주고, 링크 제출자 경로에서는 위치 정보를 뺀다", async () => {
    const env = setup();
    const { hostToken, inviteToken } = await created(env);
    await submit(env, inviteToken, 1);
    const res = await env.host(hostToken, { action: "recommend" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as HostRecommendResponse;
    expect(body.roster.participants.map((p) => p.kind)).toEqual(["direct", "link"]);
    expect(body.result.candidates.length).toBeGreaterThan(0);

    const linkId = body.roster.participants[1].id;
    for (const candidate of body.result.candidates) {
      const self = candidate.participants.find((p) => p.id === "a")!;
      const linked = candidate.participants.find((p) => p.id === linkId)!;
      expect(self.journey.outbound).toMatchObject({ kind: "ok", directionsUrl: "https://map.kakao.com/link-secret" });
      expect(linked.journey.outbound).toEqual({
        kind: "ok",
        directionsUrl: null,
        alternatives: [{ durationSeconds: expect.any(Number), transfers: 1, walking: { kind: "known", meters: 120 }, steps: [], stepsComplete: false }],
      });
      expect(JSON.stringify(linked)).not.toMatch(/비밀역|link-secret|합성선|37\.12/);
    }
    // 손님의 위치는 이름·주소·좌표 어디에도 나오지 않는다.
    expect(JSON.stringify(body)).not.toMatch(/손님비밀|37\.58/);
    // 경로 조회에는 손님 좌표를 쓴다(귀가지 포함).
    const calls = vi.mocked(env.getRoutes).mock.calls;
    expect(calls.some(([, end]) => end.lat === 37.6)).toBe(true);
  });

  it("추천 중에 손님이 제출해도 응답의 목록과 결과는 같은 시점", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const env = setup({ getRoutes: async () => (await gate, routeResult(900)) });
    const { hostToken, inviteToken } = await created(env);
    await submit(env, inviteToken, 1);
    const pending = env.host(hostToken, { action: "recommend" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((await submit(env, inviteToken, 2)).status).toBe(200);
    release();
    const body = (await (await pending).json()) as HostRecommendResponse;
    expect(body.roster.participants).toHaveLength(2);
    expect(body.result.candidates[0].participants).toHaveLength(2);
  });

  it("링크 참여자의 자차 선택을 저장하고 주최자에게 위치 없이 주행 시간과 거리만 보여 준다", async () => {
    const getDrivingRoutes = vi.fn<GetTransitRoutes>(async () => {
      const transit = routeResult(420);
      if (transit.kind !== "ok") return transit;
      return { ...transit, routes: transit.routes.map((route) => ({ ...route, drivingDistanceMeters: 8700 })) };
    });
    const env = setup({ getDrivingRoutes });
    const { hostToken, inviteToken } = await created(env);
    const submission = { inviteToken, action: "submit", submissionId: "car-submit", participant: { ...guest(1), travelMode: "driving" } };
    expect((await env.join({ ...submission, participant: { ...submission.participant, travelMode: "invalid" } })).status).toBe(400);
    expect((await env.join(submission)).status).toBe(200);
    const response = await env.host(hostToken, { action: "recommend" });
    expect(response.status).toBe(200);
    const body = (await response.json()) as HostRecommendResponse;
    const driver = body.roster.participants[1];
    expect(driver).toEqual({ kind: "link", id: expect.any(String), name: "손님1", travelMode: "driving" });
    const journey = body.result.candidates[0].participants.find(({ id }) => id === driver.id)?.journey;
    expect(journey?.outbound).toMatchObject({ kind: "ok", directionsUrl: null, alternatives: [{ drivingDistanceMeters: 8700, steps: [] }] });
    expect(JSON.stringify(journey)).not.toMatch(/mapSegments|link-secret|비밀역/);
    expect(getDrivingRoutes).toHaveBeenCalledTimes(4);
  });

  it("참여자가 2명 미만이면 400, 조회 한도면 429", async () => {
    const env = setup();
    const { hostToken } = await created(env);
    expect((await env.host(hostToken, { action: "recommend" })).status).toBe(400);

    const quota = setup({ getRoutes: async () => ({ kind: "quota" }) });
    const made = await created(quota, [direct("a"), direct("b", 37.58)]);
    const res = await quota.host(made.hostToken, { action: "recommend" });
    expect(res.status).toBe(429);
  });

  it("만료된 모임의 주최자 동작은 410", async () => {
    const env = setup();
    const { hostToken } = await created(env);
    env.advance(72 * 3_600_000);
    expect((await env.host(hostToken, { action: "roster" })).status).toBe(410);
  });
});

describe("저장소 장애", () => {
  it("저장소 오류는 503으로 알리고 내용은 로그에 남기지 않는다", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const handlers = createShareHandlers({
      getStore: () => ({ transact: async () => Promise.reject(Object.assign(new Error("디스크 오류 손님비밀"), { code: "EACCES" })), close() {} }),
      getRoutes: async () => routeResult(1),
    });
    const res = await handlers.create(
      new Request("http://localhost", { method: "POST", body: JSON.stringify({ meeting: { name: "x", date: "", time: "" }, participants: [] }) }),
    );
    expect(res.status).toBe(503);
    expect(JSON.stringify(error.mock.calls)).not.toContain("손님비밀");
    error.mockRestore();
  });
});
