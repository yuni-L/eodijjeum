"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent, ReactNode, Ref } from "react";
import { PlacePicker } from "@/components/journey/PlacePicker";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import {
  canAddParticipant,
  canSaveParticipant,
  hasEnoughParticipants,
  maxParticipants,
  minParticipants,
  participantToDraft,
  removeDirectParticipant,
  saveDirectParticipant,
} from "@/shared/meeting";
import type { DirectParticipant, MeetingInfo, ParticipantDraft } from "@/shared/meeting";
import type { RecommendationParticipant, RecommendationResult } from "@/shared/recommendation";
import base from "@/components/preview/HostPreview.module.css";
import styles from "./MeetingFlow.module.css";
import { MeetingRecommendations, type RecommendationState } from "./MeetingRecommendations";
import { withBasePath } from "@/shared/base-path";

type Screen =
  | { kind: "create" | "people" | "recommendation" }
  | { kind: "participant"; id: string; existing?: DirectParticipant };

const emptyMeeting: MeetingInfo = { name: "", date: "", time: "" };

function meetingSummary({ name, date, time }: MeetingInfo) {
  const [, month, day] = date.split("-");
  const [hour, minutes] = time.split(":");
  const hours = Number(hour);
  const schedule = [
    date && `${Number(month)}월 ${Number(day)}일`,
    time && `${hours < 12 ? "오전" : "오후"} ${hours % 12 || 12}:${minutes}`,
  ].filter(Boolean).join(" ");
  return [name, schedule].filter(Boolean).join(" · ");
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

function MeetingDetails({ meeting, onSave, headingRef }: {
  meeting: MeetingInfo | null;
  onSave: (meeting: MeetingInfo) => void;
  headingRef: Ref<HTMLHeadingElement>;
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
    <PreviewFrame title={meeting ? "모임" : "새 모임"} compact footer={(
      <button className={base.primary} form="meeting-details" type="submit">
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
    </PreviewFrame>
  );
}

function PeopleList({ meeting, participants, headingRef, onBack, onAdd, onEdit, onRemove, onRecommend }: {
  meeting: MeetingInfo;
  participants: readonly DirectParticipant[];
  headingRef: Ref<HTMLHeadingElement>;
  onBack: () => void;
  onAdd: () => void;
  onEdit: (participant: DirectParticipant) => void;
  onRemove: (id: string) => void;
  onRecommend: () => void;
}) {
  const count = participants.length;
  const canAdd = canAddParticipant(participants);
  const canRecommend = hasEnoughParticipants(participants);
  const metadata = meetingSummary(meeting);

  return (
    <PreviewFrame title="참여자" onBack={onBack} backLabel="모임" compact footer={(
      <button className={base.primary} type="button" disabled={!canRecommend} onClick={onRecommend}>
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
                  <span>{participant.origin.name} · {participant.returnTo
                    ? `귀가 ${participant.returnTo.name}`
                    : "같은 곳으로 귀가"}</span>
                </div>
                <button type="button" onClick={() => onEdit(participant)} aria-label={`${participant.name} 수정`}>수정</button>
                <button type="button" onClick={() => onRemove(participant.id)} aria-label={`${participant.name} 삭제`}>삭제</button>
              </li>
            ))}
          </ul>
        )}
        <div className={base.peopleActions}>
          <button className={styles.add} type="button" disabled={!canAdd} onClick={onAdd}>
            <span aria-hidden="true">＋</span> 직접 추가
          </button>
        </div>
      </section>
      {!canRecommend && (
        <p className={base.caption}>장소를 추천하려면 참여자가 {minParticipants}명 이상 필요해요.</p>
      )}
      {!canAdd && (
        <p className={base.caption}>참여자는 최대 {maxParticipants}명까지 추가할 수 있어요.</p>
      )}
    </PreviewFrame>
  );
}

