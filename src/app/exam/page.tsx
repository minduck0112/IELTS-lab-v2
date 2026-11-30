import type { Metadata } from "next";
import { ExamScreen } from "@/features/reading/components/exam/exam-screen";

export const metadata: Metadata = {
  title: "Reading Exam",
  description: "Timed computer-based IELTS Reading exam session.",
  robots: { index: false, follow: false },
};

export default function ExamPage() {
  return <ExamScreen />;
}
