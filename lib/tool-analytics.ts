export const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/** Browsers that ask not to be tracked (Do Not Track or Global Privacy Control) are excluded. */
export function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

type Completion =
  | [tool: "base64", action: "copy"]
  | [tool: "markdown", action: "copy_markdown" | "copy_html" | "export_markdown" | "export_html"]
  | [tool: "video-editor", action: "export_video" | "export_short"]
  | [tool: "video-converter", action: "convert_video"]
  | [tool: "zip", action: "create_archive"];

export function trackToolComplete(...[tool, action]: Completion) {
  if (!GA_ID || optedOut()) return;
  window.gtag?.("event", "tool_complete", {
    ...(tool === "video-editor" && { page_title: "Video Editor · Bench" }),
    tool_id: tool,
    tool_action: action,
    page_location: window.location.origin + window.location.pathname,
    page_referrer: document.referrer.split(/[?#]/, 1)[0],
  });
}
