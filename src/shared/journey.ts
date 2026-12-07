// 장소 검색과 경로 조회 API의 계약. 서버와 브라우저가 함께 쓴다.
// 이 파일은 다른 폴더를 import하지 않는다. 서버 어댑터의 결과는 서버 변환 함수에서 이 타입으로 옮긴다.

export type Coordinates = {
  lat: number;
  lng: number;
};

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
};

export type JourneyLegFailureKind =
  | "same-point"
  | "no-route"
  | "quota"
  | "timeout"
  | "configuration"
  | "upstream-error";

export type JourneyLeg =
  | { kind: "ok"; alternatives: JourneyAlternative[]; directionsUrl: string | null }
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
  | "CONFIGURATION";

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
