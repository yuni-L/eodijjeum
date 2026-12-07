import { useState } from "react";
import type { FormEvent, Ref } from "react";
import { PlacePicker } from "@/components/journey/PlacePicker";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import { canSaveParticipant, participantToDraft } from "@/shared/meeting";
import type { DirectParticipant, ParticipantDraft } from "@/shared/meeting";
import { travelModeLabel } from "@/shared/journey";
import base from "@/components/preview/HostPreview.module.css";

export function ParticipantEditor({ existing, headingRef, onBack, onSave, guest, busy, description, message }: {
  existing?: DirectParticipant;
  headingRef: Ref<HTMLHeadingElement>;
  onBack?: () => void;
  guest?: boolean;
  busy?: boolean;
  description?: string;
  message?: string;
  onSave: (draft: ParticipantDraft) => void;
}) {
  const [draft, setDraft] = useState<ParticipantDraft>(() => existing
    ? participantToDraft(existing)
    : { name: "", origin: null, returnTo: null, sameReturn: true });
  const ready = canSaveParticipant(draft) && !busy;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) onSave(draft);
  }

  return (
    <PreviewFrame title={guest ? "모임 참여" : "참여자"} onBack={onBack} backLabel="참여자 목록" compact footer={(
      <button className={base.primary} form="participant-details" type="submit" disabled={!ready}>
        {guest ? "이동 정보 제출" : "참여자 저장"}
      </button>
    )}>
      <div className={base.headingGroup}>
        <h1 ref={headingRef} tabIndex={-1} className={base.heading}>
          {guest ? "어디에서 출발해요?" : existing ? "참여자 정보 수정" : "참여자 정보 입력"}
        </h1>
        {description && <p>{description}</p>}
      </div>
      <div className={base.fields}>
        <form id="participant-details" onSubmit={submit}>
          <label className={base.field}>
            <span>표시 이름</span>
            <input
              name="name"
              placeholder="이름 또는 별명"
              value={draft.name}
              onChange={(event) => {
                const name = event.currentTarget.value;
                setDraft((current) => ({ ...current, name }));
              }}
              required
            />
          </label>
        </form>
        <fieldset className={base.transport} disabled={busy}>
          <legend>이동 수단</legend>
          <div>
            {(["transit", "driving"] as const).map((travelMode) => (
              <label key={travelMode}>
                <input type="radio" name="travel-mode" value={travelMode}
                  checked={(draft.travelMode ?? "transit") === travelMode}
                  onChange={() => setDraft((current) => ({ ...current, travelMode }))} />
                {travelModeLabel(travelMode)}
              </label>
            ))}
          </div>
        </fieldset>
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
      {message && <p className={base.caption} role="alert">{message}</p>}
      {guest && <p className={base.notice}>장소 추천에 필요한 위치만 받아요. 정확한 출발지와 귀가지는 주최자에게도 표시되지 않아요. 링크가 만료되면 제출 정보가 삭제돼요.</p>}
    </PreviewFrame>
  );
}
