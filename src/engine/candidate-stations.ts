// 약속 장소 후보 풀: 수도권에서 여러 노선이 만나거나 모임 장소로 자주 쓰이는 철도역.
//
// 좌표 출처: Wikidata 좌표(P625). 2026-12-07에 항목별 QID로 조회했다.
// 같은 이름의 역이 다른 도시에도 있으면(교대·삼성·시청·용산·서울·노량진·신촌) 노선과 좌표로 수도권 항목을 골랐다.
// 좌표는 역의 대표 지점이다. 출구나 정확한 승강장 위치가 아니므로 경로 시간에는 몇 분의 오차가 생길 수 있다.
// 후보를 바꾸면 이 목록과 QID를 함께 고치고, candidate-stations 테스트로 범위와 중복을 확인한다.

import type { Coordinates } from "@/shared/journey";

export type CandidateStation = {
  id: string;
  name: string;
  location: Coordinates;
  wikidata: string;
};

function station(id: string, name: string, lat: number, lng: number, wikidata: string): CandidateStation {
  return { id, name, location: { lat, lng }, wikidata };
}

export const candidateStations: readonly CandidateStation[] = [
  // 도심
  station("seoul", "서울역", 37.554722222, 126.970833333, "Q20415"),
  station("city-hall", "시청역", 37.564722222, 126.976944444, "Q246660"),
  station("gwanghwamun", "광화문역", 37.571583333, 126.976583333, "Q498108"),
  station("jongno-3ga", "종로3가역", 37.57, 126.991666666, "Q79977"),
  station("euljiro-1ga", "을지로입구역", 37.566111111, 126.9825, "Q487872"),
  station("euljiro-3ga", "을지로3가역", 37.566294444, 126.992780555, "Q79981"),
  station("chungmuro", "충무로역", 37.561305555, 126.9945, "Q100804"),
  station("ddp", "동대문역사문화공원역", 37.565, 127.007777777, "Q129579"),
  station("dongdaemun", "동대문역", 37.570555555, 127.008333333, "Q490545"),
  station("hyehwa", "혜화역", 37.582280555, 127.001869444, "Q497926"),
  station("yongsan", "용산역", 37.53, 126.964722222, "Q20416"),
  station("gongdeok", "공덕역", 37.543055555, 126.951111111, "Q54272"),
  // 동북
  station("wangsimni", "왕십리역", 37.56131, 127.038632, "Q17184"),
  station("cheongnyangni", "청량리역", 37.58059, 127.04823, "Q20417"),
  station("hoegi", "회기역", 37.589166666, 127.057222222, "Q58951"),
  station("miasageori", "미아사거리역", 37.613211111, 127.029988888, "Q490455"),
  station("sangbong", "상봉역", 37.595569444, 127.085761111, "Q49995"),
  station("changdong", "창동역", 37.6525, 127.046944444, "Q490519"),
  station("nowon", "노원역", 37.656369444, 127.06345, "Q68681"),
  station("seongsu", "성수역", 37.544444444, 127.056111111, "Q488271"),
  // Wikidata 한국어 라벨은 "건국대역"이다. 역 안내에 쓰이는 이름을 표시한다.
  station("konkuk-univ", "건대입구역", 37.54, 127.069722222, "Q68859"),
  station("gangbyeon", "강변역", 37.535, 127.094722222, "Q488101"),
  // 동남
  station("jamsil", "잠실역", 37.513333333, 127.100277777, "Q75330"),
  station("cheonho", "천호역", 37.538516666, 127.123766666, "Q49094"),
  station("samseong", "삼성역", 37.508872, 127.063186, "Q488348"),
  station("seolleung", "선릉역", 37.50445, 127.048986111, "Q20204"),
  station("gangnam", "강남역", 37.497927777, 127.027583333, "Q17469"),
  station("gyodae", "교대역", 37.493611111, 127.013611111, "Q49099"),
  station("express-bus-terminal", "고속터미널역", 37.505938888, 127.004469444, "Q20941"),
  station("yangjae", "양재역", 37.484444444, 127.033888888, "Q100852"),
  station("suseo", "수서역", 37.486944444, 127.101944444, "Q46157"),
  station("sadang", "사당역", 37.4765, 126.981611111, "Q49098"),
  // 서남
  station("noryangjin", "노량진역", 37.514269, 126.941979, "Q60001"),
  station("yeouido", "여의도역", 37.521666666, 126.924166666, "Q498126"),
  station("yeongdeungpo", "영등포역", 37.515555555, 126.907777777, "Q43311"),
  station("sindorim", "신도림역", 37.509166666, 126.891111111, "Q43298"),
  station("daerim", "대림역", 37.493333333, 126.895, "Q69008"),
  station("guro-digital", "구로디지털단지역", 37.485277777, 126.901388888, "Q488236"),
  station("gasan-digital", "가산디지털단지역", 37.481666666, 126.8825, "Q54328"),
  // 서북
  station("hapjeong", "합정역", 37.549166666, 126.913611111, "Q498168"),
  station("hongik-univ", "홍대입구역", 37.556666666, 126.923611111, "Q54267"),
  station("sinchon", "신촌역", 37.555277777, 126.936944444, "Q495627"),
  station("dmc", "디지털미디어시티역", 37.576538888, 126.901319444, "Q54265"),
  station("yeonsinnae", "연신내역", 37.618819444, 126.921330555, "Q79956"),
  station("gimpo-airport", "김포공항역", 37.5625, 126.800833333, "Q54263"),
  // 경기·인천
  station("pangyo", "판교역", 37.394762, 127.111137, "Q486846"),
  station("suwon", "수원역", 37.266111111, 126.999722222, "Q54306"),
  station("geumjeong", "금정역", 37.3725, 126.94333333, "Q54303"),
  station("indeogwon", "인덕원역", 37.402, 126.976694444, "Q497978"),
  station("bupyeong", "부평역", 37.489552777, 126.724072222, "Q490474"),
];
