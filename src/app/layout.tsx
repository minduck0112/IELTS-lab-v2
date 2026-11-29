import type { Metadata, Viewport } from "next";
import { DM_Sans, Montserrat, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-heading",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  variable: "--font-home-bold",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "IELTS Lab – Computer-Based Reading Practice",
    template: "%s | IELTS Lab",
  },
  description:
    "Upload .doc, .docx, or .pdf IELTS Reading tests and practice in a timed computer-based interface with automatic scoring and local attempt history.",
  applicationName: "IELTS Lab",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${montserrat.variable}`}
    >
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
