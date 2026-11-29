import Image from "next/image";
import Link from "next/link";
import { MoveRight } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import styles from "./home.module.css";

export function HomeScreen() {
  return (
    <div className={styles.pageRoot}>
      <SiteHeader active="home" />

      <main className={styles.main}>
        <section className={styles.hero} aria-label="Introduction">
          <Image
            src="/assets/aistudio/Thi_t_k__ch_a_c__t_n_a3956bcf.png"
            alt="Historic New York street looking toward the Flatiron Building and classic brick and stone facades"
            fill
            priority
            sizes="100vw"
            referrerPolicy="no-referrer"
            className={styles.heroImage}
          />
          <div className={styles.heroScrim} aria-hidden="true" />

          <div className={`page-shell ${styles.heroInner}`}>
            <div className={styles.heroCard}>
              <h1>
                <span>Practice IELTS</span>
                <span>like test day</span>
              </h1>

              <div className={styles.actionRow}>
                <Link href="/practice" className={styles.startBox}>
                  <span>Start Practicing</span>
                  <MoveRight
                    size={26}
                    strokeWidth={2.2}
                    className={styles.startArrow}
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
