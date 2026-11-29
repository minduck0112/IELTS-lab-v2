import { Suspense } from "react";
import type { Metadata } from "next";
import { UploadScreen } from "@/features/reading/components/upload/upload-screen";

export const metadata: Metadata = {
  title: "Practice",
};

export default function PracticePage() {
  return (
    <Suspense fallback={null}>
      <UploadScreen />
    </Suspense>
  );
}
