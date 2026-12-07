// 장소 검색과 경로 조회 API의 계약. 서버와 브라우저가 함께 쓴다.
// 이 파일은 다른 폴더를 import하지 않는다. 서버 어댑터의 결과는 서버 변환 함수에서 이 타입으로 옮긴다.

export type Coordinates = {
  lat: number;
  lng: number;
};

export type TravelMode = "transit" | "driving";

export function isTravelMode(value: unknown): value is TravelMode {
  return value === "transit" || value === "driving";
}

export function travelModeLabel(mode?: TravelMode): string {
  return mode === "driving" ? "자차" : "대중교통";
}

export type KakaoPlace = {
  id: string;
  name: string;
  address: string;
  location: Coordinates;
};

export type WalkingDistance =
  | { kind: "known"; meters: number }
  | { kind: "no-walking-steps" }
  | { kind: "missing" };

export type JourneyAlternative = {
  durationSeconds: number;
  transfers: number;
  walking: WalkingDistance;
  drivingDistanceMeters?: number;
};

// 경로의 구간. 응답에 없는 값은 null로 두고 0이나 빈 문자열로 채우지 않는다.
// boardAt·alightAt은 정류장 이름이다. 정류장이 하나만 오면 내린 곳을 추정하지 않고 alightAt을 null로 둔다.
// 정류장 이름과 guidance는 위치를 드러낼 수 있어, 본인 조회 응답에만 담는다.
export type JourneyStep =
  | {
      mode: "WALKING";
      durationSeconds: number | null;
      distanceMeters: number | null;
    }
  | {
      mode: "BUS" | "SUBWAY";
      durationSeconds: number | null;
      vehicleNames: string[];
      boardAt: string | null;
      alightAt: string | null;
      guidance: string | null;
    };

// stepsComplete: 응답의 구간이 하나 이상이고 모든 구간의 타입을 해석했을 때만 true다.
// 모르는 타입이 섞여 빠졌거나 구간 배열이 비었으면 false다. 개별 필드(시간·정류장 등)가 비어 있는 것과는 별개다.
export type JourneyRoute = JourneyAlternative & {
  steps: JourneyStep[];
  stepsComplete: boolean;
  mapSegments?: { mode: "BUS" | "SUBWAY" | "WALKING"; points: Coordinates[] }[];
};

export type JourneyLegFailureKind =
  | "same-point"
  | "no-route"
  | "quota"
  | "timeout"
  | "configuration"
  | "upstream-error";

export type JourneyLeg =
  | { kind: "ok"; alternatives: JourneyRoute[]; directionsUrl: string | null }
  | { kind: JourneyLegFailureKind };

export type PlaceSearchRequest = {
  query: string;
};

export type PlaceSearchData = {
  places: KakaoPlace[];
};

export type JourneyRequest = {
  origin: Coordinates;
  meeting: Coordinates;
  returnTo: Coordinates;
};

export type JourneyData = {
  outbound: JourneyLeg;
  returning: JourneyLeg;
};

export type ApiErrorCode =
  | "VALIDATION"
  | "QUOTA_EXCEEDED"
  | "UPSTREAM_TIMEOUT"
  | "UPSTREAM_ERROR"
  | "CONFIGURATION"
  | "NOT_FOUND"
  | "EXPIRED"
  | "FULL";

export type ApiErrorResponse = {
  error: {
    code: ApiErrorCode;
    message: string;
  };
};

// 장소 검색어 길이. 공백을 지운 뒤의 글자 수(UTF-16 단위, 입력칸 maxLength와 같은 기준)로 센다.
export const placeQueryMinLength = 1;
export const placeQueryMaxLength = 100;

// 위도·경도의 일반 범위. 서비스 지역 판단은 카카오 응답(no-route 등)에 맡긴다.
export function isValidCoordinates(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
