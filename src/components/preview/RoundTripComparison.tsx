import styles from "./RecommendationPreview.module.css";

type Row = {
  id: string;
  name: string;
  firstSeconds: number;
  secondSeconds: number;
};

function minutes(seconds: number) {
  return seconds > 0 && seconds < 60 ? "1분 미만" : `${Math.round(seconds / 60)}분`;
}

export function RoundTripComparison({ candidates, rows, maxSeconds = 0 }: {
  candidates: [string, string];
  rows: readonly Row[];
  maxSeconds?: number;
}) {
  const limit = Math.max(60, maxSeconds, ...rows.flatMap(({ firstSeconds, secondSeconds }) => [firstSeconds, secondSeconds]));
  const position = (seconds: number) => `${seconds / limit * 100}%`;
  return (
    <figure className={styles.dumbbell}>
      <figcaption className={styles.dumbbellTitle}>사람마다 달라지는 왕복</figcaption>
      <div className={styles.legend} aria-hidden="true">
        <span><i className={styles.pin} />{candidates[0]}</span>
        <span><i className={`${styles.pin} ${styles.pinHollow}`} />{candidates[1]}</span>
      </div>
      {rows.map(({ id, name, firstSeconds, secondSeconds }) => (
        <div key={id} className={styles.rangeRow}>
          <strong>{name}</strong>
          <div className={styles.rangeTrack} aria-hidden="true">
            <span className={styles.rangeBetween} style={{
              left: position(Math.min(firstSeconds, secondSeconds)),
              width: position(Math.abs(firstSeconds - secondSeconds)),
            }} />
            <i className={`${styles.pin} ${styles.marker}`} style={{ left: position(firstSeconds) }} />
            <i className={`${styles.pin} ${styles.pinHollow} ${styles.marker}`} style={{ left: position(secondSeconds) }} />
          </div>
          <span className={styles.textPair}>
            <span aria-hidden="true">{minutes(firstSeconds)} / {minutes(secondSeconds)}</span>
            <span className={styles.srOnly}>{candidates[0]} {minutes(firstSeconds)}, {candidates[1]} {minutes(secondSeconds)}</span>
          </span>
        </div>
      ))}
    </figure>
  );
}
