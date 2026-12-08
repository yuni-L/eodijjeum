import { describe, expect, it } from "vitest";
import type { JourneyLeg, JourneyRoute } from "@/shared/journey";
import type { RecommendationParticipant, RecommendedCandidate } from "@/shared/recommendation";
import type { CandidateStation } from "./candidate-stations";
import { distanceMeters, evaluateCandidate, pickCandidates, selectCandidateStations } from "./recommendation";

// 합성 좌표와 합성 경로만 쓴다.
function station(id: string, lat: number, lng: number): CandidateStation {
  return { id, name: `${id}역`, location: { lat, lng }, wikidata: "Q1" };
}

function person(id: string, lat: number, lng: number, returnTo = { lat, lng }): RecommendationParticipant {
  return { id, origin: { lat, lng }, returnTo };
}

function route(durationSeconds: number): JourneyRoute {
  return { durationSeconds, transfers: 0, walking: { kind: "missing" }, steps: [], stepsComplete: false };
}

function ok(...durations: number[]): JourneyLeg {
  return { kind: "ok", alternatives: durations.map(route), directionsUrl: null };
}

function candidate(id: string, maxRoundTripSeconds: number, totalRoundTripSeconds: number): RecommendedCandidate {
  return { id, name: `${id}역`, location: { lat: 37.5, lng: 127 }, maxRoundTripSeconds, totalRoundTripSeconds, participants: [] };
}

describe("distanceMeters", () => {
  it("같은 점은 0m, 위도 0.01도는 약 1.1km", () => {
    expect(distanceMeters({ lat: 37.5, lng: 127 }, { lat: 37.5, lng: 127 })).toBe(0);
    const meters = distanceMeters({ lat: 37.5, lng: 127 }, { lat: 37.51, lng: 127 });
    expect(meters).toBeGreaterThan(1100);
    expect(meters).toBeLessThan(1125);
  });
});

describe("selectCandidateStations", () => {
  const near = station("near", 37.5, 127.0);
  const middle = station("middle", 37.55, 127.0);
  const far = station("far", 37.7, 127.0);

  it("가장 먼 사람 70% + 평균 30%가 작은 순서로 고른다", () => {
    const people = [person("a", 37.5, 127.0), person("b", 37.6, 127.0)];
    // near: a 0 / b 22km, middle: a 11 / b 11 → middle이 앞선다
    expect(selectCandidateStations(people, [near, far, middle], 2).map((item) => item.id)).toEqual(["middle", "near"]);
  });

  it("귀가지까지의 거리도 계산에 넣는다", () => {
    const outAndBack = [person("a", 37.5, 127.0, { lat: 37.7, lng: 127.0 })];
    const besideOrigin = station("beside-origin", 37.5, 127.05);
    const onTheWay = station("on-the-way", 37.6, 127.0);
    // 출발지만 보면 beside-origin(약 4.4km)이 가깝지만, 귀가지까지 더하면 on-the-way(약 22km)가 beside-origin(약 27km)보다 가깝다.
    expect(selectCandidateStations(outAndBack, [besideOrigin, onTheWay], 1).map((item) => item.id)).toEqual(["on-the-way"]);
  });

  it("점수가 같으면 id 순서이고, limit만큼만 고른다", () => {
    const people = [person("a", 37.6, 127.0)];
    const twinA = station("b-twin", 37.61, 127.0);
    const twinB = station("a-twin", 37.59, 127.0);
    expect(selectCandidateStations(people, [twinA, twinB, far], 1).map((item) => item.id)).toEqual(["a-twin"]);
  });

  it("참여자가 없거나 limit이 0이면 빈 목록", () => {
    expect(selectCandidateStations([], [near], 4)).toEqual([]);
    expect(selectCandidateStations([person("a", 37.5, 127)], [near], 0)).toEqual([]);
  });
});

