import Link from "next/link";
import { PreviewFrame } from "@/components/preview/PreviewFrame";
import { hostLabels, recommendationLabels } from "./screens";
import type { HostScreen, RecommendationScreen } from "./screens";
import styles from "./page.module.css";

const groups = [
  { label: "주최자 흐름", screens: ["create", "people", "direct", "share", "loading", "too-few", "new-data"] },
  { label: "링크 참여 흐름", screens: ["join-empty", "join", "submitted", "expired", "full"] },
  { label: "추천과 경로", screens: [
    "results", "results-wang", "results-three", "care", "detail-eul", "detail-wang", "detail-care",
    "ai-wait", "care-blocked", "partial", "no-route", "unavailable",
  ] },
] satisfies { label: string; screens: (HostScreen | RecommendationScreen)[] }[];

const labels = { ...hostLabels, ...recommendationLabels };

export default function PreviewIndexPage() {
  return (
    <PreviewFrame title="UI 디자인" backHref="/" backLabel="어디쯤">
      <div className={styles.intro}>
        <h1>화면별 시안</h1>
        <a href="https://claude.ai/artifact/SzpNHi3aLnGFKnZ7QpKvkT">승인된 디자인 v31 ↗</a>
      </div>
      {groups.map(({ label, screens }) => (
        <section className={styles.group} key={label}>
          <h2>{label}</h2>
          <ul>
            {screens.map((screen) => (
              <li key={screen}>
                <Link href={`/preview/${screen}`}>{labels[screen]}<span aria-hidden="true">›</span></Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </PreviewFrame>
  );
}
