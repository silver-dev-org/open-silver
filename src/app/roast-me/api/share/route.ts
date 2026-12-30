import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import type { ShareResponse, RoastMetadata } from "@/roast-me/types";
import { shareRequestSchema } from "@/roast-me/schemas";
import { getPostHogClient } from "@/lib/posthog-server";
import { createRouteLog } from "@/lib/route-log";
import { refuseBot } from "@/lib/bot-check";

export async function POST(req: NextRequest) {
  const log = createRouteLog("/roast-me/api/share");
  const refusal = await refuseBot(log);
  if (refusal) return refusal;
  const parsed = shareRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    log.warn("invalid_request");
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const { snapshot, analysis, isUnhinged } = parsed.data;

  try {

    const id = crypto.randomUUID();

    const base64Data = snapshot.slice(snapshot.indexOf(",") + 1);
    const buffer = Buffer.from(base64Data, "base64");

    const snapshotBlob = await put(`roast-me/${id}/snapshot.jpg`, buffer, {
      access: "public",
      contentType: "image/jpeg",
    });

    const metadata: RoastMetadata = {
      snapshotUrl: snapshotBlob.url,
      analysis,
      isUnhinged,
      createdAt: new Date().toISOString(),
    };

    await put(`roast-me/${id}/metadata.json`, JSON.stringify(metadata), {
      access: "public",
      contentType: "application/json",
    });

    const posthog = getPostHogClient();
    posthog.capture({
      distinctId: "anonymous",
      event: "roast_me_api_share_created",
      properties: {
        mode: isUnhinged ? "unhinged" : "standard",
        roast_id: id,
        score: analysis.score,
        green_flags_count: analysis.flags.green.length,
        yellow_flags_count: analysis.flags.yellow.length,
        red_flags_count: analysis.flags.red.length,
      },
    });

    log.info("shared", { roastId: id });
    return NextResponse.json({ id } satisfies ShareResponse);
  } catch (error) {
    log.unexpected(error);
    return NextResponse.json(
      { error: "Failed to save roast" },
      { status: 500 }
    );
  }
}
