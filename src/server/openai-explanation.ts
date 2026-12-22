import "server-only";

import { explanationFocuses } from "@/shared/recommendation-explanation";
import type { ExplanationFocus, ExplanationMetrics } from "@/shared/recommendation-explanation";
import { getOpenAiExplanationConfig } from "./env";
import { createFileDailyBudget } from "./route-budget";
import { defaultShareDataDir } from "./share-store";

const budgetKey = Symbol.for("eodijjeum.ai-explanation-budget");
const scope = globalThis as typeof globalThis & { [budgetKey]?: ReturnType<typeof createFileDailyBudget> };

export async function chooseExplanationFocus(metrics: ExplanationMetrics): Promise<ExplanationFocus | null> {
  const config = getOpenAiExplanationConfig();
  if (!config) return null;
  scope[budgetKey] ??= createFileDailyBudget(defaultShareDataDir(), 30, undefined, "ai-explanation-budget.json");
  if (await scope[budgetKey].take() === "denied") return null;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.model,
      store: false,
      max_output_tokens: 150,
      instructions: "Choose what would help people understand the trade-off between the two meeting candidates. Use longest when the selected candidate reduces the longest trip; use total when it reduces combined travel; use balance to focus on the spread between the longest and shortest trip. If the two time criteria favor different candidates, pick the one the selected candidate improves. Never invent data.",
      input: JSON.stringify(metrics),
      text: { format: {
        type: "json_schema",
        name: "recommendation_reason_focus",
        strict: true,
        schema: {
          type: "object",
          properties: { focus: { type: "string", enum: explanationFocuses } },
          required: ["focus"],
          additionalProperties: false,
        },
      } },
    }),
  });
  if (!response.ok) return null;
  const payload = await response.json() as { output?: { content?: { type: string; text?: string }[] }[] };
  const text = payload.output?.flatMap((item) => item.content ?? [])
    .find((item) => item.type === "output_text")?.text;
  if (!text) return null;
  const selected = (JSON.parse(text) as { focus?: ExplanationFocus }).focus;
  if (selected === "longest" && metrics.comparison && metrics.selected.longestSeconds < metrics.comparison.longestSeconds) return selected;
  if (selected === "total" && metrics.comparison && metrics.selected.totalSeconds < metrics.comparison.totalSeconds) return selected;
  return selected === "balance" ? selected : null;
}
