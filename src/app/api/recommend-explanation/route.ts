import { chooseExplanationFocus } from "@/server/openai-explanation";
import { createExplanationHandler } from "@/server/recommendation-explanation";

export const POST = createExplanationHandler(chooseExplanationFocus);
