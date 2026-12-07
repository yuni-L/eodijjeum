// 참여 링크 모임의 저장소. 상태 전체를 읽고 바꾸는 transact 하나만 계약으로 둔다.
//
// 파일 저장소는 개인 맥의 단일 프로세스를 기준으로 한다.
// - 위치: EODIJJEUM_DATA_DIR(절대 경로) 또는 OS의 사용자 전용 폴더. 저장소(repo) 안에는 두지 않는다.
// - 폴더 0700, 파일 0600. 임시 파일에 쓰고 fsync한 뒤 rename해 원자적으로 바꾼다.
// - 같은 프로세스의 요청은 한 줄로 세워 차례로 처리한다(6명 상한·중복 제출 경쟁 방지). 여러 프로세스가 같은 폴더를 쓰는 경우는 지원하지 않는다.
// - 만료 정리: 매 접근마다 하고, 다음 만료 시각에 맞춰 타이머도 건다(unref, 최대 6시간 간격, 최선 노력).

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { atomicWriteFile } from "./atomic-file";
import { emptyShareState, nextCleanupAt, pruneExpired, type ShareState } from "./share-model";

export type ShareTransaction<T> = (state: ShareState, now: Date) => { state?: ShareState; value: T };

export interface ShareStore {
  transact<T>(run: ShareTransaction<T>): Promise<T>;
  close(): void;
}

type StoreIo = { load(): Promise<ShareState>; save(state: ShareState): Promise<void> };
export type StoreOptions = { now?: () => Date; maxTimerMs?: number };

const defaultMaxTimerMs = 6 * 3_600_000;

function createStore(io: StoreIo, options: StoreOptions): ShareStore {
  const now = options.now ?? (() => new Date());
  const maxTimerMs = options.maxTimerMs ?? defaultMaxTimerMs;
  let queue: Promise<unknown> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  function arm(state: ShareState, at: Date) {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const next = nextCleanupAt(state);
    if (closed || next === null) return;
    const delay = Math.min(Math.max(next - at.getTime(), 1000), maxTimerMs);
    timer = setTimeout(() => {
      timer = undefined;
      transact(() => ({ value: undefined })).catch(() => {});
    }, delay);
    timer.unref?.();
  }

  function transact<T>(run: ShareTransaction<T>): Promise<T> {
    const task = queue.then(async () => {
      const at = now();
      const loaded = await io.load();
      const pruned = pruneExpired(loaded, at);
      let result: { state?: ShareState; value: T };
      try {
        result = run(pruned, at);
      } catch (error) {
        // 동작이 실패해도(예: 만료 410) 만료 정리 결과는 저장한다.
        if (pruned !== loaded) await io.save(pruned);
        arm(pruned, at);
        throw error;
      }
      const next = result.state ?? pruned;
      if (next !== loaded) await io.save(next);
      arm(next, at);
      return result.value;
    });
    queue = task.catch(() => {});
    return task;
  }

  return {
    transact,
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
  };
}

export function createMemoryShareStore(options: StoreOptions = {}): ShareStore & { snapshot(): ShareState } {
  let current = emptyShareState();
  const store = createStore(
    {
      load: async () => current,
      save: async (state) => {
        current = structuredClone(state);
      },
    },
    options,
  );
  return { ...store, snapshot: () => structuredClone(current) };
}

function parseState(text: string): ShareState {
  const value: unknown = JSON.parse(text);
  if (
    typeof value !== "object" ||
    value === null ||
    (value as ShareState).version !== 1 ||
    !Array.isArray((value as ShareState).meetings) ||
    !Array.isArray((value as ShareState).tombstones)
  ) {
    throw new Error("참여 링크 저장 파일의 형식을 알 수 없어요.");
  }
  return value as ShareState;
}

export const shareFileName = "meeting-links.json";

export function createFileShareStore(dir: string, options: StoreOptions = {}): ShareStore {
  if (!isAbsolute(dir)) throw new Error("참여 링크 저장 폴더는 절대 경로여야 해요.");
  const file = join(dir, shareFileName);
  return createStore(
    {
      async load() {
        let text: string;
        try {
          text = await readFile(file, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyShareState();
          throw error;
        }
        // 읽을 수 없는 파일은 덮어쓰지 않고 오류로 멈춘다.
        return parseState(text);
      },
      async save(state) {
        await atomicWriteFile(dir, shareFileName, JSON.stringify(state));
      },
    },
    options,
  );
}

export function defaultShareDataDir(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir(),
): string {
  const configured = env.EODIJJEUM_DATA_DIR?.trim();
  if (configured) {
    if (!isAbsolute(configured)) throw new Error("EODIJJEUM_DATA_DIR는 절대 경로여야 해요.");
    return configured;
  }
  if (platform === "darwin") return join(home, "Library", "Application Support", "eodijjeum");
  const state = env.XDG_STATE_HOME?.trim();
  return join(state && isAbsolute(state) ? state : join(home, ".local", "state"), "eodijjeum");
}

// Next는 라우트마다 모듈을 따로 묶을 수 있다. 같은 프로세스에서 큐 하나를 함께 쓰도록 globalThis에 둔다.
const sharedKey = Symbol.for("eodijjeum.shareStore");
type SharedGlobal = typeof globalThis & { [sharedKey]?: ShareStore };

// 라우트가 처음 요청을 받을 때 만든다(빌드 중에는 폴더를 만들지 않는다).
export function getShareStore(): ShareStore {
  const scope = globalThis as SharedGlobal;
  scope[sharedKey] ??= createFileShareStore(defaultShareDataDir());
  return scope[sharedKey];
}
