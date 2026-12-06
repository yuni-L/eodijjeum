import styles from "./page.module.css";

export default function HomePage() {
  return (
    <div className={styles.screen}>
      <header className={styles.top}>
        <span className={styles.brand}>어디쯤</span>
      </header>
      <main className={styles.main}>
        <h1 className={styles.title}>
          약속을
          <br />
          잡아볼까요?
        </h1>
        <p className={styles.lead}>가는 길과 돌아오는 길을 함께 살펴요.</p>
      </main>
    </div>
  );
}
