import { notFound } from "next/navigation";
import { HostPreview } from "@/components/preview/HostPreview";
import { RecommendationPreview } from "@/components/preview/RecommendationPreview";
import { hostLabels, recommendationLabels } from "../screens";
import type { HostScreen, RecommendationScreen } from "../screens";

function isHostScreen(screen: string): screen is HostScreen {
  return Object.hasOwn(hostLabels, screen);
}

function isRecommendationScreen(screen: string): screen is RecommendationScreen {
  return Object.hasOwn(recommendationLabels, screen);
}

export function generateStaticParams() {
  return [...Object.keys(hostLabels), ...Object.keys(recommendationLabels)].map((screen) => ({ screen }));
}

export default async function PreviewScreenPage({ params }: PageProps<"/preview/[screen]">) {
  const { screen } = await params;

  if (isHostScreen(screen)) return <HostPreview screen={screen} />;
  if (isRecommendationScreen(screen)) return <RecommendationPreview screen={screen} />;

  notFound();
}
