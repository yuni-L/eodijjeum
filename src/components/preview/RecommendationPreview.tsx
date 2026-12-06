import Link from "next/link";
import type { ReactNode } from "react";
import { PreviewFrame } from "./PreviewFrame";
import styles from "./RecommendationPreview.module.css";
import {
  type CandidateSummary,
  type HostJourney,
  type RouteSet,
  careItemOptions,
  careParticipantOptions,
  careRequest,
  chungmuroSummary,
  comparedCandidateCount,
  departureLabel,
  eulBaseRoutes,
  eulCareRoutes,
  findJourney,
  meetingName,
  meetingTimeLabel,
  roundTripMinutes,
  summarize,
  wangBaseRoutes,
} from "./recommendation-sample";

export const recommendationScreens = [
  "results",
  "results-wang",
  "results-three",
  "care",
  "detail-eul",
  "detail-wang",
  "detail-care",
  "ai-wait",
  "care-blocked",
  "partial",
  "no-route",
  "unavailable",
] as const;

export type RecommendationScreen = (typeof recommendationScreens)[number];

type Props = {
  screen: RecommendationScreen;
};

const href = (slug: string) => `/preview/${slug}`;

// 두 점 비교의 가로축 끝값(분). 승인 디자인의 점 위치와 같은 비율이다.
const dumbbellAxisMaxMinutes = 180;

const eulBase = summarize(eulBaseRoutes, "가장 공평한 곳");
const eulCare = summarize(eulCareRoutes, "가장 공평 · 배려 경로");
const wangBase = summarize(wangBaseRoutes, "전체 이동이 짧은 곳");

const departureNote = `출발 시각은 ${meetingTimeLabel} 약속에서 예상 이동 시간을 뺀 값이에요. 실제 배차와 막차는 카카오맵에서 확인해 주세요.`;

export function RecommendationPreview({ screen }: Props) {
  switch (screen) {
    case "results":
      return <ResultsScreen selected="eul-base" />;
    case "results-wang":
      return <ResultsScreen selected="wang" />;
    case "care":
      return <ResultsScreen selected="eul-care" />;
    case "ai-wait":
      return <ResultsScreen selected="eul-base" explanationPending />;
    case "results-three":
      return <ThreeCandidatesScreen />;
    case "partial":
      return <PartialScreen />;
    case "detail-eul":
      return (
        <DetailScreen
          routes={eulBaseRoutes}
          backHref={href("results")}
          headerLabel="가장 공평"
        />
      );
    case "detail-wang":
      return (
        <DetailScreen
          routes={wangBaseRoutes}
          backHref={href("results-wang")}
          headerLabel="전체 이동이 짧아요"
        />
      );
    case "detail-care":
      return (
        <DetailScreen
          routes={eulCareRoutes}
          backHref={href("care")}
          headerLabel={`배려 경로 · ${careRequest.participantName} ${careRequest.itemLabel}`}
          careChange
        />
      );
    case "care-blocked":
      return (
        <StatusScreen
          title="기본 추천을 유지했어요"
          description="배려를 적용하면 다른 사람의 이동 부담이 커져요."
          actionHref={href("results")}
          actionLabel="기본 추천 보기"
        />
      );
    case "no-route":
      return (
        <StatusScreen
          title="모두가 갈 수 있는 후보를 찾지 못했어요"
          description="참여자가 선택한 장소를 확인한 뒤 다시 추천해 보세요."
          actionHref={href("people")}
          actionLabel="입력 수정"
        />
      );
    case "unavailable":
      return (
        <StatusScreen
          title="경로를 불러오지 못했어요"
          description="사용량 한도나 일시적인 장애로 지금은 대중교통 조회가 어려워요. 경로가 없거나 입력이 잘못된 건 아니에요. 잠시 뒤 다시 시도해 주세요."
          actionHref={href("loading")}
          actionLabel="다시 시도"
        />
      );
  }
}

