// 배포 후 서버 API가 살아 있는지 확인하는 주소: GET /api/health
export function GET() {
  return Response.json({ status: "ok" });
}
