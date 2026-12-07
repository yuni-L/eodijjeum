import "server-only";

export function getKakaoRestApiKey(): string | undefined {
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  return key || undefined;
}
