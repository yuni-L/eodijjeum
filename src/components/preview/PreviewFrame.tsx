import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./PreviewFrame.module.css";

type Props = {
  title?: string;
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  footer?: ReactNode;
  compact?: boolean;
  children: ReactNode;
};

export function PreviewFrame({
  title,
  backHref,
  onBack,
  backLabel,
  footer,
  compact,
  children,
}: Props) {
  return (
    <div className={styles.screen}>
      <header className={styles.top}>
        {onBack ? (
          <button className={styles.back} type="button" onClick={onBack}>
            <span aria-hidden="true">‹</span>
            {backLabel ?? "뒤로"}
          </button>
        ) : backHref ? (
          <Link className={styles.back} href={backHref}>
            <span aria-hidden="true">‹</span>
            {backLabel ?? "뒤로"}
          </Link>
        ) : (
          <Link className={styles.brand} href="/">
            어디쯤
          </Link>
        )}
        {title && <span>{title}</span>}
      </header>
      <main className={compact ? styles.compact : styles.main}>{children}</main>
      {footer && <footer className={styles.footer}>{footer}</footer>}
    </div>
  );
}
