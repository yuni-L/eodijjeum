import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createFileDailyBudget,
  defaultRouteDailyLimit,
  parseRouteDailyLimit,
  reserveRouteCall,
  routeBudgetFileName,
  routeBudgetFromEnv,
  seoulDay,
} from "./route-budget";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir() {
  const dir = await mkdtemp(join(tmpdir(), "eodijjeum-budget-"));
  dirs.push(dir);
  return join(dir, "data");
}

describe("설정", () => {
  it.each([
    [undefined, defaultRouteDailyLimit],
    ["", defaultRouteDailyLimit],
    [" 50 ", 50],
    ["0", 0],
    ["-1", undefined],
    ["1.5", undefined],
    ["abc", undefined],
    ["1e3", undefined],
    ["9999999", undefined],
  ])("%j → %j", (value, expected) => {
    expect(parseRouteDailyLimit(value)).toBe(expected);
  });

  it("한도나 폴더 설정이 잘못되면 조회하지 않고 configuration", async () => {
    expect(await reserveRouteCall(routeBudgetFromEnv({ EODIJJEUM_ROUTE_DAILY_LIMIT: "많이" }))).toEqual({ kind: "configuration" });
    expect(await reserveRouteCall(routeBudgetFromEnv({ EODIJJEUM_DATA_DIR: "relative" }))).toEqual({ kind: "configuration" });
  });

  it("KST 자정에 날짜가 바뀐다", () => {
    expect(seoulDay(new Date("2026-12-07T14:59:59Z"))).toBe("2026-12-07");
    expect(seoulDay(new Date("2026-12-07T15:00:00Z"))).toBe("2026-12-08");
  });
});

describe("파일 예산", () => {
  it("한도까지 허용하고 넘으면 quota, 다시 열어도 이어서 센다", async () => {
    const dir = await tempDir();
    const now = () => new Date("2026-12-07T03:00:00Z");
    const config = { kind: "ok" as const, budget: createFileDailyBudget(dir, 2, now) };
    expect(await reserveRouteCall(config)).toBeUndefined();
    expect(await reserveRouteCall(config)).toBeUndefined();
    expect(await reserveRouteCall(config)).toEqual({ kind: "quota" });
    const reopened = { kind: "ok" as const, budget: createFileDailyBudget(dir, 2, now) };
    expect(await reserveRouteCall(reopened)).toEqual({ kind: "quota" });
    expect(JSON.parse(await readFile(join(dir, routeBudgetFileName), "utf8"))).toEqual({ version: 1, day: "2026-12-07", used: 2 });
    expect((await stat(join(dir, routeBudgetFileName))).mode & 0o777).toBe(0o600);
    expect(await readdir(dir)).toEqual([routeBudgetFileName]);
  });

  it("KST 날짜가 바뀌면 다시 0부터", async () => {
    const dir = await tempDir();
    let clock = new Date("2026-12-07T14:59:00Z");
    const budget = createFileDailyBudget(dir, 1, () => clock);
    expect(await budget.take()).toBe("granted");
    expect(await budget.take()).toBe("denied");
    clock = new Date("2026-12-07T15:00:00Z");
    expect(await budget.take()).toBe("granted");
  });

  it("한도 0이면 모두 거절하고 파일을 만들지 않는다", async () => {
    const dir = await tempDir();
    expect(await createFileDailyBudget(dir, 0).take()).toBe("denied");
    await expect(stat(dir)).rejects.toThrow();
  });

  it("동시에 들어와도 한도를 넘겨 허용하지 않는다", async () => {
    const dir = await tempDir();
    const budget = createFileDailyBudget(dir, 5);
    const results = await Promise.all(Array.from({ length: 12 }, () => budget.take()));
    expect(results.filter((r) => r === "granted")).toHaveLength(5);
  });

  it("읽을 수 없는 파일이면 조회하지 않고(upstream-error) 파일도 덮어쓰지 않는다", async () => {
    const dir = await tempDir();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, routeBudgetFileName), '{"version":1,"day":"2026-12-07","used":-3}');
    const config = { kind: "ok" as const, budget: createFileDailyBudget(dir, 10) };
    expect(await reserveRouteCall(config)).toEqual({ kind: "upstream-error" });
    expect(await readFile(join(dir, routeBudgetFileName), "utf8")).toBe('{"version":1,"day":"2026-12-07","used":-3}');
  });
});

describe("공유 인스턴스와 임시 파일", () => {
  it("getRouteBudget은 모듈을 다시 불러와도 같은 인스턴스(globalThis)", async () => {
    const { vi } = await import("vitest");
    const first = (await import("./route-budget")).getRouteBudget();
    vi.resetModules();
    const second = (await import("./route-budget")).getRouteBudget();
    expect(second).toBe(first);
    delete (globalThis as Record<symbol, unknown>)[Symbol.for("eodijjeum.routeBudget")];
  });
});
