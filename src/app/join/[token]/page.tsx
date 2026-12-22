import { Suspense } from "react";
import type { Metadata } from "next";
import { JoinMeeting } from "@/components/meeting/JoinMeeting";

export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <JoinMeeting token={token} />;
}

export default function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  return <Suspense fallback={<main><p role="status">참여 링크를 확인하고 있어요.</p></main>}><Invite params={params} /></Suspense>;
}
