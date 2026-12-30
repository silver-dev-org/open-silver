import { dropScannerExceptions } from "@/lib/analytics/drop-scanner-exceptions";
import { BOT_CHECKED_PATHS } from "@/roast-me/constants";
import { initBotId } from "botid/client/core";
import posthog from "posthog-js";

initBotId({
  protect: BOT_CHECKED_PATHS.map((path) => ({ path, method: "POST" })),
});

posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY!, {
  api_host: "/ingest",
  ui_host: "https://us.posthog.com",
  // Include the defaults option as required by PostHog
  defaults: "2025-05-24",
  // Enables capturing unhandled exceptions via Error Tracking
  capture_exceptions: true,
  before_send: dropScannerExceptions,
  // Turn on debug in development mode
  debug: process.env.NODE_ENV === "development",
});

// IMPORTANT: Never combine this approach with other client-side PostHog initialization approaches,
// especially components like a PostHogProvider. instrumentation-client.ts is the correct solution
// for initializing client-side PostHog in Next.js 15.3+ apps.
