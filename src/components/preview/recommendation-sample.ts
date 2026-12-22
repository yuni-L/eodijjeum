// 승인 디자인 v31의 추천 결과 예시 수치. 실제 추천 결과가 아니다.
// 주최자 화면에 내려가는 모양을 따른다. 링크 제출자에게는 위치·정류장·길찾기 필드를 두지 않는다.

export type ParticipantSource = "direct" | "link";

export type HostJourney = {
  participantName: string;
  source: ParticipantSource;
  goMinutes: number;
  backMinutes: number;
  roundTripTransfers: number;
  roundTripWalkMeters: number;
};

export type RouteVariant = "base" | "care";

export type RouteSet = {
  candidateName: string;
  variant: RouteVariant;
  journeys: readonly HostJourney[];
};

export type CandidateSummary = {
  candidateName: string;
  label: string;
  maxRoundTripMinutes: number;
  totalRoundTripMinutes: number;
};

export const meetingName = "정류장";
export const meetingTimeLabel = "오후 2:00";
const meetingStartMinutes = 14 * 60;

export const comparedCandidateCount = 8;

export const careRequest = {
  participantName: "다연",
  itemLabel: "환승 적게",
} as const;

export const careParticipantOptions = ["다연", "재영", "유니"] as const;
export const careItemOptions = ["환승 적게", "이동 시간 짧게", "걷기 적게"] as const;

export const eulBaseRoutes: RouteSet = {
  candidateName: "을지로3가역",
  variant: "base",
  journeys: [
    { participantName: "유니", source: "direct", goMinutes: 32, backMinutes: 34, roundTripTransfers: 2, roundTripWalkMeters: 600 },
    { participantName: "재영", source: "direct", goMinutes: 48, backMinutes: 52, roundTripTransfers: 2, roundTripWalkMeters: 800 },
    { participantName: "다연", source: "link", goMinutes: 70, backMinutes: 76, roundTripTransfers: 4, roundTripWalkMeters: 900 },
  ],
};

export const eulCareRoutes: RouteSet = {
  candidateName: "을지로3가역",
  variant: "care",
  journeys: [
    { participantName: "유니", source: "direct", goMinutes: 32, backMinutes: 34, roundTripTransfers: 2, roundTripWalkMeters: 600 },
    { participantName: "재영", source: "direct", goMinutes: 48, backMinutes: 52, roundTripTransfers: 2, roundTripWalkMeters: 800 },
    { participantName: "다연", source: "link", goMinutes: 76, backMinutes: 80, roundTripTransfers: 2, roundTripWalkMeters: 1000 },
  ],
};

export const wangBaseRoutes: RouteSet = {
  candidateName: "왕십리역",
  variant: "base",
  journeys: [
    { participantName: "유니", source: "direct", goMinutes: 18, backMinutes: 20, roundTripTransfers: 0, roundTripWalkMeters: 400 },
    { participantName: "재영", source: "direct", goMinutes: 50, backMinutes: 54, roundTripTransfers: 2, roundTripWalkMeters: 700 },
    { participantName: "다연", source: "link", goMinutes: 74, backMinutes: 80, roundTripTransfers: 4, roundTripWalkMeters: 1000 },
  ],
};

// 후보 3곳 화면에만 쓰는 별도 예시 후보. 경로 상세가 없다.
export const chungmuroSummary: CandidateSummary = {
  candidateName: "충무로역",
  label: "배려를 반영한 곳",
  maxRoundTripMinutes: 150,
  totalRoundTripMinutes: 301,
};

export function roundTripMinutes(journey: HostJourney): number {
  return journey.goMinutes + journey.backMinutes;
}

export function summarize(routes: RouteSet, label: string): CandidateSummary {
  const roundTrips = routes.journeys.map(roundTripMinutes);
  return {
    candidateName: routes.candidateName,
    label,
    maxRoundTripMinutes: Math.max(...roundTrips),
    totalRoundTripMinutes: roundTrips.reduce((sum, minutes) => sum + minutes, 0),
  };
}

export function findJourney(routes: RouteSet, participantName: string): HostJourney {
  const journey = routes.journeys.find((item) => item.participantName === participantName);
  if (!journey) {
    throw new Error(`예시 데이터에 ${participantName}의 경로가 없다.`);
  }
  return journey;
}

// 약속 시각에서 가는 편 예상 시간을 뺀 참고용 출발 시각.
export function departureLabel(goMinutes: number): string {
  const total = (((meetingStartMinutes - goMinutes) % 1440) + 1440) % 1440;
  const hours = String(Math.floor(total / 60)).padStart(2, "0");
  const minutes = String(total % 60).padStart(2, "0");
  return `${hours}:${minutes}`;
}
