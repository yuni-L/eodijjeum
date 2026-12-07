"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { PreviewFrame } from "./PreviewFrame";
import styles from "./HostPreview.module.css";

export const hostScreens = [
  "create", "people", "direct", "share", "loading", "join-empty", "join",
  "submitted", "expired", "full", "too-few", "new-data",
] as const;

type HostScreen = (typeof hostScreens)[number];

const participants = [
  { name: "유니", summary: "송파역 · 같은 곳으로 귀가", editable: true },
  { name: "재영", summary: "군포역 · 같은 곳으로 귀가", editable: true },
  { name: "다연", summary: "링크 제출 완료 · 위치 비공개", editable: false },
];

const statusScreens = {
  expired: {
    heading: "참여 링크가 만료됐어요",
    body: "이 모임에 입력된 정보는 삭제됐어요. 더 참여해야 한다면 주최자에게 알려 주세요.",
  },
  full: {
    heading: "참여 인원이 찼어요",
    body: "이 모임에는 최대 6명이 참여할 수 있어요. 지금은 정보를 제출할 수 없으니 주최자에게 알려 주세요.",
  },
  "too-few": {
    heading: "아직 추천을 시작할 수 없어요",
    body: "이동 장소가 정해진 참여자가 2명 이상 필요해요.",
    href: "people",
    action: "참여자 확인",
  },
  "new-data": {
    heading: "참여자 목록이 바뀌었어요",
    body: "지금 참여자 기준으로 결과를 다시 계산할 수 있어요.",
    href: "loading",
    action: "다시 추천",
  },
} as const;

type StatusScreen = keyof typeof statusScreens;

function Heading({ children, description, large }: {
  children: ReactNode;
  description?: string;
  large?: boolean;
}) {
  return (
    <div className={styles.headingGroup}>
      <h1 className={large ? styles.editorial : styles.heading}>{children}</h1>
      {description && <p>{description}</p>}
    </div>
  );
}

function Action({ href, children, quiet }: { href: string; children: ReactNode; quiet?: boolean }) {
  return (
    <Link href={`/preview/${href}`} className={quiet ? styles.textAction : styles.primary}>
      {children}
    </Link>
  );
}

function CreateMeeting({ journeyHref }: { journeyHref?: string }) {
  const router = useRouter();

  function continueToPeople(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push("/preview/people");
  }

  return (
    <PreviewFrame
      title="새 모임"
      compact
      footer={<button className={styles.primary} form="preview-meeting" type="submit">모임 만들기</button>}
    >
      <Heading large description="가는 길과 돌아오는 길을 함께 살펴요.">약속을<br />잡아볼까요?</Heading>
      <form id="preview-meeting" className={styles.ticket} aria-label="모임 정보" onSubmit={continueToPeople}>
        <label className={styles.ticketName}>
          <span>모임 이름 <em>선택</em></span>
          <input name="name" placeholder="예: 토요일 저녁" />
        </label>
        <div className={styles.ticketRow}>
          <label>
            <span>날짜 <em>선택</em></span>
            <input name="date" placeholder="날짜 선택" />
          </label>
          <label>
            <span>시간 <em>선택</em></span>
            <input name="time" placeholder="시간 선택" />
          </label>
        </div>
      </form>
      <p className={styles.caption}>시간을 정해두면 예상 출발 시각을 볼 수 있어요.</p>
      {journeyHref && <Link href={journeyHref} className={styles.textAction}>오가는 길 조회</Link>}
    </PreviewFrame>
  );
}

