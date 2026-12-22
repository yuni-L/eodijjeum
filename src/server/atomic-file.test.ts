import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { atomicWriteFile } from "./atomic-file";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempDir() {
  const dir = await mkdtemp(join(tmpdir(), "eodijjeum-atomic-"));
  dirs.push(dir);
  return join(dir, "data");
}

describe("atomicWriteFile", () => {
  it("폴더 0700·파일 0600으로 쓰고 덮어쓰며, 임시 파일을 남기지 않는다", async () => {
    const dir = await tempDir();
    await atomicWriteFile(dir, "a.json", "1");
    await atomicWriteFile(dir, "a.json", "2");
    expect(await readFile(join(dir, "a.json"), "utf8")).toBe("2");
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
    expect((await stat(join(dir, "a.json"))).mode & 0o777).toBe(0o600);
    expect(await readdir(dir)).toEqual(["a.json"]);
  });

  it("rename이 실패해도 임시 파일을 지우고 오류를 낸다", async () => {
    const dir = await tempDir();
    // 비어 있지 않은 폴더 자리에는 파일을 rename할 수 없다.
    await mkdir(join(dir, "a.json"), { recursive: true });
    await writeFile(join(dir, "a.json", "keep"), "x");
    await expect(atomicWriteFile(dir, "a.json", "1")).rejects.toThrow();
    expect(await readdir(dir)).toEqual(["a.json"]);
  });
});
