import type { Metadata } from "next";
import { ReviewScreen } from "@/features/reading/components/review/review-screen";

export const metadata: Metadata = {
  title: "Reading Review",
  description: "Review your IELTS Reading answers, scores and notes.",
  robots: { index: false, follow: false },
};

export default function ReviewPage() {
  return <ReviewScreen />;
}
