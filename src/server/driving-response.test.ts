import { describe, expect, it } from "vitest";
import { normalizeDrivingHttpError, normalizeDrivingResponse } from "./driving-response";

// 합성 응답만 쓴다.
const ok = (summary: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  trans_id: "synthetic",
  routes: [{ result_code: 0, result_msg: "길찾기 성공", summary, ...extra }],
});

describe("normalizeDrivingResponse", () => {
  it("성공: 요약의 시간·거리만 대중교통 경로 모양으로 옮긴다", () => {
    const body = ok(
      { duration: 5520, distance: 154321, fare: { taxi: 150000, toll: 7000 }, origin: { name: "", x: 126.9, y: 37.5 } },
      { sections: [{ roads: [{ name: "비밀도로", vertexes: [126.9, 37.5] }], guides: [{ name: "안내" }] }] },
    );
    expect(normalizeDrivingResponse(body)).toEqual({
      kind: "ok",
      directionsUrl: null,
      routes: [
        {
          durationSeconds: 5520,
          transfers: 0,
          walking: { kind: "no-walking-steps" },
          steps: [],
          stepsComplete: false,
          segments: [],
          drivingDistanceMeters: 154321,
        },
      ],
    });
    expect(JSON.stringify(normalizeDrivingResponse(body))).not.toMatch(/비밀도로|vertexes|126\.9|fare/);
  });

  it.each([1, 101, 102, 103, 105, 106, 107])("result_code %i은 경로 없음", (code) => {
    expect(normalizeDrivingResponse({ routes: [{ result_code: code, result_msg: "합성" }] })).toEqual({ kind: "no-route" });
  });

  it("result_code 104(출발·도착 5m 이내)는 같은 지점으로 본다", () => {
    expect(normalizeDrivingResponse({ routes: [{ result_code: 104, result_msg: "합성" }] })).toEqual({ kind: "same-point" });
  });

  it.each([
    ["목록에 없는 결과 코드 2", { routes: [{ result_code: 2, summary: { duration: 1, distance: 1 } }] }],
    ["목록에 없는 결과 코드 100", { routes: [{ result_code: 100 }] }],
    ["목록에 없는 결과 코드 108", { routes: [{ result_code: 108 }] }],
    ["목록에 없는 결과 코드 201", { routes: [{ result_code: 201 }] }],
    ["문자열 104", { routes: [{ result_code: "104" }] }],
    ["문자열 결과 코드", { routes: [{ result_code: "0", summary: { duration: 1, distance: 1 } }] }],
    ["routes 없음", {}],
    ["routes 비어 있음", { routes: [] }],
    ["summary 없음", { routes: [{ result_code: 0 }] }],
    ["음수 시간", ok({ duration: -1, distance: 10 })],
    ["NaN 거리", ok({ duration: 10, distance: Number.NaN })],
    ["문자열 숫자", ok({ duration: "10", distance: 10 })],
    ["거리 없음", ok({ duration: 10 })],
    ["본문이 배열", []],
    ["본문 null", null],
  ])("%s → upstream-error", (_label, body) => {
    expect(normalizeDrivingResponse(body)).toEqual({ kind: "upstream-error" });
  });

  it("시간·거리가 0이어도 성공(같은 건물 등)", () => {
    expect(normalizeDrivingResponse(ok({ duration: 0, distance: 0 }))).toMatchObject({ kind: "ok", routes: [{ durationSeconds: 0, drivingDistanceMeters: 0 }] });
  });
});

describe("normalizeDrivingHttpError", () => {
  it.each([
    [429, "quota"],
    [401, "configuration"],
    [403, "configuration"],
    [400, "upstream-error"],
    [500, "upstream-error"],
    [503, "upstream-error"],
  ] as const)("%i → %s", (status, kind) => {
    expect(normalizeDrivingHttpError(status)).toEqual({ kind });
  });
});