describe("evaluateCandidate", () => {
  const place = station("x", 37.5, 127.0);
  const people = [person("a", 37.4, 127.1), person("b", 37.6, 126.9)];

  it("방향별 최단 대안을 더해 왕복을 만들고, 가장 긴 왕복과 합계를 낸다", () => {
    const legs: Record<string, [JourneyLeg, JourneyLeg]> = { a: [ok(1800, 1500), ok(1600)], b: [ok(2400), ok(2600, 2200)] };
    const result = evaluateCandidate(place, people, (p) => ({ outbound: legs[p.id][0], returning: legs[p.id][1] }));
    expect(result.kind).toBe("compared");
    if (result.kind !== "compared") return;
    expect(result.candidate.participants.map((p) => [p.id, p.roundTripSeconds])).toEqual([["a", 3100], ["b", 4600]]);
    expect(result.candidate).toMatchObject({ id: "x", name: "x역", maxRoundTripSeconds: 4600, totalRoundTripSeconds: 7700 });
    expect(result.candidate.participants[0].journey.outbound).toBe(legs.a[0]);
  });

  it("같은 지점 방향은 0초로 센다", () => {
    const result = evaluateCandidate(place, people, (p) => ({
      outbound: p.id === "a" ? { kind: "same-point" } : ok(1000),
      returning: p.id === "a" ? { kind: "same-point" } : ok(1200),
    }));
    expect(result.kind === "compared" && result.candidate.participants.map((p) => p.roundTripSeconds)).toEqual([0, 2200]);
  });

  it("한 방향이라도 경로가 없으면 no-route", () => {
    const result = evaluateCandidate(place, people, (p) => ({
      outbound: ok(1000),
      returning: p.id === "b" ? { kind: "no-route" } : ok(1000),
    }));
    expect(result).toEqual({ kind: "no-route" });
  });

  it("경로 없음이 확인되면 다른 방향의 장애가 있어도 no-route", () => {
    const result = evaluateCandidate(place, people, (p) => ({
      outbound: p.id === "a" ? { kind: "upstream-error" } : ok(1000),
      returning: p.id === "b" ? { kind: "no-route" } : ok(1000),
    }));
    expect(result).toEqual({ kind: "no-route" });
  });

  it.each(["upstream-error", "timeout", "quota", "configuration"] as const)("%s 방향이 있으면 unavailable", (kind) => {
    const result = evaluateCandidate(place, people, (p) => ({ outbound: ok(1000), returning: p.id === "a" ? { kind } : ok(1000) }));
    expect(result).toEqual({ kind: "unavailable" });
  });

  it("조회하지 못한 방향(undefined)이나 대안이 빈 ok는 unavailable", () => {
    expect(evaluateCandidate(place, people, () => ({ outbound: ok(1000) }))).toEqual({ kind: "unavailable" });
    expect(evaluateCandidate(place, people, () => ({ outbound: ok(), returning: ok(1000) }))).toEqual({ kind: "unavailable" });
  });
});

describe("pickCandidates", () => {
  it("비교할 후보가 없으면 빈 결과", () => {
    expect(pickCandidates([])).toEqual({ candidates: [], fairId: null, fastestId: null });
  });

  it("가장 공평한 곳과 가장 빠른 곳이 다르면 두 곳, 공평한 곳이 먼저", () => {
    const fair = candidate("fair", 8000, 20000);
    const fast = candidate("fast", 9000, 18000);
    const other = candidate("other", 9500, 19000);
    const result = pickCandidates([other, fast, fair]);
    expect(result.candidates.map((item) => item.id)).toEqual(["fair", "fast"]);
    expect(result).toMatchObject({ fairId: "fair", fastestId: "fast" });
  });

  it("같은 곳이 두 기준을 모두 만족하면 공평성 차순위를 두 번째로 둔다", () => {
    const best = candidate("best", 8000, 18000);
    const runnerUp = candidate("runner", 8500, 19500);
    const fasterButLessFair = candidate("third", 9000, 18500);
    const result = pickCandidates([fasterButLessFair, runnerUp, best]);
    expect(result.candidates.map((item) => item.id)).toEqual(["best", "runner"]);
    expect(result).toMatchObject({ fairId: "best", fastestId: "best" });
  });

  it("후보가 하나면 한 곳만", () => {
    expect(pickCandidates([candidate("only", 1, 2)]).candidates.map((item) => item.id)).toEqual(["only"]);
  });

  it("공평성 동점은 합계, 그다음 id / 빠르기 동점은 가장 긴 왕복, 그다음 id", () => {
    const a = candidate("a", 8000, 20000);
    const b = candidate("b", 8000, 19000);
    expect(pickCandidates([a, b]).fairId).toBe("b");
    const c = candidate("c", 9000, 18000);
    const d = candidate("d", 8500, 18000);
    expect(pickCandidates([c, d]).fastestId).toBe("d");
    const e = candidate("e", 8000, 18000);
    const f = candidate("f", 8000, 18000);
    expect(pickCandidates([f, e])).toMatchObject({ fairId: "e", fastestId: "e" });
  });
});