function ShareStrip({ copied }: { copied?: boolean }) {
  const router = useRouter();
  const [copyFailed, setCopyFailed] = useState(false);

  async function copyLink() {
    const url = new URL("/preview/join-empty", window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      if (!copied) router.push("/preview/share");
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <section className={styles.shareStrip} aria-label="각자 입력할 링크">
      <div className={styles.stack}>
        <h2>각자 입력할 링크</h2>
        <p className={styles.caption}>
          {copied ? "참여자는 자기 이동 정보만 제출해요." : "정확한 위치는 제출자만 확인할 수 있어요."}
        </p>
      </div>
      <button className={styles.outline} type="button" onClick={copyLink}>링크 복사</button>
      {copyFailed && <Link className={styles.textAction} href="/preview/join-empty">참여 링크 열기</Link>}
    </section>
  );
}

function People() {
  return (
    <PreviewFrame title="참여자" backHref="/" backLabel="모임" compact footer={<Action href="loading">추천 보기</Action>}>
      <Heading description="정류장 · 9월 12일 오후 2:00">
        누가 오나요? <small className={styles.count}>3명</small>
      </Heading>
      <section className={styles.roster} aria-label="참여자 목록">
        <ul>
          {participants.map(({ name, summary, editable }) => (
            <li key={name}>
              <div className={styles.person}>
                <strong>{name}</strong>
                <span>{summary}</span>
              </div>
              {editable && <Link href="/preview/direct" aria-label={`${name} 수정`}>수정</Link>}
              <Link href="/preview/new-data" aria-label={`${name} 삭제`}>삭제</Link>
            </li>
          ))}
        </ul>
        <nav className={styles.peopleActions} aria-label="참여자 관리">
          <Link href="/preview/direct">＋ 직접 추가</Link>
          <Link className={styles.refresh} href="/preview/new-data">제출 현황 새로고침</Link>
        </nav>
      </section>
      <ShareStrip />
    </PreviewFrame>
  );
}

function ParticipantForm({ screen }: { screen: "direct" | "join" | "join-empty" }) {
  const router = useRouter();
  const host = screen === "direct";
  const [name, setName] = useState(screen === "join" ? "다연" : "");
  const [origin, setOrigin] = useState(host ? "군포" : screen === "join" ? "이천터미널" : "");
  const [chosenOrigin, setChosenOrigin] = useState(host ? "군포역" : screen === "join" ? "이천터미널" : "");
  const [sameReturn, setSameReturn] = useState(true);
  const [destination, setDestination] = useState("");
  const [chosenReturn, setChosenReturn] = useState("");
  const suggestions = host ? ["군포역", "군포시청"] : ["이천터미널", "이천역"];
  const returnSuggestions = ["판교역", "군포역"].filter((place) => place.includes(destination.trim()));
  const ready = Boolean(name.trim() && chosenOrigin && (sameReturn || chosenReturn));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready) router.push(host ? "/preview/people" : "/preview/submitted");
  }

  return (
    <PreviewFrame
      title="정류장"
      backHref={host ? "/preview/people" : undefined}
      backLabel="참여자"
      compact
      footer={(
        <button className={styles.primary} form="preview-participant" type="submit" disabled={!ready}>
          {host ? "참여자 저장" : "이동 정보 제출"}
        </button>
      )}
    >
      <Heading description={host ? undefined : "정류장 · 9월 12일 오후 2:00"}>
        {host ? "참여자 정보 입력" : "어디에서 출발해요?"}
      </Heading>
      <form id="preview-participant" className={styles.fields} onSubmit={submit}>
        <label className={styles.field}>
          <span>표시 이름</span>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="예: 다연" />
        </label>
        <label className={styles.field}>
          <span>출발지</span>
          <input
            value={origin}
            onChange={(event) => {
              setOrigin(event.target.value);
              setChosenOrigin("");
            }}
            placeholder="역, 주소 또는 장소 검색"
          />
        </label>
        {origin.trim() && (
          <ul className={styles.suggestions} aria-label="출발지 검색 결과">
            {suggestions.map((suggestion) => (
              <li key={suggestion}>
                <button
                  type="button"
                  aria-pressed={chosenOrigin === suggestion}
                  onClick={() => {
                    setOrigin(suggestion);
                    setChosenOrigin(suggestion);
                  }}
                >
                  <strong>{suggestion}</strong>
                  <span>{chosenOrigin === suggestion ? "선택됨 ✓" : "검색 결과"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <fieldset className={styles.returnField}>
          <legend>모임 뒤 돌아갈 곳</legend>
          <label className={styles.checkbox}>
            <input type="checkbox" checked={sameReturn} onChange={(event) => setSameReturn(event.target.checked)} />
            출발지와 같아요
          </label>
          {!sameReturn && (
            <div className={styles.stack}>
              <label className={styles.field}>
                <span>다른 곳으로 돌아가요</span>
                <input
                  value={destination}
                  onChange={(event) => {
                    setDestination(event.target.value);
                    setChosenReturn("");
                  }}
                  placeholder="역, 주소 또는 장소 검색"
                />
              </label>
              {destination.trim() && returnSuggestions.length > 0 && (
                <ul className={styles.suggestions} aria-label="귀가 장소 검색 결과">
                  {returnSuggestions.map((suggestion) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        aria-pressed={chosenReturn === suggestion}
                        onClick={() => {
                          setDestination(suggestion);
                          setChosenReturn(suggestion);
                        }}
                      >
                        <strong>{suggestion}</strong>
                        <span>{chosenReturn === suggestion ? "선택됨 ✓" : "검색 결과"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </fieldset>
      </form>
      {!host && (
        <p className={styles.notice}>
          장소 추천에 필요한 위치만 받아요. 정확한 위치는 주최자에게도 표시되지 않으며, 링크가 만료되면 제출 정보가 삭제돼요.
        </p>
      )}
    </PreviewFrame>
  );
}

function Status({ screen }: { screen: StatusScreen }) {
  const status = statusScreens[screen];
  return (
    <PreviewFrame
      title="정류장"
      footer={"href" in status ? <Action href={status.href}>{status.action}</Action> : undefined}
    >
      <Heading description={status.body}>{status.heading}</Heading>
    </PreviewFrame>
  );
}

export function HostPreview({ screen, journeyHref }: { screen: HostScreen; journeyHref?: string }) {
  switch (screen) {
    case "create":
      return <CreateMeeting journeyHref={journeyHref} />;
    case "people":
      return <People />;
    case "direct":
    case "join-empty":
    case "join":
      return <ParticipantForm screen={screen} />;
    case "share":
      return (
        <PreviewFrame title="정류장" backHref="/preview/people" backLabel="참여자" compact footer={<Action href="people">참여자 목록으로</Action>}>
          <Heading description="친구에게 링크를 보내면 각자 이동 정보를 제출할 수 있어요.">
            참여 링크가<br />복사됐어요
          </Heading>
          <ShareStrip copied />
        </PreviewFrame>
      );
    case "submitted":
      return (
        <PreviewFrame title="정류장" compact>
          <span className={styles.stamp} aria-hidden="true">✓</span>
          <Heading description="추천 결과는 모임 주최자가 알려 드려요.">이동 정보를 보냈어요</Heading>
        </PreviewFrame>
      );
    case "loading":
      return (
        <PreviewFrame title="참여자 3명" backHref="/preview/people" backLabel="참여자" footer={<Action href="results" quiet>결과 보기</Action>}>
          <Heading>오가는 길을<br />살펴보고 있어요</Heading>
          <div className={styles.stack}>
            <div className={styles.progress} role="progressbar" aria-label="후보 확인" aria-valuenow={5} aria-valuemax={8}>
              <span />
            </div>
            <p className={styles.caption}>후보 8곳 중 5곳 확인</p>
          </div>
        </PreviewFrame>
      );
    default:
      return <Status screen={screen} />;
  }
}
