import styles from "./BrandMark.module.css";

type BrandMarkProps = {
  inverse?: boolean;
  compact?: boolean;
};

export function BrandMark({ inverse = false, compact = false }: BrandMarkProps) {
  return (
    <span
      className={styles.mark}
      data-inverse={inverse || undefined}
      data-compact={compact || undefined}
      aria-label="CoverKind Proof"
    >
      <span className={styles.word}>coverkind</span>
      <span className={styles.proof}>proof</span>
      <span className={styles.dot} aria-hidden="true" />
    </span>
  );
}
