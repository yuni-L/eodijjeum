// 참여 링크 라우트 세 곳이 함께 쓰는 핸들러. 실제 카카오 호출과 파일 저장소를 연결한다.
import { getKakaoTransitRoutes } from "./kakao";
import { getKakaoDrivingRoutes } from "./driving";
import { createShareHandlers } from "./share-api";
import { getShareStore } from "./share-store";

export const shareHandlers = createShareHandlers({
  getStore: getShareStore,
  getRoutes: getKakaoTransitRoutes,
  recommend: { includeDetails: true, getDrivingRoutes: getKakaoDrivingRoutes },
});
