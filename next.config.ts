import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // AGENTS.md는 팀이 직접 관리하는 문서라서 `next dev`가 자동으로 고치지 않게 한다.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
