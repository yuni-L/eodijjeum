import { describe, expect, it } from "vitest";
import { candidateStations } from "./candidate-stations";
import { selectCandidateStations } from "./recommendation";

// 제주와 동해안까지 포함하는 대한민국 본토·제주의 범위.
const korea = { minLat: 33, maxLat: 39, minLng: 125, maxLng: 130 };

describe("candidateStations", () => {
  it("후보가 40곳 이상이고 id·이름·출처가 겹치지 않는다", () => {
    expect(candidateStations.length).toBeGreaterThanOrEqual(40);
    for (const key of ["id", "name"] as const) {
      expect(new Set(candidateStations.map((station) => station[key])).size).toBe(candidateStations.length);
    }
    const sources = candidateStations.map((station) => "wikidata" in station ? station.wikidata : station.openStreetMap);
    expect(new Set(sources).size).toBe(candidateStations.length);
  });

  it("모든 좌표가 대한민국 본토 또는 제주를 포함하는 범위에 있다", () => {
    for (const station of candidateStations) {
      const { lat, lng } = station.location;
      expect(lat, station.name).toBeGreaterThan(korea.minLat);
      expect(lat, station.name).toBeLessThan(korea.maxLat);
      expect(lng, station.name).toBeGreaterThan(korea.minLng);
      expect(lng, station.name).toBeLessThan(korea.maxLng);
    }
  });

  it("역·터미널 이름과 좌표 출처 형식이 맞다", () => {
    for (const station of candidateStations) {
      expect(station.name.endsWith(station.kind === "intercity-bus" ? "터미널" : "역"), station.name).toBe(true);
      if ("wikidata" in station) expect(station.wikidata).toMatch(/^Q\d+$/);
      else expect(station.openStreetMap).toMatch(/^(node|way)\/\d+$/);
      expect(station.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("좌표가 같은 후보가 없다", () => {
    const coordinates = candidateStations.map((station) => `${station.location.lat},${station.location.lng}`);
    expect(new Set(coordinates).size).toBe(candidateStations.length);
  });

  it("인천역과 수원역 사이의 서해선·수인분당선 환승 거점을 1차 조회에 포함한다", () => {
    const incheon = { lat: 37.476, lng: 126.616 };
    const suwon = { lat: 37.266, lng: 127 };
    const selected = selectCandidateStations([
      { id: "incheon", origin: incheon, returnTo: incheon },
      { id: "suwon", origin: suwon, returnTo: suwon },
    ], candidateStations, 4);
    expect(selected.some(({ id }) => id === "choji")).toBe(true);
  });

  it("서울역과 대전역 사이의 1차 조회에 고속철도역과 버스터미널을 함께 포함한다", () => {
    const seoul = { lat: 37.555, lng: 126.971 };
    const daejeon = { lat: 36.332, lng: 127.435 };
    const selected = selectCandidateStations([
      { id: "seoul", origin: seoul, returnTo: seoul },
      { id: "daejeon", origin: daejeon, returnTo: daejeon },
    ], candidateStations, 8).slice(0, 4);
    expect(selected).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "high-speed-rail" }),
      expect.objectContaining({ kind: "intercity-bus" }),
    ]));
  });
});
