import type { Metadata } from "next";
import { HistoryScreen } from "@/features/reading/components/history/history-screen";

export const metadata: Metadata = {
  title: "Attempt History",
  description: "Your locally stored IELTS Reading practice history and scores.",
  robots: { index: false, follow: false },
};

export default function HistoryPage() {
  return <HistoryScreen />;
}
