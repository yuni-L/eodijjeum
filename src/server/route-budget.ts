// 앱 전체의 하루 경로 조회 예산. 카카오 경로 API를 부르기 직전에 한 번씩 차감한다.
//
// - 하루는 Asia/Seoul 기준이다(KST 자정에 0으로 돌아간다).
// - 한도: EODIJJEUM_ROUTE_DAILY_LIMIT(0 이상 정수), 없으면 800. 값이 잘못되면 조회하지 않는다(configuration).
// - 저장: 참여 링크와 같은 사용자 전용 폴더의 작은 파일(route-budget.json, 0600). 임시 파일 + rename으로 원자적으로 바꾼다.
// - 같은 프로세스의 차감은 한 줄로 세운다. 여러 프로세스가 같은 폴더를 쓰는 경우는 지원하지 않는다.
// - 파일을 읽거나 쓸 수 없으면 조회하지 않는다(upstream-error). 읽을 수 없는 파일은 덮어쓰지 않는다.
// - 한도를 넘으면 기존과 같은 quota로 알리고 카카오를 부르지 않는다. 같은 지점·키 없음은 이 함수까지 오지 않아 차감하지 않는다.
// - 개인 정보(좌표·이름)는 받지도 남기지도 않는다. 로그도 쓰지 않는다.

import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { atomicWriteFile } from "./atomic-file";
import { defaultShareDataDir } from "./share-store";

export const defaultRouteDailyLimit = 800;
const maxRouteDailyLimit = 1_000_000;
export const routeBudgetFileName = "route-budget.json";

const kstOffsetMs = 9 * 3_600_000;

export function seoulDay(now: Date): string {
  return new Date(now.getTime() + kstOffsetMs).toISOString().slice(0, 10);
}

// 비어 있으면 기본값, 0 이상 정수가 아니면 undefined(설정 오류).
export function parseRouteDailyLimit(value: string | undefined): number | undefined {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return defaultRouteDailyLimit;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const limit = Number(trimmed);
  return limit <= maxRouteDailyLimit ? limit : undefined;
}

export type RouteBudget = { take(): Promise<"granted" | "denied"> };

type Counter = { version: 1; day: string; used: number };

function parseCounter(text: string): Counter {
  const value: unknown = JSON.parse(text);
  const item = value as Counter;
  if (
    typeof value !== "object" ||
    value === null ||
    item.version !== 1 ||
    typeof item.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(item.day) ||
    !Number.isInteger(item.used) ||
    item.used < 0
  ) {
    throw new Error("경로 예산 파일의 형식을 알 수 없어요.");
  }
  return { version: 1, day: item.day, used: item.used };
}

export function createFileDailyBudget(dir: string, limit: number, now: () => Date = () => new Date(), name = routeBudgetFileName): RouteBudget {
  if (!isAbsolute(dir)) throw new Error("경로 예산 폴더는 절대 경로여야 해요.");
  // 카운터 파일은 배포에 포함하지 않고 실행 중 사용자 데이터 폴더에 만든다.
  const file = join(/* turbopackIgnore: true */ dir, name);
  let queue: Promise<unknown> = Promise.resolve();

  async function load(): Promise<Counter | undefined> {
    try {
      return parseCounter(await readFile(/* turbopackIgnore: true */ file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  async function save(counter: Counter) {
    await atomicWriteFile(dir, name, JSON.stringify(counter));
  }

  return {
    take() {
      const task = queue.then(async () => {
        const day = seoulDay(now());
        const stored = await load();
        const used = stored && stored.day === day ? stored.used : 0;
        if (used >= limit) return "denied" as const;
        await save({ version: 1, day, used: used + 1 });
        return "granted" as const;
      });
      queue = task.catch(() => {});
      return task;
    },
  };
}

export type RouteBudgetConfig = { kind: "ok"; budget: RouteBudget } | { kind: "configuration" };

export function routeBudgetFromEnv(env: Record<string, string | undefined> = process.env): RouteBudgetConfig {
  const limit = parseRouteDailyLimit(env.EODIJJEUM_ROUTE_DAILY_LIMIT);
  if (limit === undefined) return { kind: "configuration" };
  try {
    return { kind: "ok", budget: createFileDailyBudget(defaultShareDataDir(env), limit) };
  } catch {
    return { kind: "configuration" };
  }
}

export type RouteBudgetRefusal = { kind: "quota" } | { kind: "configuration" } | { kind: "upstream-error" };

// 카카오 경로 조회 직전에 부른다. undefined면 조회해도 된다. 거절이면 그 결과를 그대로 돌려주고 다시 시도하지 않는다.
export async function reserveRouteCall(config: RouteBudgetConfig): Promise<RouteBudgetRefusal | undefined> {
  if (config.kind !== "ok") return { kind: "configuration" };
  try {
    return (await config.budget.take()) === "granted" ? undefined : { kind: "quota" };
  } catch {
    return { kind: "upstream-error" };
  }
}

// Next는 라우트마다 모듈을 따로 묶을 수 있다. 같은 프로세스에서 차감 큐 하나를 함께 쓰도록 globalThis에 둔다.
const sharedKey = Symbol.for("eodijjeum.routeBudget");
type SharedGlobal = typeof globalThis & { [sharedKey]?: RouteBudgetConfig };

// 처음 경로를 조회할 때 설정을 읽는다(빌드 중에는 폴더를 만들지 않는다).
export function getRouteBudget(): RouteBudgetConfig {
  const scope = globalThis as SharedGlobal;
  scope[sharedKey] ??= routeBudgetFromEnv();
  return scope[sharedKey];
}
