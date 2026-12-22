export const explanationFocuses = ["longest", "total", "balance"] as const;
export type ExplanationFocus = (typeof explanationFocuses)[number];

export type ExplanationMetric = { longestSeconds: number; totalSeconds: number; shortestSeconds?: number };

export type ExplanationMetrics = {
  people: number;
  selected: ExplanationMetric;
  comparison: ExplanationMetric | null;
};

export type ExplanationResult = {
  source: "ai" | "calculated";
  focus: ExplanationFocus;
};
