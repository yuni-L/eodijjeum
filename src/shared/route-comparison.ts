import type { JourneyAlternative } from "./journey";

type FeaturedAlternative<Route> = {
  route: Route;
  fastest: boolean;
  fewestTransfers: boolean;
};

export function compareJourneyAlternatives<Route extends JourneyAlternative>(
  alternatives: readonly Route[],
): FeaturedAlternative<Route>[] {
  if (alternatives.length === 0) return [];

  let fastest = alternatives[0];
  let fewest = fastest;
  for (const route of alternatives) {
    const timeDifference = route.durationSeconds - fastest.durationSeconds;
    const transferDifference = route.transfers - fewest.transfers;
    // 같으면 두 번째 지표를 비교하고, 두 지표가 모두 같으면 API 순서를 유지한다.
    if ((timeDifference || route.transfers - fastest.transfers) < 0) fastest = route;
    if ((transferDifference || route.durationSeconds - fewest.durationSeconds) < 0) fewest = route;
  }

  return fastest === fewest
    ? [{ route: fastest, fastest: true, fewestTransfers: true }]
    : [
        { route: fastest, fastest: true, fewestTransfers: false },
        { route: fewest, fastest: false, fewestTransfers: true },
      ];
}
