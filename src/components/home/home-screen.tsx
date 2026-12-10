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
            src="/assets/hero-nyc-street.webp"
            alt="Historic New York street with brick facades and traffic lights at dusk"
            fill
            priority
            sizes="100vw"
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
                <Link href="/practice?skill=reading" className={styles.startBox}>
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
