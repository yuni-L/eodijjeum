// 약속 장소 후보 풀: 수도권 환승역과 전국 주요 철도역·버스터미널.
//
// 좌표 출처: Wikidata 좌표(P625) 또는 OpenStreetMap의 터미널 대표 지점. 2026-12-07 확인.
// 같은 이름의 역이 다른 도시에도 있으면(교대·삼성·시청·용산·서울·노량진·신촌) 노선과 좌표로 수도권 항목을 골랐다.
// 좌표는 역의 대표 지점이다. 출구나 정확한 승강장 위치가 아니므로 경로 시간에는 몇 분의 오차가 생길 수 있다.
// 후보를 바꾸면 이 목록과 QID를 함께 고치고, candidate-stations 테스트로 범위와 중복을 확인한다.

import type { Coordinates } from "@/shared/journey";

export type CandidateStation = {
  id: string;
  name: string;
  location: Coordinates;
  kind?: "high-speed-rail" | "intercity-bus";
} & ({ wikidata: string } | { openStreetMap: string });

function station(id: string, name: string, lat: number, lng: number, wikidata: string, kind?: CandidateStation["kind"]): CandidateStation {
  return { id, name, location: { lat, lng }, wikidata, kind };
}

function terminal(id: string, name: string, lat: number, lng: number, source: string): CandidateStation {
  const reference = source.startsWith("Q") ? { wikidata: source } : { openStreetMap: source };
  return { id, name, location: { lat, lng }, kind: "intercity-bus", ...reference };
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
  // 경기 남부
  station("pangyo", "판교역", 37.394762, 127.111137, "Q486846"),
  station("migeum", "미금역", 37.35, 127.108888889, "Q46193"),
  station("giheung", "기흥역", 37.275297222, 127.115966667, "Q16273"),
  station("suwon", "수원역", 37.266111111, 126.999722222, "Q54306"),
  station("geumjeong", "금정역", 37.3725, 126.94333333, "Q54303"),
  station("indeogwon", "인덕원역", 37.402, 126.976694444, "Q497978"),
  // 인천과 경기 서부를 잇는 서해선·수인분당선 환승축
  station("choji", "초지역", 37.320583333, 126.806194444, "Q490597"),
  station("siheung-city-hall", "시흥시청역", 37.3805, 126.8065, "Q51275459"),
  station("sosa", "소사역", 37.482777778, 126.795555556, "Q490350"),
  station("bupyeong", "부평역", 37.489552777, 126.724072222, "Q490474"),
  // 경기 북부와 동부의 환승 거점
  station("daegok", "대곡역", 37.630833333, 126.810555556, "Q59856"),
  station("hoeryong", "회룡역", 37.724111111, 127.047319444, "Q490254"),
  station("guri", "구리역", 37.60326, 127.143373056, "Q58948"),

  // 경기 남부와 충청권
  station("pyeongtaek", "평택역", 36.99108333, 127.085, "Q137313"),
  station("pyeongtaek-jije", "평택지제역", 37.01888889, 127.07027778, "Q167502", "high-speed-rail"),
  station("cheonan", "천안역", 36.80916667, 127.14444444, "Q54298"),
  station("cheonan-asan", "천안아산역", 36.79438333, 127.10452222, "Q54282", "high-speed-rail"),
  station("osong", "오송역", 36.62079167, 127.3278, "Q54285", "high-speed-rail"),
  station("daejeon", "대전역", 36.33189444, 127.43452222, "Q20919", "high-speed-rail"),
  station("seodaejeon", "서대전역", 36.322475, 127.40329444, "Q54293", "high-speed-rail"),
  station("gongju", "공주역", 36.3324526, 127.0968529, "Q1586754", "high-speed-rail"),
  station("chungju", "충주역", 36.976072, 127.9087839, "Q50014", "high-speed-rail"),
  station("jecheon", "제천역", 37.128045, 128.2053, "Q620025", "high-speed-rail"),
  terminal("cheonan-terminal", "천안고속버스터미널", 36.8192, 127.15441, "way/174920754"),
  terminal("cheongju-terminal", "청주고속버스터미널", 36.62693, 127.43049, "node/8971446898"),
  terminal("daejeon-terminal", "대전복합터미널", 36.350326, 127.436749, "Q12591766"),
  terminal("seosan-terminal", "서산시외버스터미널", 36.781844, 126.458545, "Q12600971"),

  // 강원권
  station("chuncheon", "춘천역", 37.88479722, 127.71690833, "Q49948"),
  station("wonju", "원주역", 37.31611111, 127.92166667, "Q545473", "high-speed-rail"),
  station("manjong", "만종역", 37.35636389, 127.89639722, "Q545459", "high-speed-rail"),
  station("jinbu", "진부역", 37.6425, 128.57472222, "Q31179712", "high-speed-rail"),
  station("gangneung", "강릉역", 37.76376111, 128.89908611, "Q983377", "high-speed-rail"),
  terminal("chuncheon-terminal", "춘천시외버스터미널", 37.86315, 127.71848, "way/478205376"),
  terminal("wonju-terminal", "원주종합버스터미널", 37.34464, 127.93078, "node/4108732591"),
  terminal("gangneung-terminal", "강릉시외버스터미널", 37.75462, 128.87867, "node/368736247"),

  // 호남권
  station("iksan", "익산역", 35.94163611, 126.94579722, "Q100882", "high-speed-rail"),
  station("jeonju", "전주역", 35.8498, 127.1618, "Q624605", "high-speed-rail"),
  station("jeongeup", "정읍역", 35.57558889, 126.84253889, "Q625983", "high-speed-rail"),
  station("gwangju-songjeong", "광주송정역", 35.13784444, 126.79023333, "Q624500", "high-speed-rail"),
  station("naju", "나주역", 35.01426, 126.716994, "Q983289", "high-speed-rail"),
  station("mokpo", "목포역", 34.79198056, 126.38730833, "Q69113", "high-speed-rail"),
  station("suncheon", "순천역", 34.94636944, 127.50220556, "Q624385", "high-speed-rail"),
  station("yeosu-expo", "여수엑스포역", 34.7531, 127.749, "Q1162912", "high-speed-rail"),
  terminal("jeonju-terminal", "전주고속버스터미널", 35.83444444, 127.12916667, "Q12615299"),
  terminal("gwangju-terminal", "광주종합버스터미널", 35.16034, 126.87976, "way/1248979717"),

  // 영남권
  station("gimcheon-gumi", "김천구미역", 36.1131, 128.18, "Q59949", "high-speed-rail"),
  station("gumi", "구미역", 36.12876944, 128.32962222, "Q341196"),
  station("daegu", "대구역", 35.87593056, 128.59605278, "Q54291"),
  station("dongdaegu", "동대구역", 35.87972222, 128.62921667, "Q54288", "high-speed-rail"),
  station("pohang", "포항역", 36.0713782, 129.3422673, "Q624288", "high-speed-rail"),
  station("gyeongju", "경주역", 35.79833333, 129.13888889, "Q54294", "high-speed-rail"),
  station("ulsan", "울산역", 35.55188889, 129.13836944, "Q54295", "high-speed-rail"),
  station("miryang", "밀양역", 35.47531111, 128.7702, "Q477090", "high-speed-rail"),
  station("changwon-jungang", "창원중앙역", 35.2422677, 128.7018634, "Q1332386", "high-speed-rail"),
  station("jinju", "진주역", 35.15, 128.11805556, "Q389035", "high-speed-rail"),
  station("gupo", "구포역", 35.20461111, 128.99655833, "Q477507", "high-speed-rail"),
  station("busan", "부산역", 35.1152, 129.04137, "Q53118", "high-speed-rail"),
  terminal("gyeongju-terminal", "경주시외버스터미널", 35.83978, 129.20245, "node/904944628"),
  terminal("busan-terminal", "부산종합버스터미널", 35.28474, 129.09546, "node/1430562320"),

  // 제주도 안에서 버스로 오갈 수 있는 거점
  terminal("jeju-terminal", "제주시외버스터미널", 33.49976, 126.51485, "way/246689253"),
  terminal("seogwipo-terminal", "서귀포시외버스터미널", 33.24898, 126.50817, "way/373863708"),
];
