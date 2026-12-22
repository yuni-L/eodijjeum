import { describe, expect, it } from "vitest";
import { publicUrl } from "./public-url";

function request(headers: Record<string, string> = {}, url = "http://localhost:3001/eodijjeum/api/test") {
  return new Request(url, { headers });
}

describe("publicUrl", () => {
  it("프록시 헤더가 있으면 공개 프로토콜·호스트와 basePath로 만든다", () => {
    const req = request({ "x-forwarded-proto": "https", "x-forwarded-host": "dwindle-parade-dry.ngrok-free.dev" });
    expect(publicUrl(req, "/join/abc", "/eodijjeum")).toBe("https://dwindle-parade-dry.ngrok-free.dev/eodijjeum/join/abc");
  });

  it("여러 프록시를 거친 값은 가장 바깥(첫 번째) 값을 쓴다", () => {
    const req = request({ "x-forwarded-proto": "https, http", "x-forwarded-host": "public.example.dev, internal:3001" });
    expect(publicUrl(req, "/join/abc", "/eodijjeum")).toBe("https://public.example.dev/eodijjeum/join/abc");
  });

  it("프록시 헤더가 없으면 요청 주소를 쓰고, basePath가 없으면 루트 경로", () => {
    expect(publicUrl(request({}, "http://localhost:3000/api/test"), "/join/abc", "")).toBe("http://localhost:3000/join/abc");
  });

  it.each([
    ["경로가 섞인 호스트", { "x-forwarded-host": "evil.example/path" }],
    ["사용자 정보가 섞인 호스트", { "x-forwarded-host": "user@evil.example" }],
    ["공백이 섞인 호스트", { "x-forwarded-host": "evil example" }],
  ])("%s는 무시하고 요청 호스트를 쓴다", (_label, headers) => {
    expect(publicUrl(request(headers), "/join/abc", "/eodijjeum")).toBe("http://localhost:3001/eodijjeum/join/abc");
  });

  it("http/https가 아닌 프로토콜 헤더는 무시한다", () => {
    expect(publicUrl(request({ "x-forwarded-proto": "javascript" }), "/join/abc", "/eodijjeum")).toBe(
      "http://localhost:3001/eodijjeum/join/abc",
    );
  });

  it("호스트에 포트가 있으면 유지한다", () => {
    const req = request({ "x-forwarded-proto": "http", "x-forwarded-host": "192.168.0.10:8080" });
    expect(publicUrl(req, "/join/abc", "/eodijjeum")).toBe("http://192.168.0.10:8080/eodijjeum/join/abc");
  });
});
