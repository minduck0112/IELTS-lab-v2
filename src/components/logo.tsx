import Link from "next/link";
import { cn } from "@/lib/utils";
import styles from "./logo.module.css";

export function Logo({
  compact = false,
  inverted = false,
  allWhite = false,
  boldFont = false,
}: {
  compact?: boolean;
  inverted?: boolean;
  allWhite?: boolean;
  boldFont?: boolean;
}) {
  return (
    <Link
      href="/"
      className={cn(styles.logo, compact && styles.logoExam)}
      aria-label="MOCK room – Home"
    >
      <span className={cn(styles.text, "logo-text")}>
        <strong
          className={cn(
            styles.wordmark,
            compact && styles.examWordmark,
            boldFont && styles.boldWordmark,
          )}
        >
          <span
            className={cn(
              styles.wordmarkMark,
              allWhite && styles.allWhiteMark,
              compact && styles.blackBorder,
            )}
          >
            MOCK
          </span>
          <span
            className={cn(
              styles.labMark,
              (inverted || allWhite) && styles.labMarkInverted,
            )}
          >
            room
          </span>
        </strong>
      </span>
    </Link>
  );
}
