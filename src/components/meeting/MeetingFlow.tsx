"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MouseEvent, ReactNode, Ref } from "react";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import {
  canAddParticipant,
  hasEnoughParticipants,
  maxParticipants,
  meetingSummary,
  minParticipants,
  removeDirectParticipant,
  saveDirectParticipant,
} from "@/shared/meeting";
import type { DirectParticipant, MeetingInfo } from "@/shared/meeting";
import type { RecommendationParticipant, RecommendationResult } from "@/shared/recommendation";
import type { SharedParticipant, SharedRoster } from "@/shared/share";
import { travelModeLabel } from "@/shared/journey";
import base from "@/components/preview/HostPreview.module.css";
import styles from "./MeetingFlow.module.css";
import { MeetingRecommendations, type RecommendationState } from "./MeetingRecommendations";
import { useRecommendationExplanation } from "./RecommendationExplanation";
import { ParticipantEditor } from "./ParticipantEditor";
import { exampleParticipants } from "./example-participants";
import { withBasePath } from "@/shared/base-path";
import { requestShare, ShareRequestError } from "./share-client";

type Screen =
  | { kind: "create" | "people" | "recommendation" }
  | { kind: "participant"; id: string; existing?: DirectParticipant };

const emptyMeeting: MeetingInfo = { name: "", date: "", time: "" };
const hostStorageKey = "eodijjeum-host";
type SharedSession = { hostToken: string; inviteToken: string; roster: SharedRoster };

function rememberHost(value?: Pick<SharedSession, "hostToken" | "inviteToken">) {
  try {
    if (value) sessionStorage.setItem(hostStorageKey, JSON.stringify({
      hostToken: value.hostToken, inviteToken: value.inviteToken,
    }));
    else sessionStorage.removeItem(hostStorageKey);
  } catch {
    // 브라우저에서 탭 저장소를 차단해도 열린 화면에서 계속 작업할 수 있다.
  }
}

