import { describe, expect, it } from "vitest";
import { normalizeBasePath, withBasePath } from "./base-path";

describe("normalizeBasePath", () => {
  it.each([
    [undefined, ""],
    ["", ""],
    ["  ", ""],
    ["/", ""],
    ["/eodijjeum", "/eodijjeum"],
    ["eodijjeum", "/eodijjeum"],
    ["/eodijjeum/", "/eodijjeum"],
    [" /apps/eodijjeum// ", "/apps/eodijjeum"],
  ])("%j → %j", (value, expected) => {
    expect(normalizeBasePath(value)).toBe(expected);
  });

  it.each(["/eodi jjeum", "/eodijjeum?x=1", "/eodijjeum#a", "https://example.com/eodijjeum", "/a//b"])(
    "%j는 오류",
    (value) => {
      expect(() => normalizeBasePath(value)).toThrow(/EODIJJEUM_BASE_PATH/);
    },
  );
});

describe("withBasePath", () => {
  it("basePath가 없으면 경로 그대로", () => {
    expect(withBasePath("/api/places", "")).toBe("/api/places");
  });

  it("basePath를 앞에 붙인다", () => {
    expect(withBasePath("/api/places", "/eodijjeum")).toBe("/eodijjeum/api/places");
    expect(withBasePath("/", "/eodijjeum")).toBe("/eodijjeum/");
  });

  it("/로 시작하지 않는 경로는 오류", () => {
    expect(() => withBasePath("api/places", "/eodijjeum")).toThrow();
  });

  it("환경 변수가 없는 테스트 환경에서는 기본값이 루트", () => {
    expect(withBasePath("/api/places")).toBe("/api/places");
  });
});