function ParticipantEditor({ existing, headingRef, onBack, onSave }: {
  existing?: DirectParticipant;
  headingRef: Ref<HTMLHeadingElement>;
  onBack: () => void;
  onSave: (draft: ParticipantDraft) => void;
}) {
  const [draft, setDraft] = useState<ParticipantDraft>(() => existing
    ? participantToDraft(existing)
    : { name: "", origin: null, returnTo: null, sameReturn: true });
  const ready = canSaveParticipant(draft);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) onSave(draft);
  }

  return (
    <PreviewFrame title="참여자" onBack={onBack} backLabel="참여자 목록" compact footer={(
      <button className={base.primary} form="participant-details" type="submit" disabled={!ready}>
        참여자 저장
      </button>
    )}>
      <Heading headingRef={headingRef}>{existing ? "참여자 정보 수정" : "참여자 정보 입력"}</Heading>
      <div className={base.fields}>
        <form id="participant-details" onSubmit={submit}>
          <label className={base.field}>
            <span>표시 이름</span>
            <input
              name="name"
              value={draft.name}
              onChange={(event) => {
                const name = event.currentTarget.value;
                setDraft((current) => ({ ...current, name }));
              }}
              required
            />
          </label>
        </form>
        <PlacePicker
          label="출발지"
          floating
          place={draft.origin}
          onChange={(origin) => setDraft((current) => ({ ...current, origin }))}
        />
        <fieldset className={base.returnField} aria-label="귀가 설정">
          <label className={base.checkbox}>
            <input
              type="checkbox"
              checked={draft.sameReturn}
              onChange={(event) => {
                const sameReturn = event.currentTarget.checked;
                setDraft((current) => ({ ...current, sameReturn }));
              }}
            />
            출발지로 돌아가요
          </label>
          {!draft.sameReturn && (
            <PlacePicker
              label="귀가지"
              floating
              place={draft.returnTo}
              onChange={(returnTo) => setDraft((current) => ({ ...current, returnTo }))}
            />
          )}
        </fieldset>
      </div>
    </PreviewFrame>
  );
}

export function MeetingFlow() {
  const [screen, setScreen] = useState<Screen>({ kind: "create" });
  const [meeting, setMeeting] = useState<MeetingInfo | null>(null);
  const [participants, setParticipants] = useState<readonly DirectParticipant[]>([]);
  const [recommendation, setRecommendation] = useState<RecommendationState>({ kind: "idle" });
  const recommendationRequest = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextParticipant = useRef(0);

  useEffect(() => {
    if (meeting) heading.current?.focus();
  }, [meeting, screen.kind]);

  useEffect(() => () => recommendationRequest.current?.abort(), []);

  function showPeople() {
    if (recommendationRequest.current) {
      recommendationRequest.current.abort();
      recommendationRequest.current = null;
      setRecommendation({ kind: "idle" });
    }
    setScreen({ kind: "people" });
  }

  async function showRecommendation() {
    if (!hasEnoughParticipants(participants) || recommendationRequest.current) return;
    setScreen({ kind: "recommendation" });
    if (recommendation.kind === "ready" && recommendation.result.candidates.length > 0) return;

    const request = new AbortController();
    recommendationRequest.current = request;
    setRecommendation({ kind: "loading" });
    const input: RecommendationParticipant[] = participants.map((participant) => ({
      id: participant.id,
      origin: participant.origin.location,
      returnTo: (participant.returnTo ?? participant.origin).location,
    }));
    try {
      const response = await fetch(withBasePath("/api/recommend"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participants: input }),
        signal: request.signal,
      });
      if (!response.ok) {
        const reason = response.status === 429 ? "quota" : response.status === 504 ? "timeout" : "unavailable";
        if (!request.signal.aborted) setRecommendation({ kind: "error", reason });
        return;
      }
      const result: RecommendationResult = await response.json();
      if (!request.signal.aborted) setRecommendation({ kind: "ready", result });
    } catch {
      if (!request.signal.aborted) setRecommendation({ kind: "error", reason: "unavailable" });
    } finally {
      if (recommendationRequest.current === request) recommendationRequest.current = null;
    }
  }

  switch (screen.kind) {
    case "create":
      return <MeetingDetails meeting={meeting} headingRef={heading} onSave={(info) => {
        setMeeting(info);
        showPeople();
      }} />;
    case "participant":
      return <ParticipantEditor key={screen.id} existing={screen.existing} headingRef={heading} onBack={showPeople}
        onSave={(draft) => {
          setParticipants((current) => saveDirectParticipant(current, draft, {
            kind: screen.existing ? "edit" : "add",
            id: screen.id,
          }));
          setRecommendation({ kind: "idle" });
          showPeople();
        }}
      />;
    case "people":
      return <PeopleList
        meeting={meeting ?? emptyMeeting}
        participants={participants}
        headingRef={heading}
        onBack={() => setScreen({ kind: "create" })}
        onAdd={() => {
          if (!canAddParticipant(participants)) return;
          nextParticipant.current += 1;
          setScreen({ kind: "participant", id: `direct-${nextParticipant.current}` });
        }}
        onEdit={(existing) => setScreen({ kind: "participant", id: existing.id, existing })}
        onRemove={(id) => {
          setParticipants((current) => removeDirectParticipant(current, id));
          setRecommendation({ kind: "idle" });
          heading.current?.focus();
        }}
        onRecommend={showRecommendation}
      />;
    case "recommendation":
      return <MeetingRecommendations
        meetingName={meeting?.name ?? ""}
        participants={participants}
        state={recommendation}
        onBack={showPeople}
        onRetry={showRecommendation}
      />;
  }
}