function Heading({ children, description, headingRef, large }: {
  children: ReactNode;
  description?: string;
  headingRef: Ref<HTMLHeadingElement>;
  large?: boolean;
}) {
  return (
    <div className={base.headingGroup}>
      <h1 ref={headingRef} tabIndex={-1} className={large ? base.editorial : base.heading}>{children}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function MeetingDetails({ meeting, onSave, headingRef, busy, error }: {
  meeting: MeetingInfo | null;
  onSave: (meeting: MeetingInfo) => void;
  headingRef: Ref<HTMLHeadingElement>;
  busy: boolean;
  error: string;
}) {
  const fields = meeting ?? emptyMeeting;

  function openPicker(event: MouseEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    if (typeof input.showPicker !== "function") return;
    try {
      input.showPicker();
    } catch {
      // 임베드된 페이지처럼 브라우저가 호출을 제한하면 기본 입력 동작을 사용한다.
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      name: String(form.get("name") ?? "").trim(),
      date: String(form.get("date") ?? ""),
      time: String(form.get("time") ?? ""),
    });
  }

  return (
    <PreviewFrame title={meeting ? "모임" : undefined} compact footer={(
      <button className={base.primary} form="meeting-details" type="submit" disabled={busy}>
        {meeting ? "모임 정보 저장" : "모임 만들기"}
      </button>
    )}>
      <Heading headingRef={headingRef} large description="가는 길과 돌아오는 길을 함께 살펴요.">
        약속을<br />잡아볼까요?
      </Heading>
      <form id="meeting-details" className={base.ticket} aria-label="모임 정보" onSubmit={submit}>
        <label className={base.ticketName}>
          <span>모임 이름 <em>선택</em></span>
          <input name="name" defaultValue={fields.name} placeholder="예: 토요일 저녁" />
        </label>
        <div className={base.ticketRow}>
          <label className={styles.calendarField}>
            <span>날짜 <em>선택</em></span>
            <input className={styles.calendar} type="date" name="date" defaultValue={fields.date} onClick={openPicker} />
          </label>
          <label className={styles.calendarField}>
            <span>시간 <em>선택</em></span>
            <input className={styles.calendar} type="time" name="time" defaultValue={fields.time} onClick={openPicker} />
          </label>
        </div>
      </form>
      <p className={base.caption}>시간을 정해두면 예상 출발 시각을 볼 수 있어요.</p>
      {error && <p role="alert">{error}</p>}
    </PreviewFrame>
  );
}

function PeopleList({ meeting, participants, session, busy, notice, error, headingRef, onBack, onAdd, onFillExample, onEdit, onRemove, onRecommend, onShare, onRefresh }: {
  meeting: MeetingInfo;
  participants: readonly SharedParticipant[];
  session: SharedSession | null;
  busy: boolean;
  notice: string;
  error: string;
  headingRef: Ref<HTMLHeadingElement>;
  onBack: () => void;
  onAdd: () => void;
  onFillExample: () => void;
  onEdit: (participant: DirectParticipant) => void;
  onRemove: (id: string) => void;
  onRecommend: () => void;
  onShare: () => void;
  onRefresh: () => void;
}) {
  const count = participants.length;
  const canAdd = canAddParticipant(participants);
  const canRecommend = hasEnoughParticipants(participants);
  const metadata = meetingSummary(meeting);

  return (
    <PreviewFrame title="참여자" onBack={onBack} backLabel="모임" compact footer={(
      <button className={base.primary} type="button" disabled={!canRecommend || busy} onClick={onRecommend}>
        추천 보기
      </button>
    )}>
      <Heading headingRef={headingRef} description={metadata}>
        누가 오나요? <small className={base.count} aria-live="polite">{count}명</small>
      </Heading>
      <section className={base.roster} aria-label="참여자 목록">
        {count > 0 && (
          <ul className={styles.roster}>
            {participants.map((participant) => (
              <li key={participant.id}>
                <div className={base.person}>
                  <strong>{participant.name}</strong>
                  <span>{travelModeLabel(participant.travelMode)}</span>
                  {participant.kind === "link" ? <span>링크 제출 완료 · 위치 비공개</span> : (
                    <span>{participant.origin.name} · {participant.returnTo
                    ? `귀가 ${participant.returnTo.name}`
                    : "같은 곳으로 귀가"}</span>
                  )}
                </div>
                {participant.kind === "direct" && <button type="button" disabled={busy} onClick={() => onEdit(participant)} aria-label={`${participant.name} 수정`}>수정</button>}
                <button type="button" disabled={busy} onClick={() => onRemove(participant.id)} aria-label={`${participant.name} 삭제`}>삭제</button>
              </li>
            ))}
          </ul>
        )}
        <div className={base.peopleActions}>
          <button className={styles.add} type="button" disabled={!canAdd || busy} onClick={onAdd}>
            <span aria-hidden="true">＋</span> 직접 추가
          </button>
          {!session && count === 0 && !busy && (
            <button className={styles.add} type="button" onClick={onFillExample}>예시 참여자로 채우기</button>
          )}
          {session && <button className={styles.add} type="button" disabled={busy} onClick={onRefresh}>제출 현황 새로고침</button>}
        </div>
        {!session && notice && <p role="status" className={base.caption}>{notice}</p>}
      </section>
      <section className={base.shareStrip} aria-label="참여 링크">
        <div className={base.stack}>
          <h2>각자 입력할 링크</h2>
          <p className={base.caption}>정확한 위치는 제출자만 확인할 수 있어요.</p>
        </div>
        <button className={base.outline} type="button" disabled={busy} onClick={onShare}>
          {session ? "링크 복사" : "참여 링크 만들기"}
        </button>
        {session && (
          <a className={base.textAction} href={withBasePath(`/join/${session.inviteToken}`)} target="_blank" rel="noreferrer">
            참여 링크 열기
          </a>
        )}
        {session && notice && <p role="status" className={base.caption}>{notice}</p>}
      </section>
      {error && <p role="alert">{error}</p>}
      {!canRecommend && (
        <p className={base.caption}>장소를 추천하려면 참여자가 {minParticipants}명 이상 필요해요.</p>
      )}
      {!canAdd && (
        <p className={base.caption}>참여자는 최대 {maxParticipants}명까지 추가할 수 있어요.</p>
      )}
    </PreviewFrame>
  );
}

export function MeetingFlow() {
  const [screen, setScreen] = useState<Screen>({ kind: "create" });
  const [meeting, setMeeting] = useState<MeetingInfo | null>(null);
  const [participants, setParticipants] = useState<readonly DirectParticipant[]>([]);
  const [session, setSession] = useState<SharedSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recommendation, setRecommendation] = useState<RecommendationState>({ kind: "idle" });
  const baselineExplanation = useRecommendationExplanation(recommendation.kind === "ready" ? recommendation.result : null);
  const operation = useRef(false);
  const recommendationRequest = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const roster = useMemo<readonly SharedParticipant[]>(
    () => session?.roster.participants ?? participants.map((person) => ({ ...person, kind: "direct" })),
    [session, participants],
  );
  const currentMeeting = session?.roster.meeting ?? meeting;
  const hasMeeting = Boolean(currentMeeting);

  useEffect(() => {
    if (hasMeeting) heading.current?.focus();
  }, [hasMeeting, screen.kind]);

  useEffect(() => {
    const request = new AbortController();
    try {
      const stored = JSON.parse(sessionStorage.getItem(hostStorageKey) ?? "null");
      if (!stored || typeof stored.hostToken !== "string" || typeof stored.inviteToken !== "string") return;
      operation.current = true;
      void requestShare<SharedRoster>("/host", { action: "roster" }, { hostToken: stored.hostToken, signal: request.signal })
        .then((savedRoster) => {
          if (request.signal.aborted) return;
          setMeeting(savedRoster.meeting);
          setParticipants(savedRoster.participants.filter((person) => person.kind === "direct"));
          setSession({ hostToken: stored.hostToken, inviteToken: stored.inviteToken, roster: savedRoster });
          setScreen({ kind: "people" });
        })
        .catch((failure: unknown) => {
          if (request.signal.aborted) return;
          if (failure instanceof ShareRequestError && [404, 410].includes(failure.status)) rememberHost();
          setError("저장된 모임을 다시 열지 못했어요.");
        })
        .finally(() => { if (!request.signal.aborted) operation.current = false; });
    } catch {
      rememberHost();
    }
    return () => {
      request.abort();
      operation.current = false;
      recommendationRequest.current?.abort();
    };
  }, []);

  function adoptRoster(updated: SharedRoster) {
    setMeeting(updated.meeting);
    setParticipants(updated.participants.filter((person) => person.kind === "direct"));
    setSession((current) => current ? { ...current, roster: updated } : null);
  }

  async function runOperation(run: () => Promise<void>) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await run();
    } catch (failure) {
      if (failure instanceof ShareRequestError && [404, 410].includes(failure.status)) {
        rememberHost();
        setSession(null);
        setRecommendation({ kind: "idle" });
      }
      setError(failure instanceof ShareRequestError ? failure.message : "요청을 처리하지 못했어요. 다시 시도해 주세요.");
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function hostAction(action: object) {
    return requestShare<SharedRoster>("/host", action, { hostToken: session?.hostToken });
  }

  function showPeople() {
    if (recommendationRequest.current) {
      recommendationRequest.current.abort();
      recommendationRequest.current = null;
      setRecommendation({ kind: "idle" });
    }
    setScreen({ kind: "people" });
  }

  async function showRecommendation() {
    if (!hasEnoughParticipants(roster) || recommendationRequest.current || operation.current) return;
    setScreen({ kind: "recommendation" });
    if (recommendation.kind === "ready" && recommendation.result.candidates.length > 0) return;

    const request = new AbortController();
    recommendationRequest.current = request;
    setRecommendation({ kind: "loading" });
    try {
      let result: RecommendationResult;
      if (session) {
        const response = await requestShare<{ result: RecommendationResult; roster: SharedRoster }>(
          "/host", { action: "recommend" }, { hostToken: session.hostToken, signal: request.signal },
        );
        if (request.signal.aborted) return;
        adoptRoster(response.roster);
        result = response.result;
      } else {
        const input: RecommendationParticipant[] = participants.map((participant) => ({
          id: participant.id,
          origin: participant.origin.location,
          returnTo: (participant.returnTo ?? participant.origin).location,
          travelMode: participant.travelMode,
        }));
        const response = await fetch(withBasePath("/api/recommend"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participants: input }),
          signal: request.signal,
        });
        if (!response.ok) throw new ShareRequestError(response.status, "");
        result = await response.json();
      }
      if (!request.signal.aborted) setRecommendation({ kind: "ready", result });
    } catch (failure) {
      if (request.signal.aborted) return;
      const status = failure instanceof ShareRequestError ? failure.status : 0;
      if (session && [404, 410].includes(status)) {
        rememberHost();
        setSession(null);
        setError("참여 링크가 만료됐어요. 필요한 경우 새 링크를 만들어 주세요.");
        showPeople();
        return;
      }
      const reason = status === 429 ? "quota" : status === 504 ? "timeout" : "unavailable";
      setRecommendation({ kind: "error", reason });
    } finally {
      if (recommendationRequest.current === request) recommendationRequest.current = null;
    }
  }

  function shareMeeting() {
    void runOperation(async () => {
      const active = session ?? await requestShare<SharedSession>("", { meeting: currentMeeting ?? emptyMeeting, participants });
      if (!session) {
        setSession(active);
        rememberHost(active);
        setRecommendation({ kind: "idle" });
      }
      const url = new URL(withBasePath(`/join/${active.inviteToken}`), window.location.origin);
      try {
        await navigator.clipboard.writeText(url.href);
        setNotice("참여 링크를 복사했어요.");
      } catch {
        setNotice("참여 링크를 열어 주소를 복사할 수 있어요.");
      }
    });
  }

  switch (screen.kind) {
    case "create":
      return <MeetingDetails meeting={currentMeeting} headingRef={heading} busy={busy} error={error} onSave={(info) => {
        if (session) {
          void runOperation(async () => {
            adoptRoster(await hostAction({ action: "update-meeting", meeting: info }));
            showPeople();
          });
        } else if (!operation.current) {
          setMeeting(info);
          showPeople();
        }
      }} />;
    case "participant":
      return <ParticipantEditor key={screen.id} existing={screen.existing} headingRef={heading} onBack={busy ? undefined : showPeople}
        busy={busy} message={error}
        onSave={(draft) => {
          const next = saveDirectParticipant(participants, draft, { kind: screen.existing ? "edit" : "add", id: screen.id });
          if (next === participants) return;
          if (session) {
            void runOperation(async () => {
              adoptRoster(await hostAction({ action: "replace-direct", participants: next }));
              setRecommendation({ kind: "idle" });
              showPeople();
            });
          } else {
            setParticipants(next);
            setRecommendation({ kind: "idle" });
            setNotice("");
            showPeople();
          }
        }}
      />;
    case "people":
      return <PeopleList
        meeting={currentMeeting ?? emptyMeeting}
        participants={roster}
        session={session}
        busy={busy}
        error={error}
        notice={notice}
        headingRef={heading}
        onBack={() => { if (!busy) setScreen({ kind: "create" }); }}
        onAdd={() => {
          if (!canAddParticipant(roster) || busy) return;
          setError("");
          const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
          setScreen({ kind: "participant", id: `direct-${id}` });
        }}
        onFillExample={() => {
          if (session || roster.length > 0 || operation.current) return;
          setParticipants(exampleParticipants);
          setRecommendation({ kind: "idle" });
          setError("");
          setNotice(`예시 참여자 ${exampleParticipants.length}명을 넣었어요. 수정하거나 삭제할 수 있어요.`);
          heading.current?.focus();
        }}
        onEdit={(existing) => {
          setError("");
          setScreen({ kind: "participant", id: existing.id, existing });
        }}
        onRemove={(id) => {
          if (session) {
            void runOperation(async () => {
              adoptRoster(await hostAction({ action: "delete", id }));
              setRecommendation({ kind: "idle" });
              heading.current?.focus();
            });
          } else {
            setParticipants((current) => removeDirectParticipant(current, id));
            setRecommendation({ kind: "idle" });
            setNotice("");
            heading.current?.focus();
          }
        }}
        onRecommend={showRecommendation}
        onShare={shareMeeting}
        onRefresh={() => void runOperation(async () => {
          adoptRoster(await hostAction({ action: "roster" }));
          setRecommendation({ kind: "idle" });
          setNotice("제출 현황을 새로고침했어요.");
        })}
      />;
    case "recommendation":
      return <MeetingRecommendations
        meeting={currentMeeting ?? emptyMeeting}
        participants={roster}
        state={recommendation}
        baselineExplanation={baselineExplanation}
        onBack={showPeople}
        onRetry={showRecommendation}
        onEditParticipant={(id) => {
          const existing = participants.find((person) => person.id === id);
          if (!existing) return;
          setError("");
          setScreen({ kind: "participant", id, existing });
        }}
      />;
  }
}
