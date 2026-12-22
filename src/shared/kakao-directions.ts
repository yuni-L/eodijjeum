import type { Coordinates } from "./journey";

export function kakaoDirectionsUrl(start: Coordinates, end: Coordinates, mode: "car" | "traffic") {
  const origin = `${encodeURIComponent("출발")},${start.lat},${start.lng}`;
  const destination = `${encodeURIComponent("도착")},${end.lat},${end.lng}`;
  return `https://map.kakao.com/link/by/${mode}/${origin}/${destination}`;
}
