import type { JourneyData, JourneyLeg, JourneyRoute } from "@/shared/journey";
import type { RecommendationResult, RecommendedCandidate, RecommendedParticipant } from "@/shared/recommendation";
import { compareJourneyAlternatives } from "@/shared/route-comparison";

export type CareItem = "time" | "transfers" | "walking";
export type PreferredRoutes = { outbound?: JourneyRoute; returning?: JourneyRoute };

type CareChoice = {
  kind: "choice";
  candidate: RecommendedCandidate;
  participantId: string;
  preferred: PreferredRoutes;
  before: number;
  after: number;
  timeChangeSeconds: number;
  otherMaxIncreaseSeconds: number;
};

function metric(route: JourneyRoute, item: CareItem): number | null {
  switch (item) {
    case "time": return route.durationSeconds;
    case "transfers": return route.transfers;
    case "walking": return route.walking.kind === "known" ? route.walking.meters
      : route.walking.kind === "no-walking-steps" ? 0 : null;
  }
}

function choose(leg: JourneyLeg, item: CareItem, useDefault: boolean) {
  if (leg.kind === "same-point") return { value: 0, seconds: 0, route: undefined };
  if (leg.kind !== "ok") return null;
  const selected = useDefault
    ? compareJourneyAlternatives(leg.alternatives)[0]?.route
    : [...leg.alternatives].filter((route) => metric(route, item) !== null).sort((a, b) => (
        (metric(a, item) ?? Infinity) - (metric(b, item) ?? Infinity)
          || a.durationSeconds - b.durationSeconds || a.transfers - b.transfers
      ))[0];
  if (!selected) return null;
  const value = metric(selected, item);
  return value === null ? null : { value, seconds: selected.durationSeconds, route: selected };
}

function choosePair(journey: JourneyData, item: CareItem, useDefault: boolean) {
  const outbound = choose(journey.outbound, item, useDefault);
  const returning = choose(journey.returning, item, useDefault);
  if (!outbound || !returning) return null;
  return {
    value: outbound.value + returning.value,
    seconds: outbound.seconds + returning.seconds,
    routes: { outbound: outbound.route, returning: returning.route },
  };
}

function otherIncrease(candidate: RecommendedCandidate, baseline: RecommendedCandidate, caredId: string) {
  let maxIncrease = 0;
  for (const person of candidate.participants) {
    if (person.id === caredId) continue;
    const before = baseline.participants.find(({ id }) => id === person.id);
    if (!before) return null;
    const increase = person.roundTripSeconds - before.roundTripSeconds;
    if (increase > Math.min(before.roundTripSeconds * 0.2, 15 * 60)) return null;
    maxIncrease = Math.max(maxIncrease, increase);
  }
  return maxIncrease;
}

type CareOutcome = CareChoice | { kind: "missing-walking-distance" | "no-improvement" | "over-limit" };

export function chooseSmallCare(result: RecommendationResult, participantId: string, item: CareItem): CareOutcome {
  const baseline = result.candidates.find(({ id }) => id === result.fairId);
  const initial = baseline?.participants.find(({ id }) => id === participantId);
  if (!baseline || !initial) return { kind: "no-improvement" };
  const before = choosePair(initial.journey, item, true);
  if (!before) return { kind: item === "walking" ? "missing-walking-distance" : "no-improvement" };
  const options: CareChoice[] = [];
  let exceededLimit = false;

  for (const candidate of result.eligibleCandidates ?? result.candidates) {
    const person = candidate.participants.find(({ id }) => id === participantId);
    const after = person && choosePair(person.journey, item, false);
    if (!after || after.value >= before.value) continue;
    const others = otherIncrease(candidate, baseline, participantId);
    if (others === null) {
      exceededLimit = true;
      continue;
    }

    const participants: RecommendedParticipant[] = candidate.participants.map((entry) => (
      entry.id === participantId ? { ...entry, roundTripSeconds: after.seconds } : entry
    ));
    options.push({
      kind: "choice",
      candidate: {
        ...candidate,
        participants,
        maxRoundTripSeconds: Math.max(...participants.map(({ roundTripSeconds }) => roundTripSeconds)),
        totalRoundTripSeconds: participants.reduce((total, entry) => total + entry.roundTripSeconds, 0),
      },
      participantId,
      preferred: after.routes,
      before: before.value,
      after: after.value,
      timeChangeSeconds: after.seconds - before.seconds,
      otherMaxIncreaseSeconds: others,
    });
  }

  return options.sort((a, b) => a.after - b.after
    || a.candidate.maxRoundTripSeconds - b.candidate.maxRoundTripSeconds
    || a.candidate.totalRoundTripSeconds - b.candidate.totalRoundTripSeconds
    || a.candidate.id.localeCompare(b.candidate.id))[0]
    ?? { kind: exceededLimit ? "over-limit" : "no-improvement" };
}
