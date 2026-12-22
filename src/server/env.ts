import "server-only";

export function getKakaoRestApiKey(): string | undefined {
  const key = process.env.KAKAO_REST_API_KEY?.trim();
  return key || undefined;
}

export function getOpenAiExplanationConfig() {
  const key = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.EODIJJEUM_AI_MODEL?.trim();
  return key && model ? { key, model } : null;
}
