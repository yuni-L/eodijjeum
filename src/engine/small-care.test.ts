import { describe, expect, it } from "vitest";
import type { JourneyLeg, JourneyRoute } from "@/shared/journey";
import type { RecommendationResult, RecommendedCandidate } from "@/shared/recommendation";
import { chooseSmallCare } from "./small-care";

function route(durationSeconds: number, transfers: number, meters?: number): JourneyRoute {
  return {
    durationSeconds,
    transfers,
    walking: meters === undefined ? { kind: "missing" } : { kind: "known", meters },
    steps: [],
    stepsComplete: false,
  };
}

function leg(...alternatives: JourneyRoute[]): JourneyLeg {
  return { kind: "ok", alternatives, directionsUrl: null };
}

function candidate(id: string, cared: JourneyLeg, other: number): RecommendedCandidate {
  const second: JourneyLeg = leg(route(other, 0));
  const caredSeconds = cared.kind === "ok" ? cared.alternatives[0].durationSeconds : 0;
  return {
    id, name: id, location: { lat: 37.5, lng: 127 }, maxRoundTripSeconds: Math.max(caredSeconds, other) * 2,
    totalRoundTripSeconds: (caredSeconds + other) * 2,
    participants: [
      { id: "a", journey: { outbound: cared, returning: cared }, roundTripSeconds: caredSeconds * 2 },
      { id: "b", journey: { outbound: second, returning: second }, roundTripSeconds: other * 2 },
    ],
  };
}

function result(base: RecommendedCandidate, ...alternatives: RecommendedCandidate[]): RecommendationResult {
  return {
    candidates: [base], eligibleCandidates: [base, ...alternatives], estimatedCandidates: 3,
    comparedCandidates: 3, unavailableCandidates: 0, quotaReached: false, fairId: base.id, fastestId: base.id,
  };
}

describe("작은 배려", () => {
  it("모든 조회 후보 중 다른 사람의 왕복 증가가 허용 범위인 후보를 골라 다시 합산한다", () => {
    const baseline = candidate("base", leg(route(600, 2)), 600);
    const safe = candidate("safe", leg(route(650, 1), route(710, 0)), 690);
    const tooFar = candidate("far", leg(route(390, 0)), 800);
    const choice = chooseSmallCare(result(baseline, safe, tooFar), "a", "transfers");
    expect(choice).toMatchObject({
      before: 4,
      after: 0,
      timeChangeSeconds: 220,
      otherMaxIncreaseSeconds: 180,
      candidate: { id: "safe", maxRoundTripSeconds: 1420, totalRoundTripSeconds: 2800 },
    });
  });

  it("도보 기준이 확인되지 않으면 작은 배려를 적용하지 않는다", () => {
    const baseline = candidate("base", leg(route(600, 2)), 600);
    const option = candidate("option", leg(route(650, 0, 10)), 500);
    expect(chooseSmallCare(result(baseline, option), "a", "walking")).toEqual({ kind: "missing-walking-distance" });
  });

  it("도보 구간이 없는 대안은 0m로 비교하고 이미 0m인 경로는 개선 없음으로 처리한다", () => {
    const withoutWalking = { ...route(690, 1), walking: { kind: "no-walking-steps" as const } };
    const baseline = candidate("base", leg(route(600, 1, 120), withoutWalking), 600);
    expect(chooseSmallCare(result(baseline), "a", "walking")).toMatchObject({ kind: "choice", before: 240, after: 0 });
    const noWalkingBaseline = candidate("base", leg(withoutWalking), 600);
    expect(chooseSmallCare(result(noWalkingBaseline), "a", "walking")).toEqual({ kind: "no-improvement" });
  });

  it("배려가 가능한 후보가 다른 참여자의 시간 허용 폭을 넘는 상황을 구분한다", () => {
    const baseline = candidate("base", leg(route(600, 2)), 600);
    const overLimit = candidate("over-limit", leg(route(650, 0)), 750);
    expect(chooseSmallCare(result(baseline, overLimit), "a", "transfers")).toEqual({ kind: "over-limit" });
  });

  it("같은 후보의 이미 받은 다른 경로도 선택할 수 있다", () => {
    const baseline = candidate("base", leg(route(600, 1), route(660, 0)), 600);
    const choice = chooseSmallCare(result(baseline), "a", "transfers");
    expect(choice).toMatchObject({ kind: "choice", candidate: { id: "base" }, preferred: { returning: { transfers: 0 } } });
  });
});
