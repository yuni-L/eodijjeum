import { withBasePath } from "@/shared/base-path";

export class ShareRequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function requestShare<Result>(
  segment: "" | "/host" | "/join",
  body: object,
  options: { hostToken?: string; signal?: AbortSignal } = {},
): Promise<Result> {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (options.hostToken) headers.set("Authorization", `Bearer ${options.hostToken}`);
  const response = await fetch(withBasePath(`/api/meeting-links${segment}`), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.error?.message;
    throw new ShareRequestError(response.status, typeof message === "string"
      ? message
      : response.status === 429 ? "요청 한도에 도달했어요."
        : "요청을 처리하지 못했어요. 다시 시도해 주세요.");
  }
  return response.json() as Promise<Result>;
}
