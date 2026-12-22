import { describe, expect, it } from "vitest";
import type { JourneyAlternative, WalkingDistance } from "./journey";
import { compareJourneyAlternatives } from "./route-comparison";

// 합성 지표만 쓴다. 시간은 초다.
function alt(durationSeconds: number, transfers: number, walking: WalkingDistance = { kind: "no-walking-steps" }): JourneyAlternative {
  return { durationSeconds, transfers, walking };
}

describe("compareJourneyAlternatives", () => {
  it("대안이 없으면 빈 배열", () => {
    expect(compareJourneyAlternatives([])).toEqual([]);
  });

  it("대안이 하나면 두 기준을 함께 표시한 한 줄", () => {
    const only = alt(1500, 1);
    expect(compareJourneyAlternatives([only])).toEqual([
      { route: only, fastest: true, fewestTransfers: true },
    ]);
  });

  it("가장 빠른 길과 환승이 가장 적은 길을 나란히 둔다", () => {
    // 실측과 같은 모양: 환승 0회 1964초, 1회 1574초, 2회 1478초 + 나머지
    const direct = alt(1964, 0);
    const oneTransfer = alt(1574, 1);
    const twoTransfers = alt(1478, 2, { kind: "known", meters: 223 });
    const slowA = alt(2100, 1);
    const slowB = alt(1700, 2);
    const result = compareJourneyAlternatives([oneTransfer, slowA, direct, twoTransfers, slowB]);

    expect(result).toEqual([
      { route: twoTransfers, fastest: true, fewestTransfers: false },
      { route: direct, fastest: false, fewestTransfers: true },
    ]);
  });

  it("같은 대안이 두 기준을 모두 만족하면 한 줄로 합친다", () => {
    const best = alt(1200, 0);
    const result = compareJourneyAlternatives([alt(1500, 1), best, alt(1300, 1)]);
    expect(result).toEqual([{ route: best, fastest: true, fewestTransfers: true }]);
  });

  it("가장 빠른 길이 여럿이면 환승이 적은 쪽, 그래도 같으면 API 순서가 앞선 쪽", () => {
    const fastMore = alt(1400, 2);
    const fastLessFirst = alt(1400, 1);
    const fastLessSecond = alt(1400, 1);
    const result = compareJourneyAlternatives([fastMore, fastLessFirst, fastLessSecond, alt(1800, 0)]);
    expect(result[0].route).toBe(fastLessFirst);
  });

  it("환승이 가장 적은 길이 여럿이면 시간이 짧은 쪽, 그래도 같으면 API 순서가 앞선 쪽", () => {
    const directSlow = alt(2000, 0);
    const directFirst = alt(1800, 0);
    const directSecond = alt(1800, 0);
    const result = compareJourneyAlternatives([alt(1200, 2), directSlow, directFirst, directSecond]);
    expect(result[1]).toEqual({ route: directFirst, fastest: false, fewestTransfers: true });
  });

  it("지표가 똑같으면 먼저 받은 대안을 표시한다", () => {
    const first = alt(1500, 1);
    const twin = alt(1500, 1);
    const result = compareJourneyAlternatives([first, twin]);
    expect(result).toEqual([{ route: first, fastest: true, fewestTransfers: true }]);
  });

  it("도보는 비교에 쓰지 않는다: 도보 정보 없음을 0으로 보고 앞세우지 않는다", () => {
    const known = alt(1500, 1, { kind: "known", meters: 400 });
    const unknown = alt(1500, 1, { kind: "missing" });
    const noSteps = alt(1500, 1, { kind: "no-walking-steps" });
    const result = compareJourneyAlternatives([known, unknown, noSteps]);
    expect(result[0].route).toBe(known);
  });

  it("원래 배열을 바꾸지 않고 같은 객체를 돌려준다", () => {
    const input = [alt(1800, 0), alt(1200, 2), alt(1500, 1)];
    const snapshot = [...input];
    const result = compareJourneyAlternatives(input);
    expect(input).toEqual(snapshot);
    expect(input.map((route, index) => route === snapshot[index])).toEqual([true, true, true]);
    expect(result[0].route).toBe(input[1]);
    expect(result[1].route).toBe(input[0]);
  });

  it("선택한 대안의 탑승 단계가 그대로 따라온다", () => {
    const fastest = { ...alt(1200, 1), steps: [{ mode: "SUBWAY" }] };
    const fewest = { ...alt(1500, 0), steps: [{ mode: "BUS" }] };
    const result = compareJourneyAlternatives([fewest, fastest]);
    expect(result.map((item) => item.route.steps)).toEqual([fastest.steps, fewest.steps]);
  });
});
