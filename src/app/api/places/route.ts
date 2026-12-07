// POST /api/places: { query } → { places }. 검색어가 URL과 접근 로그에 남지 않도록 본문으로 받는다.
import { createPlacesHandler } from "@/server/journey-api";
import { searchKakaoPlaces } from "@/server/kakao";

export const POST = createPlacesHandler(searchKakaoPlaces);
