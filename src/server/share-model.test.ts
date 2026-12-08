import { describe, expect, it } from "vitest";
import type { JourneyLeg } from "@/shared/journey";
import type { DirectParticipant, MeetingInfo } from "@/shared/meeting";
import type { RecommendationResult } from "@/shared/recommendation";
import {
  createMeeting,
  emptyShareState,
  findMeeting,
  linkExpiry,
  maxActiveMeetings,
  pruneExpired,
  redactLinkedJourneys,
  removeParticipant,
  replaceDirect,
  submitParticipant,
  tombstoneRetentionMs,
  toRoster,
  type ShareState,
} from "./share-model";

// 합성 장소·이름만 쓴다.
const hour = 3_600_000;
const place = (id: string, lat = 37.5, lng = 127) => ({ id, name: `${id} 장소`, address: `${id} 주소`, location: { lat, lng } });
const direct = (id: string): DirectParticipant => ({ id, name: `직접${id}`, origin: place(`o-${id}`), returnTo: null });
const meeting = (date = ""): MeetingInfo => ({ name: "합성 모임", date, time: "19:00" });
// 2026-12-07 12:00 KST
const now = new Date("2026-12-07T03:00:00Z");

function stateWith(participants: DirectParticipant[] = [], date = ""): ShareState {
  const created = createMeeting(emptyShareState(), { hostHash: "h1", inviteHash: "i1", meeting: meeting(date), participants }, now);
  if (!created.ok) throw new Error(created.code);
  return created.value.state;
}

function submit(state: ShareState, submissionId: string, linkId = `link-${submissionId}`) {
  return submitParticipant(state, 0, {
    submissionId,
    linkId,
    participant: { name: `손님${submissionId}`, origin: place(`g-${submissionId}`), returnTo: place(`r-${submissionId}`) },
  });
}

describe("linkExpiry", () => {
  it.each([
    ["날짜 없음", "", "2026-12-10T03:00:00.000Z"],
    ["지난 날짜", "2026-12-06", "2026-12-10T03:00:00.000Z"],
    ["없는 날짜", "2026-02-30", "2026-12-10T03:00:00.000Z"],
    ["오늘 약속 → 내일이 끝나는 KST 자정", "2026-12-07", "2026-12-08T15:00:00.000Z"],
    ["사흘 뒤 약속 → 그다음 날이 끝날 때", "2026-12-10", "2026-12-11T15:00:00.000Z"],
    ["먼 약속 → 최대 7일", "2027-01-30", "2026-12-14T03:00:00.000Z"],
  ])("%s", (_label, date, expected) => {
    expect(linkExpiry(meeting(date), now).toISOString()).toBe(expected);
  });

  it("KST 날짜 경계: UTC로는 같은 날이어도 KST로 지난 날이면 72시간", () => {
    const lateUtc = new Date("2026-12-07T15:30:00Z"); // 12-08 00:30 KST
    expect(linkExpiry(meeting("2026-12-07"), lateUtc).getTime()).toBe(lateUtc.getTime() + 72 * hour);
  });
});

