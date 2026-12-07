import { describe, expect, it } from "vitest";
import type { KakaoPlace } from "./journey";
import {
  canAddParticipant,
  canSaveParticipant,
  hasEnoughParticipants,
  maxParticipants,
  participantToDraft,
  removeDirectParticipant,
  saveDirectParticipant,
  type DirectParticipant,
  type ParticipantDraft,
} from "./meeting";

// 합성 장소만 쓴다.
function place(id: string, lat = 37.4, lng = 127.1): KakaoPlace {
  return { id, name: `합성 ${id}`, address: `합성시 ${id}`, location: { lat, lng } };
}

const home = place("home");
const office = place("office", 37.5, 127.0);

function draft(overrides: Partial<ParticipantDraft> = {}): ParticipantDraft {
  return { name: "유니", origin: home, sameReturn: true, returnTo: null, ...overrides };
}

function person(id: string, name = `참여자 ${id}`): DirectParticipant {
  return { id, name, origin: place(`o-${id}`), returnTo: null };
}

const add = (id: string) => ({ kind: "add" as const, id });
const edit = (id: string) => ({ kind: "edit" as const, id });

describe("canSaveParticipant", () => {
  it("이름과 출발지가 있고 같은 곳으로 돌아가면 저장할 수 있다", () => {
    expect(canSaveParticipant(draft())).toBe(true);
  });

  it("다른 곳으로 돌아가면 귀가 장소가 있어야 한다", () => {
    expect(canSaveParticipant(draft({ sameReturn: false, returnTo: null }))).toBe(false);
    expect(canSaveParticipant(draft({ sameReturn: false, returnTo: office }))).toBe(true);
  });

  it.each([
    ["빈 이름", draft({ name: "" })],
    ["공백 이름", draft({ name: "   " })],
    ["출발지 없음", draft({ origin: null })],
    ["좌표가 잘못된 출발지", draft({ origin: place("bad", 95, 127) })],
    ["좌표가 잘못된 귀가 장소", draft({ sameReturn: false, returnTo: place("bad", 37, 200) })],
  ])("%s는 저장할 수 없다", (_label, value) => {
    expect(canSaveParticipant(value)).toBe(false);
  });
});

describe("saveDirectParticipant: 추가", () => {
  it("이름을 다듬고 같은 곳 귀가는 returnTo null로 저장한다", () => {
    const result = saveDirectParticipant([], draft({ name: "  유니 ", returnTo: office }), add("a"));
    expect(result).toEqual([{ id: "a", name: "유니", origin: home, returnTo: null }]);
  });

  it("다른 곳 귀가는 그 장소를 저장한다", () => {
    const [saved] = saveDirectParticipant([], draft({ sameReturn: false, returnTo: office }), add("a"));
    expect(saved.returnTo).toBe(office);
  });

  it("이름이 같아도 id가 다르면 따로 추가한다", () => {
    const once = saveDirectParticipant([], draft(), add("a"));
    const twice = saveDirectParticipant(once, draft(), add("b"));
    expect(twice.map((item) => [item.id, item.name])).toEqual([["a", "유니"], ["b", "유니"]]);
  });

  it("6명이 차면 추가하지 않고 같은 배열을 돌려준다", () => {
    const full = Array.from({ length: maxParticipants }, (_, index) => person(String(index)));
    expect(saveDirectParticipant(full, draft(), add("new"))).toBe(full);
  });

  it("이미 있는 id로 추가하면 바꾸지 않는다", () => {
    const list = [person("a", "원래 이름")];
    expect(saveDirectParticipant(list, draft({ name: "새 이름" }), add("a"))).toBe(list);
  });

  it("저장할 수 없는 입력이면 같은 배열을 돌려준다", () => {
    const list = [person("a")];
    expect(saveDirectParticipant(list, draft({ origin: null }), add("b"))).toBe(list);
    expect(saveDirectParticipant(list, draft({ sameReturn: false, returnTo: null }), add("b"))).toBe(list);
  });

  it("원래 배열을 바꾸지 않는다", () => {
    const list = [person("a")];
    const copy = [...list];
    saveDirectParticipant(list, draft(), add("b"));
    expect(list).toEqual(copy);
  });
});

describe("saveDirectParticipant: 수정", () => {
  it("같은 자리에서 내용만 바꾸고 다른 참여자는 그대로 둔다", () => {
    const list = [person("a"), person("b"), person("c")];
    const result = saveDirectParticipant(list, draft({ name: "바뀐 이름", sameReturn: false, returnTo: office }), edit("b"));
    expect(result.map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(result[1]).toEqual({ id: "b", name: "바뀐 이름", origin: home, returnTo: office });
    expect(result[0]).toBe(list[0]);
    expect(result[2]).toBe(list[2]);
  });

  it("다른 곳 귀가에서 같은 곳 귀가로 바꾸면 returnTo를 null로 만든다", () => {
    const list: DirectParticipant[] = [{ id: "a", name: "유니", origin: home, returnTo: office }];
    const [saved] = saveDirectParticipant(list, draft({ sameReturn: true, returnTo: office }), edit("a"));
    expect(saved.returnTo).toBeNull();
  });

  it("6명이 꽉 찬 상태에서도 수정은 된다", () => {
    const full = Array.from({ length: maxParticipants }, (_, index) => person(String(index)));
    const result = saveDirectParticipant(full, draft({ name: "수정" }), edit("3"));
    expect(result).not.toBe(full);
    expect(result[3].name).toBe("수정");
  });

  it("없는 id를 수정하면 같은 배열을 돌려준다", () => {
    const list = [person("a")];
    expect(saveDirectParticipant(list, draft(), edit("missing"))).toBe(list);
  });

  it("잘못된 입력으로 수정하면 기존 참여자를 지우거나 바꾸지 않는다", () => {
    const list = [person("a")];
    expect(saveDirectParticipant(list, draft({ name: "  " }), edit("a"))).toBe(list);
  });
});

describe("removeDirectParticipant", () => {
  it("해당 참여자만 빼고 순서를 유지한다", () => {
    const list = [person("a"), person("b"), person("c")];
    expect(removeDirectParticipant(list, "b").map((item) => item.id)).toEqual(["a", "c"]);
  });

  it("없는 id면 같은 배열을 돌려준다", () => {
    const list = [person("a")];
    expect(removeDirectParticipant(list, "missing")).toBe(list);
  });
});

describe("인원 규칙과 수정 입력", () => {
  it("6명 미만일 때만 추가할 수 있다", () => {
    expect(canAddParticipant(Array.from({ length: maxParticipants - 1 }, (_, i) => person(String(i))))).toBe(true);
    expect(canAddParticipant(Array.from({ length: maxParticipants }, (_, i) => person(String(i))))).toBe(false);
  });

  it("2~6명일 때만 추천 인원이 된다", () => {
    expect(hasEnoughParticipants([person("a")])).toBe(false);
    expect(hasEnoughParticipants([person("a"), person("b")])).toBe(true);
  });

  it("저장된 참여자를 수정 입력으로 되돌리면 귀가 방식이 유지된다", () => {
    expect(participantToDraft({ id: "a", name: "유니", origin: home, returnTo: null })).toEqual({
      name: "유니",
      origin: home,
      sameReturn: true,
      returnTo: null,
    });
    expect(participantToDraft({ id: "a", name: "유니", origin: home, returnTo: office }).sameReturn).toBe(false);
  });
});
