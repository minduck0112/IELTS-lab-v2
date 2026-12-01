function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }

  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();
export const SITE_NAME = "Mock Room";
export const SITE_TITLE = "Mock Room – Computer-Based IELTS Reading Practice";
export const SITE_DESCRIPTION =
  "Free, private IELTS Reading practice in a computer-based exam interface. Upload .doc, .docx or .pdf tests with automatic parsing, timing, scoring and local attempt history.";
