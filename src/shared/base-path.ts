// 하위 경로 배포(예: https://example.com/eodijjeum) 지원.
// next.config.ts가 EODIJJEUM_BASE_PATH를 basePath로 쓰고, 같은 값을 NEXT_PUBLIC_BASE_PATH로 브라우저 코드에 넣는다.
// <Link>, router.push/replace, redirect는 Next가 basePath를 붙이지만 fetch와 직접 만드는 전체 주소에는 붙지 않는다.

// "", "/" → "" (루트). "eodijjeum", "/eodijjeum/" → "/eodijjeum".
export function normalizeBasePath(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "" || trimmed === "/") return "";
  const path = `/${trimmed.replace(/^\/+|\/+$/g, "")}`;
  if (!/^(\/[A-Za-z0-9._~-]+)+$/.test(path)) {
    throw new Error(`EODIJJEUM_BASE_PATH 값이 올바르지 않아요: "${value}". 예: /eodijjeum`);
  }
  return path;
}

export const basePath = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

// "/api/places" → "/eodijjeum/api/places" (basePath가 없으면 그대로).
export function withBasePath(path: string, prefix: string = basePath): string {
  if (!path.startsWith("/")) throw new Error(`앱 경로는 /로 시작해야 해요: "${path}"`);
  return `${prefix}${path}`;
}
