import type { NextConfig } from "next";
import { normalizeBasePath } from "./src/shared/base-path";

// 하위 경로 배포: EODIJJEUM_BASE_PATH=/eodijjeum 이면 basePath로 쓰고, 없으면 루트(/)에서 동작한다.
const basePath = normalizeBasePath(process.env.EODIJJEUM_BASE_PATH);

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  // fetch와 전체 주소를 만드는 브라우저 코드가 같은 값을 쓰도록 빌드 때 넣는다.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  cacheComponents: true,
  partialPrefetching: true,
  // AGENTS.md는 팀이 직접 관리하는 문서라서 `next dev`가 자동으로 고치지 않게 한다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