describe("모임 만들기와 찾기", () => {
  it("만료 시각은 만든 때 정하고, 토큰 해시로 찾는다", () => {
    const state = stateWith([direct("a")]);
    expect(state.meetings[0].expiresAt).toBe("2026-12-10T03:00:00.000Z");
    expect(findMeeting(state, "hostHash", "h1", now)).toEqual({ ok: true, value: 0 });
    expect(findMeeting(state, "inviteHash", "i1", now)).toEqual({ ok: true, value: 0 });
    expect(findMeeting(state, "hostHash", "i1", now)).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("7명 이상이나 중복 id는 거절", () => {
    const base = emptyShareState();
    const input = (participants: DirectParticipant[]) => ({ hostHash: "h", inviteHash: "i", meeting: meeting(), participants });
    expect(createMeeting(base, input(["1", "2", "3", "4", "5", "6", "7"].map(direct)), now)).toEqual({ ok: false, code: "VALIDATION" });
    expect(createMeeting(base, input([direct("a"), direct("a")]), now)).toEqual({ ok: false, code: "VALIDATION" });
  });

  it("보관 중인 모임이 상한이면 QUOTA_EXCEEDED", () => {
    const full: ShareState = { ...emptyShareState(), meetings: Array.from({ length: maxActiveMeetings }, () => stateWith().meetings[0]) };
    expect(createMeeting(full, { hostHash: "x", inviteHash: "y", meeting: meeting(), participants: [] }, now)).toEqual({
      ok: false,
      code: "QUOTA_EXCEEDED",
    });
  });
});

describe("만료 정리", () => {
  it("만료되면 데이터를 지우고 토큰 해시만 남겨 410, 보관 기간이 지나면 흔적도 지워 404", () => {
    const state = stateWith([direct("a")]);
    expect(pruneExpired(state, now)).toBe(state);
    const after = new Date(Date.parse(state.meetings[0].expiresAt));
    const pruned = pruneExpired(state, after);
    expect(pruned.meetings).toEqual([]);
    expect(pruned.tombstones).toEqual([{ hostHash: "h1", inviteHash: "i1", expiresAt: state.meetings[0].expiresAt }]);
    expect(JSON.stringify(pruned)).not.toContain("직접a");
    expect(findMeeting(pruned, "inviteHash", "i1", after)).toEqual({ ok: false, code: "EXPIRED" });
    const later = new Date(after.getTime() + tombstoneRetentionMs);
    expect(pruneExpired(pruned, later).tombstones).toEqual([]);
  });

  it("정리 전이라도 만료 시각이 지났으면 EXPIRED", () => {
    const state = stateWith();
    expect(findMeeting(state, "hostHash", "h1", new Date(Date.parse(state.meetings[0].expiresAt)))).toEqual({ ok: false, code: "EXPIRED" });
  });
});

describe("참여자 목록", () => {
  it("링크 제출은 6명까지, 같은 submissionId 재시도는 한 번만 반영", () => {
    let state = stateWith(["1", "2", "3", "4"].map(direct));
    for (const id of ["s5-abcdefg", "s6-abcdefg"]) {
      const next = submit(state, id);
      if (!next.ok) throw new Error(next.code);
      state = next.value;
    }
    expect(state.meetings[0].participants).toHaveLength(6);
    const retry = submit(state, "s6-abcdefg", "link-other");
    expect(retry).toEqual({ ok: true, value: state });
    expect(submit(state, "s7-abcdefg")).toEqual({ ok: false, code: "FULL" });
  });

  it("주최자가 지운 제출의 재시도는 다시 넣지 않는다", () => {
    const submitted = submit(stateWith(), "s1-abcdefg");
    if (!submitted.ok) throw new Error();
    const removed = removeParticipant(submitted.value, 0, "link-s1-abcdefg").state;
    expect(removed.meetings[0].participants).toEqual([]);
    expect(submit(removed, "s1-abcdefg")).toEqual({ ok: true, value: removed });
  });

  it("직접 입력 교체는 링크 제출자를 뒤에 유지하고, 합쳐 6명을 넘으면 FULL, id가 겹치면 VALIDATION", () => {
    const submitted = submit(stateWith([direct("a")]), "s1-abcdefg");
    if (!submitted.ok) throw new Error();
    const replaced = replaceDirect(submitted.value, 0, [direct("b"), direct("c")]);
    if (!replaced.ok) throw new Error();
    expect(toRoster(replaced.value.record).participants.map((p) => [p.kind, p.id])).toEqual([
      ["direct", "b"],
      ["direct", "c"],
      ["link", "link-s1-abcdefg"],
    ]);
    expect(replaceDirect(submitted.value, 0, ["1", "2", "3", "4", "5", "6"].map(direct))).toEqual({ ok: false, code: "FULL" });
    expect(replaceDirect(submitted.value, 0, [direct("link-s1-abcdefg")])).toEqual({ ok: false, code: "VALIDATION" });
  });

  it("없는 id 삭제는 그대로", () => {
    const state = stateWith([direct("a")]);
    expect(removeParticipant(state, 0, "zzz").state).toBe(state);
  });

  it("주최자 목록에서 링크 제출자는 id와 이름만", () => {
    const submitted = submit(stateWith([direct("a")]), "s1-abcdefg");
    if (!submitted.ok) throw new Error();
    const roster = toRoster(submitted.value.meetings[0]);
    expect(roster.participants[1]).toEqual({ kind: "link", id: "link-s1-abcdefg", name: "손님s1-abcdefg" });
    expect(JSON.stringify(roster)).not.toMatch(/g-s1|r-s1|submissionId/);
    expect(roster.participants[0]).toMatchObject({ kind: "direct", id: "a", origin: place("o-a") });
  });
});

describe("redactLinkedJourneys", () => {
  const detailed: JourneyLeg = {
    kind: "ok",
    directionsUrl: "https://map.kakao.com/secret",
    alternatives: [
      {
        durationSeconds: 1200,
        transfers: 1,
        walking: { kind: "known", meters: 300 },
        steps: [{ mode: "BUS", durationSeconds: 600, vehicleNames: ["합성버스"], boardAt: "비밀정류장", alightAt: "내린곳", guidance: "안내" }],
        stepsComplete: true,
        // 나중에 생길 지도 좌표 같은 필드도 빠져야 한다.
        ...({ mapSegments: [{ mode: "BUS", points: [{ lat: 37.111, lng: 127.222 }] }] } as object),
      },
    ],
  };
  const result = {
    candidates: [
      {
        id: "s1",
        name: "합성역",
        location: { lat: 37.5, lng: 127 },
        maxRoundTripSeconds: 2400,
        totalRoundTripSeconds: 4800,
        participants: [
          { id: "a", roundTripSeconds: 2400, journey: { outbound: detailed, returning: { kind: "same-point" } } },
          { id: "link-x", roundTripSeconds: 2400, journey: { outbound: detailed, returning: detailed } },
        ],
        extra: "후보에 생길 새 필드",
      },
    ],
    estimatedCandidates: 4,
    comparedCandidates: 1,
    unavailableCandidates: 0,
    quotaReached: false,
    fairId: "s1",
    fastestId: "s1",
    unknownTopLevel: "결과에 생길 새 필드",
  } as unknown as RecommendationResult;
  const withEligible = {
    ...result,
    eligibleCandidates: [
      {
        id: "s2",
        name: "합성2역",
        location: { lat: 37.51, lng: 127.01 },
        maxRoundTripSeconds: 3000,
        totalRoundTripSeconds: 5000,
        participants: [
          { id: "a", roundTripSeconds: 2000, journey: { outbound: detailed, returning: detailed } },
          { id: "link-x", roundTripSeconds: 3000, journey: { outbound: detailed, returning: detailed }, extra: "참여자 새 필드" },
        ],
      },
    ],
  } as unknown as RecommendationResult;

  it("링크 제출자는 시간·환승·도보만 남기고, 모든 단계에서 허용하지 않은 필드는 빠진다", () => {
    const redacted = redactLinkedJourneys(result, new Set(["link-x"]));
    expect(redacted.candidates[0].location).toEqual({ lat: 37.5, lng: 127 });
    const link = redacted.candidates[0].participants[1];
    expect(link.journey.outbound).toEqual({
      kind: "ok",
      directionsUrl: null,
      alternatives: [{ durationSeconds: 1200, transfers: 1, walking: { kind: "known", meters: 300 }, steps: [], stepsComplete: false }],
    });
    // eligibleCandidates가 없으면 키도 만들지 않는다.
    expect(Object.keys(redacted).sort()).toEqual(
      ["candidates", "comparedCandidates", "estimatedCandidates", "fairId", "fastestId", "quotaReached", "unavailableCandidates"].sort(),
    );
    expect(Object.keys(redacted.candidates[0])).not.toContain("extra");
    const linkJson = JSON.stringify({ ...redacted, candidates: [{ participants: [link] }] });
    expect(linkJson).not.toMatch(/비밀정류장|secret|37\.111|mapSegments|합성버스/);
  });

  it("eligibleCandidates도 같은 허용 목록으로 줄인다", () => {
    const redacted = redactLinkedJourneys(withEligible, new Set(["link-x"]));
    expect(redacted.eligibleCandidates?.[0].location).toEqual({ lat: 37.51, lng: 127.01 });
    expect(Object.keys(redacted).sort()).toEqual(
      [
        "candidates",
        "comparedCandidates",
        "eligibleCandidates",
        "estimatedCandidates",
        "fairId",
        "fastestId",
        "quotaReached",
        "unavailableCandidates",
      ].sort(),
    );
    const [self, linked] = redacted.eligibleCandidates![0].participants;
    expect(Object.keys(linked).sort()).toEqual(["id", "journey", "roundTripSeconds"]);
    expect(linked.journey.returning).toEqual({
      kind: "ok",
      directionsUrl: null,
      alternatives: [{ durationSeconds: 1200, transfers: 1, walking: { kind: "known", meters: 300 }, steps: [], stepsComplete: false }],
    });
    expect(JSON.stringify(linked)).not.toMatch(/비밀정류장|secret|37\.111|mapSegments|합성버스|참여자 새 필드/);
    expect(self.journey.outbound).toBe(detailed);
  });

  it("직접 입력 참여자의 경로는 그대로 둔다", () => {
    const redacted = redactLinkedJourneys(result, new Set(["link-x"]));
    expect(redacted.candidates[0].participants[0].journey.outbound).toBe(detailed);
  });

  it("추천이 비어 참고 거점을 보내도 링크 참여자의 좌표·단계·지도 URL은 숨긴다", () => {
    const redacted = redactLinkedJourneys({
      ...result,
      candidates: [],
      routeCheck: {
        id: "s1", name: "가상역", location: { lat: 37.5, lng: 127 },
        participants: [{ id: "link-x", journey: { outbound: detailed, returning: { kind: "no-route" } } }],
      },
    }, new Set(["link-x"]));
    expect(redacted.routeCheck).toMatchObject({ participants: [{ id: "link-x", journey: {
      outbound: { kind: "ok", directionsUrl: null, alternatives: [{ steps: [] }] },
      returning: { kind: "no-route" },
    } }] });
    expect(JSON.stringify(redacted.routeCheck)).not.toMatch(/비밀정류장|secret|37\.111|mapSegments/);
  });
});
