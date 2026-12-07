import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMeeting, submitParticipant } from "./share-model";
import { createFileShareStore, createMemoryShareStore, defaultShareDataDir, shareFileName, type ShareStore } from "./share-store";

const dirs: string[] = [];
const stores: ShareStore[] = [];
afterEach(async () => {
  stores.splice(0).forEach((store) => store.close());
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  vi.useRealTimers();
});

async function tempDir() {
  const dir = await mkdtemp(join(tmpdir(), "eodijjeum-share-"));
  dirs.push(dir);
  return join(dir, "data");
}

const newMeeting = { hostHash: "h", inviteHash: "i", meeting: { name: "합성", date: "", time: "" }, participants: [] };

function addMeeting(store: ShareStore) {
  return store.transact((state, now) => {
    const created = createMeeting(state, newMeeting, now);
    if (!created.ok) throw new Error(created.code);
    return { state: created.value.state, value: undefined };
  });
}

describe("파일 저장소", () => {
  it("다시 열어도 남아 있고, 폴더 0700·파일 0600이며 임시 파일을 남기지 않는다", async () => {
    const dir = await tempDir();
    const first = createFileShareStore(dir);
    stores.push(first);
    await addMeeting(first);
    const second = createFileShareStore(dir);
    stores.push(second);
    expect(await second.transact((state) => ({ value: state.meetings.length }))).toBe(1);
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, shareFileName))).mode & 0o777).toBe(0o600);
    const { readdir } = await import("node:fs/promises");
    expect(await readdir(dir)).toEqual([shareFileName]);
  });

  it("읽을 수 없는 파일은 덮어쓰지 않고 오류로 멈춘다", async () => {
    const dir = await tempDir();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, shareFileName), "{not json");
    const store = createFileShareStore(dir);
    stores.push(store);
    await expect(addMeeting(store)).rejects.toThrow();
    expect(await readFile(join(dir, shareFileName), "utf8")).toBe("{not json");
  });

  it("동시에 들어온 제출을 차례로 처리해 6명을 넘지 않는다", async () => {
    const dir = await tempDir();
    const store = createFileShareStore(dir);
    stores.push(store);
    await addMeeting(store);
    const results = await Promise.allSettled(
      Array.from({ length: 9 }, (_, n) =>
        store.transact((state) => {
          const next = submitParticipant(state, 0, {
            submissionId: `sub-${n}-abcdef`,
            linkId: `link-${n}`,
            participant: { name: `손님${n}`, origin: { id: "p", name: "p", address: "", location: { lat: 37.5, lng: 127 } }, returnTo: null },
          });
          if (!next.ok) throw new Error(next.code);
          return { state: next.value, value: n };
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(6);
    expect(results.filter((r) => r.status === "rejected").map((r) => (r as PromiseRejectedResult).reason.message)).toEqual(["FULL", "FULL", "FULL"]);
    const reopened = createFileShareStore(dir);
    stores.push(reopened);
    expect(await reopened.transact((state) => ({ value: state.meetings[0].participants.length }))).toBe(6);
  });

  it("상대 경로는 거절", () => {
    expect(() => createFileShareStore("relative/dir")).toThrow();
  });
});

describe("만료 타이머", () => {
  it("다음 만료 시각에 맞춰 스스로 정리한다", async () => {
    vi.useFakeTimers();
    let clock = new Date("2026-12-07T03:00:00Z");
    const store = createMemoryShareStore({ now: () => clock, maxTimerMs: 60_000 });
    stores.push(store);
    await addMeeting(store);
    expect(store.snapshot().meetings).toHaveLength(1);
    clock = new Date(clock.getTime() + 73 * 3_600_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.snapshot().meetings).toHaveLength(0);
    expect(store.snapshot().tombstones).toHaveLength(1);
  });
});

describe("defaultShareDataDir", () => {
  it("설정값(절대 경로)을 먼저 쓰고, 없으면 OS별 사용자 폴더", () => {
    expect(defaultShareDataDir({ EODIJJEUM_DATA_DIR: "/srv/eodi" }, "darwin", "/Users/x")).toBe("/srv/eodi");
    expect(defaultShareDataDir({}, "darwin", "/Users/x")).toBe("/Users/x/Library/Application Support/eodijjeum");
    expect(defaultShareDataDir({}, "linux", "/home/x")).toBe("/home/x/.local/state/eodijjeum");
    expect(defaultShareDataDir({ XDG_STATE_HOME: "/state" }, "linux", "/home/x")).toBe("/state/eodijjeum");
    expect(() => defaultShareDataDir({ EODIJJEUM_DATA_DIR: "data" }, "darwin", "/Users/x")).toThrow();
  });
});

describe("공유 인스턴스와 임시 파일", () => {
  it("getShareStore는 모듈을 다시 불러와도 같은 인스턴스(globalThis)", async () => {
    const dir = await tempDir();
    const previous = process.env.EODIJJEUM_DATA_DIR;
    process.env.EODIJJEUM_DATA_DIR = dir;
    const first = (await import("./share-store")).getShareStore();
    vi.resetModules();
    const second = (await import("./share-store")).getShareStore();
    expect(second).toBe(first);
    first.close();
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("eodijjeum.shareStore")];
    if (previous === undefined) delete process.env.EODIJJEUM_DATA_DIR;
    else process.env.EODIJJEUM_DATA_DIR = previous;
  });
});
