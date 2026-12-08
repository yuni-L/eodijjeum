import type { DirectParticipant } from "@/shared/meeting";

// 확정 장소는 카카오 장소 검색에서 확인한 이름과 좌표다.
export const exampleParticipants: readonly DirectParticipant[] = [
  {
    id: "example-jaeyeong",
    name: "재영",
    origin: {
      id: "21160528",
      name: "군포역 1호선",
      address: "경기 군포시 군포역1길 27",
      location: { lat: 37.35419227847359, lng: 126.948517502286 },
    },
    returnTo: null,
    travelMode: "driving",
  },
  {
    id: "example-hyeyun",
    name: "혜윤",
    origin: {
      id: "8538284",
      name: "잠실여자고등학교",
      address: "서울 송파구 송파대로38길 8",
      location: { lat: 37.5023018398613, lng: 127.11303426552 },
    },
    returnTo: null,
    travelMode: "transit",
  },
  {
    id: "example-dayeon",
    name: "다연",
    origin: {
      id: "21160626",
      name: "성수역 2호선",
      address: "서울 성동구 아차산로 100",
      location: { lat: 37.5445888153751, lng: 127.056066999327 },
    },
    returnTo: {
      id: "11171622",
      name: "이천터미널",
      address: "경기 이천시 이섭대천로 1200",
      location: { lat: 37.2774206181793, lng: 127.446935652405 },
    },
    travelMode: "transit",
  },
];
