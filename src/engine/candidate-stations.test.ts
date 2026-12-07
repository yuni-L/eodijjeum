import { describe, expect, it } from "vitest";
import { candidateStations } from "./candidate-stations";

// 수도권(서울·인천·경기 남부·북부)을 넉넉히 감싸는 범위.
const metroArea = { minLat: 37.1, maxLat: 37.8, minLng: 126.6, maxLng: 127.3 };

describe("candidateStations", () => {
  it("후보가 40곳 이상이고 id·이름·QID가 겹치지 않는다", () => {
    expect(candidateStations.length).toBeGreaterThanOrEqual(40);
    for (const key of ["id", "name", "wikidata"] as const) {
      expect(new Set(candidateStations.map((station) => station[key])).size).toBe(candidateStations.length);
    }
  });

  it("모든 좌표가 수도권 범위 안에 있다", () => {
    for (const station of candidateStations) {
      const { lat, lng } = station.location;
      expect(lat, station.name).toBeGreaterThan(metroArea.minLat);
      expect(lat, station.name).toBeLessThan(metroArea.maxLat);
      expect(lng, station.name).toBeGreaterThan(metroArea.minLng);
      expect(lng, station.name).toBeLessThan(metroArea.maxLng);
    }
  });

  it("이름은 역 이름이고 QID 형식이 맞다", () => {
    for (const station of candidateStations) {
      expect(station.name.endsWith("역"), station.name).toBe(true);
      expect(station.wikidata).toMatch(/^Q\d+$/);
      expect(station.id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("좌표가 같은 후보가 없다", () => {
    const coordinates = candidateStations.map((station) => `${station.location.lat},${station.location.lng}`);
    expect(new Set(coordinates).size).toBe(candidateStations.length);
  });
});
