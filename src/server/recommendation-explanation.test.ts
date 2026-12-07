import { expect, it, vi } from "vitest";
import { createExplanationHandler } from "./recommendation-explanation";

const input = {
  people: 2,
  selected: { longestSeconds: 1000, totalSeconds: 1500 },
  comparison: { longestSeconds: 1100, totalSeconds: 1700 },
};

function request(body: object) {
  return new Request("http://localhost/api/recommend-explanation", { method: "POST", body: JSON.stringify(body) });
}

it("참여자 이름·좌표를 모델에 보내지 않는다", async () => {
  const explain = vi.fn(async () => "total" as const);
  const response = await createExplanationHandler(explain)(request({ ...input, name: "유니", coords: { lat: 1, lng: 2 } }));
  expect(explain).toHaveBeenCalledWith(input);
  expect(await response.json()).toEqual({ source: "ai", focus: "total" });
});

it("모델 장애 시 응답을 비교 근거로 대체한다", async () => {
  const response = await createExplanationHandler(async () => { throw new Error("timeout"); })(request(input));
  expect(await response.json()).toEqual({ source: "calculated", focus: "total" });
});

it("왕복 격차 계산용 최솟값은 숫자만 전달한다", async () => {
  const explain = vi.fn(async () => "balance" as const);
  const selected = { ...input.selected, shortestSeconds: 500 };
  const response = await createExplanationHandler(explain)(request({
    ...input, selected: { ...selected, participantName: "비공개" },
  }));
  expect(response.status).toBe(200);
  expect(explain).toHaveBeenCalledWith({ ...input, selected });
});

it("가장 긴 왕복보다 큰 최솟값은 거절한다", async () => {
  const explain = vi.fn(async () => "balance" as const);
  const response = await createExplanationHandler(explain)(request({
    ...input, selected: { ...input.selected, shortestSeconds: 1001 },
  }));
  expect(response.status).toBe(400);
  expect(explain).not.toHaveBeenCalled();
});