type ResultSelection = "eul-base" | "eul-care" | "wang";

function ResultsScreen({
  selected,
  explanationPending = false,
}: {
  selected: ResultSelection;
  explanationPending?: boolean;
}) {
  const eulRoutes = selected === "eul-care" ? eulCareRoutes : eulBaseRoutes;
  const eulSummary = selected === "eul-care" ? eulCare : eulBase;
  const eulHref = selected === "eul-care" ? href("care") : href("results");

  return (
    <PreviewFrame title={meetingName} backHref={href("people")} backLabel="참여자">
      <Masthead
        title="만나기 좋은 곳"
        description={`${comparedCandidateCount}곳을 비교했어요. 이동 시간은 모두 예상이에요.`}
      />
      <Insight selected={selected} />
      <CandidateList
        items={[
          { summary: eulSummary, href: eulHref, current: selected !== "wang" },
          { summary: wangBase, href: href("results-wang"), current: selected === "wang" },
        ]}
      />
      <Dumbbell eulRoutes={eulRoutes} />
      <CareSwitch />
      {selected === "wang" ? (
        <JourneySection
          routes={wangBaseRoutes}
          reasonLabel="추천 이유"
          reason={`전체 이동은 줄지만, 가장 오래 이동하는 사람은 을지로3가역보다 ${wangBase.maxRoundTripMinutes - eulBase.maxRoundTripMinutes}분 더 걸려요.`}
          detailHref={href("detail-wang")}
        />
      ) : (
        <JourneySection
          routes={eulRoutes}
          variantNav
          careChange={selected === "eul-care"}
          reasonLabel={explanationPending ? "계산 근거 · AI 설명 준비 중" : "추천 이유"}
          reason={
            explanationPending
              ? `가장 긴 왕복 ${eulBase.maxRoundTripMinutes}분 · 전체 왕복 ${eulBase.totalRoundTripMinutes}분`
              : selected === "eul-care"
                ? "배려 대상의 환승이 줄고, 다른 두 사람의 경로는 그대로예요."
                : `왕십리역보다 전체 왕복은 ${eulBase.totalRoundTripMinutes - wangBase.totalRoundTripMinutes}분 길어요. 가장 오래 이동하는 사람에게 걸리는 시간을 줄이는 쪽이에요.`
          }
          detailHref={selected === "eul-care" ? href("detail-care") : href("detail-eul")}
        />
      )}
    </PreviewFrame>
  );
}

function Masthead({ title, description }: { title: string; description: string }) {
  return (
    <div className={styles.masthead}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.mastheadText}>{description}</p>
    </div>
  );
}

function Insight({ selected }: { selected: ResultSelection }) {
  const baseCareJourney = findJourney(eulBaseRoutes, careRequest.participantName);
  const careJourney = findJourney(eulCareRoutes, careRequest.participantName);

  let lead: string;
  let emphasis: string;
  let note: string;
  if (selected === "eul-care") {
    lead = "환승 ";
    emphasis = `${baseCareJourney.roundTripTransfers - careJourney.roundTripTransfers}회가 줄어요.`;
    note = `${careRequest.participantName}의 왕복은 ${roundTripMinutes(careJourney) - roundTripMinutes(baseCareJourney)}분, 도보는 ${careJourney.roundTripWalkMeters - baseCareJourney.roundTripWalkMeters}m 늘어요. 다른 사람의 경로는 그대로예요.`;
  } else if (selected === "wang") {
    lead = "전체 왕복이 ";
    emphasis = `${eulBase.totalRoundTripMinutes - wangBase.totalRoundTripMinutes}분 짧아요.`;
    note = "을지로3가역과 비교한 예상 시간이에요.";
  } else {
    lead = "가장 긴 왕복이 ";
    emphasis = `${wangBase.maxRoundTripMinutes - eulBase.maxRoundTripMinutes}분 짧아요.`;
    note = "왕십리역과 비교한 예상 시간이에요.";
  }

  return (
    <section className={styles.insight}>
      <strong className={styles.insightLead}>
        {lead}
        <span className={styles.insightEmphasis}>{emphasis}</span>
      </strong>
      <p className={styles.insightNote}>{note}</p>
    </section>
  );
}

