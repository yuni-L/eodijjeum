// 작은 JSON 파일을 원자적으로 바꾼다: 같은 폴더의 임시 파일(0600)에 쓰고 fsync한 뒤 rename한다.
// 쓰기·fsync·rename 중 어디서 실패해도 임시 파일을 지운다. 폴더가 없으면 0700으로 만든다.

import { randomBytes } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { join } from "node:path";

export async function atomicWriteFile(dir: string, name: string, text: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = join(dir, `.${name}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, join(dir, name));
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}
