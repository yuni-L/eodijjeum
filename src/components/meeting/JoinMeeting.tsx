"use client";

import { useEffect, useRef, useState } from "react";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import base from "@/components/preview/HostPreview.module.css";
import type { MeetingInfo, ParticipantDraft } from "@/shared/meeting";
import { meetingSummary } from "@/shared/meeting";
import { ParticipantEditor } from "./ParticipantEditor";
import { requestShare, ShareRequestError } from "./share-client";

type InviteInfo = { meeting: MeetingInfo; expiresAt: string; full: boolean };
type State = { kind: "loading" | "failed" | "missing" | "expired" | "full" | "submitted" } | { kind: "ready"; info: InviteInfo };

function tokenFragment() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function JoinMeeting({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const submissionId = useRef<string | null>(null);
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    requestShare<InviteInfo>("/join", { action: "info", inviteToken: token }, { signal: controller.signal })
      .then((info) => { if (!controller.signal.aborted) setState(info.full ? { kind: "full" } : { kind: "ready", info }); })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        const status = failure instanceof ShareRequestError ? failure.status : 0;
        setState({ kind: status === 410 ? "expired" : status === 404 ? "missing" : "failed" });
      });
    return () => controller.abort();
  }, [token, attempt]);

  useEffect(() => { if (state.kind !== "loading") heading.current?.focus(); }, [state.kind]);

  async function submit(draft: ParticipantDraft) {
    if (pending.current || !draft.origin) return;
    pending.current = true;
    setBusy(true);
    setError("");
    submissionId.current ??= tokenFragment();
    try {
      await requestShare("/join", {
        action: "submit",
        inviteToken: token,
        submissionId: submissionId.current,
        participant: { name: draft.name, origin: draft.origin, returnTo: draft.sameReturn ? null : draft.returnTo, travelMode: draft.travelMode },
      });
      setState({ kind: "submitted" });
    } catch (failure) {
      if (failure instanceof ShareRequestError && failure.status === 409) setState({ kind: "full" });
      else if (failure instanceof ShareRequestError && failure.status === 410) setState({ kind: "expired" });
      else if (failure instanceof ShareRequestError && failure.status === 404) setState({ kind: "missing" });
      else setError(failure instanceof ShareRequestError ? failure.message : "제출하지 못했어요. 다시 시도해 주세요.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (state.kind === "ready") {
    return (
      <ParticipantEditor
        guest
        busy={busy}
        headingRef={heading}
        onSave={submit}
        description={meetingSummary(state.info.meeting)}
        message={error}
      />
    );
  }

  const content = {
    loading: ["참여 링크를 확인하고 있어요", ""],
    expired: ["참여 링크가 만료됐어요", "주최자에게 새 링크를 요청해 주세요."],
    missing: ["참여 링크를 찾을 수 없어요", "받은 주소를 확인하거나 주최자에게 새 링크를 요청해 주세요."],
    full: ["참여 인원이 찼어요", "이 모임에는 최대 6명까지 참여할 수 있어요."],
    submitted: ["이동 정보를 보냈어요", "추천 결과는 모임 주최자가 알려 드려요."],
    failed: ["참여 링크를 열지 못했어요", "잠시 뒤 다시 시도해 주세요."],
  }[state.kind];

  return (
    <PreviewFrame title="모임 참여" compact>
      {state.kind === "submitted" && <span className={base.stamp} aria-hidden="true">✓</span>}
      <div className={base.headingGroup}>
        <h1 ref={heading} tabIndex={-1} className={base.heading}>{content[0]}</h1>
        {content[1] && <p>{content[1]}</p>}
      </div>
      {state.kind === "failed" && <button className={base.outline} type="button" onClick={() => {
        setState({ kind: "loading" });
        setAttempt((current) => current + 1);
      }}>다시 시도</button>}
    </PreviewFrame>
  );
}