type CandidateItem = {
  summary: CandidateSummary;
  href: string;
  current: boolean;
};

function CandidateList({ items }: { items: readonly CandidateItem[] }) {
  return (
    <section className={styles.candidates} aria-label="후보별 가장 긴 왕복 시간">
      {items.map((item) => (
        <Link
          key={item.summary.candidateName}
          href={item.href}
          className={styles.candidate}
          aria-current={item.current ? "page" : undefined}
        >
          <div className={styles.candidateLine}>
            <div className={styles.candidateName}>
              <strong>{item.summary.candidateName}</strong>
              <small>{item.summary.label}</small>
            </div>
            <span className={styles.candidateNumber}>{item.summary.maxRoundTripMinutes}분</span>
          </div>
          <p className={styles.candidateTotal}>
            전체 왕복 합계 {item.summary.totalRoundTripMinutes}분
          </p>
        </Link>
      ))}
    </section>
  );
}

function Dumbbell({ eulRoutes }: { eulRoutes: RouteSet }) {
  const position = (minutes: number) => `${(minutes / dumbbellAxisMaxMinutes) * 100}%`;

  return (
    <figure className={styles.dumbbell}>
      <figcaption className={styles.dumbbellTitle}>사람마다 달라지는 왕복</figcaption>
      <div className={styles.legend}>
        <span>
          <i className={styles.pin} aria-hidden="true" />
          {eulRoutes.candidateName}
        </span>
        <span>
          <i className={`${styles.pin} ${styles.pinHollow}`} aria-hidden="true" />
          {wangBaseRoutes.candidateName}
        </span>
      </div>
      {eulRoutes.journeys.map((journey) => {
        const eulMinutes = roundTripMinutes(journey);
        const wangMinutes = roundTripMinutes(findJourney(wangBaseRoutes, journey.participantName));
        const low = Math.min(eulMinutes, wangMinutes);
        const gap = Math.abs(eulMinutes - wangMinutes);
        return (
          <div key={journey.participantName} className={styles.rangeRow}>
            <strong>{journey.participantName}</strong>
            <div className={styles.rangeTrack} aria-hidden="true">
              <span className={styles.rangeBetween} style={{ left: position(low), width: position(gap) }} />
              <i className={`${styles.pin} ${styles.marker}`} style={{ left: position(eulMinutes) }} />
              <i
                className={`${styles.pin} ${styles.pinHollow} ${styles.marker}`}
                style={{ left: position(wangMinutes) }}
              />
            </div>
            <span
              className={styles.textPair}
              aria-label={`${eulRoutes.candidateName} ${eulMinutes}분, ${wangBaseRoutes.candidateName} ${wangMinutes}분`}
            >
              {eulMinutes}분 / {wangMinutes}분
            </span>
          </div>
        );
      })}
    </figure>
  );
}

