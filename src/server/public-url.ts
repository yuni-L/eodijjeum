// 바깥 사람에게 줄 전체 주소(공유·참여 링크)를 서버에서 만들 때 쓴다.
// 앞단 프록시(Caddy, ngrok)가 붙인 X-Forwarded-Proto/Host를 반영해 https://공개주소/basePath/... 형태로 만든다.
// 프록시를 거치지 않은 요청은 요청 URL의 프로토콜과 호스트를 쓴다.
// 현재 이 함수를 쓰는 서버 코드는 없다. 참여 링크를 서버에서 만들 때 사용한다.

import { basePath as configuredBasePath, withBasePath } from "@/shared/base-path";

// 쉼표로 이어진 여러 프록시 값 중 가장 바깥(첫 번째) 값을 쓴다.
function firstHeaderValue(headers: Headers, name: string): string | undefined {
  const value = headers.get(name)?.split(",")[0]?.trim();
  return value ? value : undefined;
}

// 호스트 이름(과 포트)만 허용한다. 경로·사용자 정보·공백이 섞인 값은 무시한다.
function isHost(value: string): boolean {
  return /^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(value);
}

export function publicUrl(request: Request, path: string, basePath: string = configuredBasePath): string {
  const requestUrl = new URL(request.url);
  const forwardedProto = firstHeaderValue(request.headers, "x-forwarded-proto")?.toLowerCase();
  const forwardedHost = firstHeaderValue(request.headers, "x-forwarded-host");

  const protocol = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : requestUrl.protocol.replace(":", "");
  const host = forwardedHost && isHost(forwardedHost) ? forwardedHost : requestUrl.host;
  return `${protocol}://${host}${withBasePath(path, basePath)}`;
}