function CareSwitch() {
  return (
    <details className={styles.careSwitch}>
      <summary className={styles.summary}>
        작은 배려{" "}
        <span className={styles.caption}>
          {careRequest.participantName} · {careRequest.itemLabel}
        </span>
      </summary>
      <div className={styles.careFields}>
        <label className={styles.field}>
          참여자
          <select defaultValue={careRequest.participantName}>
            {careParticipantOptions.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          항목
          <select defaultValue={careRequest.itemLabel}>
            {careItemOptions.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      </div>
      <Link href={href("care")} className={`${styles.button} ${styles.textButton}`}>
        배려 경로 보기
      </Link>
    </details>
  );
}

function JourneySection({
  routes,
  variantNav = false,
  careChange = false,
  reasonLabel,
  reason,
  detailHref,
}: {
  routes: RouteSet;
  variantNav?: boolean;
  careChange?: boolean;
  reasonLabel: string;
  reason: string;
  detailHref: string;
}) {
  return (
    <section className={styles.journey}>
      <h2 className={styles.station}>{routes.candidateName} · 자세히 보기</h2>
      {variantNav ? (
        <nav className={styles.variant} aria-label={`${routes.candidateName} 경로`}>
          <Link href={href("results")} aria-current={routes.variant === "base" ? "page" : undefined}>
            기본 경로
          </Link>
          <Link href={href("care")} aria-current={routes.variant === "care" ? "page" : undefined}>
            배려 경로
          </Link>
        </nav>
      ) : null}
      {careChange ? <CareDeltaStrip /> : null}
      <p className={styles.reason}>
        <strong>{reasonLabel}</strong>
        {reason}
      </p>
      <table className={styles.routeTable} aria-label="참여자별 예상 이동">
        <thead>
          <tr>
            <th scope="col">참여자</th>
            <th scope="col">가는 편</th>
            <th scope="col">돌아오는 편</th>
          </tr>
        </thead>
        <tbody>
          {routes.journeys.map((journey) => (
            <tr key={journey.participantName}>
              <th scope="row">
                <i aria-hidden="true" />
                {journey.participantName}
              </th>
              <td>{journey.goMinutes}분</td>
              <td>{journey.backMinutes}분</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className={styles.plainDetails}>
        <summary className={styles.summary}>왕복 환승·도보</summary>
        <table className={styles.routeTable}>
          <thead>
            <tr>
              <th scope="col">참여자</th>
              <th scope="col">환승</th>
              <th scope="col">도보</th>
            </tr>
          </thead>
          <tbody>
            {routes.journeys.map((journey) => (
              <tr key={journey.participantName}>
                <th scope="row">{journey.participantName}</th>
                <td>{journey.roundTripTransfers}회</td>
                <td>{formatMeters(journey.roundTripWalkMeters)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <Link href={detailHref} className={styles.button}>
        경로 자세히 보기
      </Link>
    </section>
  );
}

function careJourneyChange() {
  const before = findJourney(eulBaseRoutes, careRequest.participantName);
  const after = findJourney(eulCareRoutes, careRequest.participantName);
  return { before, after };
}

function CareDeltaStrip() {
  const { before, after } = careJourneyChange();
  return (
    <div className={styles.deltas}>
      <span>
        환승<strong>{before.roundTripTransfers}회 → {after.roundTripTransfers}회</strong>
      </span>
      <span>
        왕복<strong>+{roundTripMinutes(after) - roundTripMinutes(before)}분</strong>
      </span>
      <span>
        도보<strong>+{after.roundTripWalkMeters - before.roundTripWalkMeters}m</strong>
      </span>
    </div>
  );
}

function ThreeCandidatesScreen() {
  return (
    <PreviewFrame title={meetingName} backHref={href("people")} backLabel="참여자">
      <Masthead title="세 곳을 비교해 보세요" description="이동 시간은 모두 예상이에요." />
      <CandidateList
        items={[
          { summary: eulBase, href: href("results"), current: true },
          { summary: wangBase, href: href("results-wang"), current: false },
          { summary: chungmuroSummary, href: "#third-candidate", current: false },
        ]}
      />
      <section id="third-candidate" className={styles.note}>
        <h2 className={styles.sectionTitle}>{chungmuroSummary.candidateName}</h2>
        <p className={styles.caption}>배려 대상의 환승을 줄이는 별도 후보예요.</p>
      </section>
    </PreviewFrame>
  );
}

function PartialScreen() {
  return (
    <PreviewFrame title="부분 결과" backHref={href("people")} backLabel="참여자">
      <Masthead
        title="확인한 곳부터 볼까요?"
        description={`${comparedCandidateCount}곳 중 6곳을 확인했고, 그중 모든 참여자의 경로가 있는 곳은 1곳이에요.`}
      />
      <CandidateList items={[{ summary: eulBase, href: href("results"), current: true }]} />
      <Link href={href("detail-eul")} className={styles.button}>
        {eulBase.candidateName} 경로 보기
      </Link>
    </PreviewFrame>
  );
}

function DetailScreen({
  routes,
  backHref,
  headerLabel,
  careChange: showCareChange = false,
}: {
  routes: RouteSet;
  backHref: string;
  headerLabel: string;
  careChange?: boolean;
}) {
  return (
    <PreviewFrame title={headerLabel} backHref={backHref} backLabel="후보 비교">
      <div className={styles.detailHeading}>
        <h1 className={styles.detailTitle}>{routes.candidateName}</h1>
        <p className={styles.muted}>{departureNote}</p>
      </div>
      {showCareChange ? <CareChangePanel /> : null}
      {routes.journeys.map((journey) => (
        <ParticipantRoute key={journey.participantName} journey={journey} />
      ))}
    </PreviewFrame>
  );
}

function CareChangePanel() {
  const { before, after } = careJourneyChange();
  return (
    <section className={`${styles.panel} ${styles.panelTight}`} aria-label="배려로 달라진 점">
      <strong className={styles.panelTitle}>
        {careRequest.participantName} · 기본 경로와 달라진 점
      </strong>
      <div className={styles.legendGrid}>
        <Metric label="환승" value={`${before.roundTripTransfers}회 → ${after.roundTripTransfers}회`} />
        <Metric label="왕복 시간" value={`${roundTripMinutes(before)} → ${roundTripMinutes(after)}분`} />
        <Metric
          label="도보"
          value={`${formatNumber(before.roundTripWalkMeters)} → ${formatMeters(after.roundTripWalkMeters)}`}
        />
        <Metric label="다른 사람" value="경로 그대로" />
      </div>
    </section>
  );
}

function ParticipantRoute({ journey }: { journey: HostJourney }) {
  const isDirect = journey.source === "direct";
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.sectionTitle}>{journey.participantName}</h2>
        <span className={styles.caption}>{isDirect ? "직접 입력" : "링크 제출"}</span>
      </div>
      {isDirect ? (
        <div className={styles.mapPreview} role="img" aria-label="지도 배치 예시">
          <b>지도 배치 예시</b>
        </div>
      ) : (
        <p className={styles.notice}>링크로 제출한 경로예요. 시간, 환승, 도보 정보만 보여요.</p>
      )}
      <div className={styles.legendGrid}>
        <Metric label="가는 편 예상" value={`${journey.goMinutes}분`} />
        <Metric label="돌아오는 편 예상" value={`${journey.backMinutes}분`} />
        <Metric label="왕복 환승" value={`${journey.roundTripTransfers}회`} />
        <Metric label="왕복 도보" value={formatMeters(journey.roundTripWalkMeters)} />
      </div>
      <p className={styles.caption}>{departureLabel(journey.goMinutes)}쯤 출발 예상이에요.</p>
      {isDirect ? (
        <button type="button" className={`${styles.button} ${styles.disabledButton}`} disabled>
          카카오맵에서 배차·막차 확인
        </button>
      ) : null}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <span className={styles.metric}>
      {label}
      <strong>{value}</strong>
    </span>
  );
}

function StatusScreen({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref: string;
  actionLabel: string;
}) {
  return (
    <PreviewFrame
      title={meetingName}
      footer={
        <Link href={actionHref} className={`${styles.button} ${styles.primaryButton}`}>
          {actionLabel}
        </Link>
      }
    >
      <div className={styles.detailHeading}>
        <h1 className={styles.detailTitle}>{title}</h1>
        <p className={styles.muted}>{description}</p>
      </div>
    </PreviewFrame>
  );
}

function formatNumber(value: number): string {
  return value.toLocaleString("ko-KR");
}

function formatMeters(meters: number): string {
  return `${formatNumber(meters)} m`;
}
