import { checkBotId } from "botid/server";
import { NextResponse } from "next/server";
import { describeError, type RouteLog } from "./route-log";

export async function refuseBot(log: RouteLog) {
  try {
    const { isBot } = await checkBotId();
    if (!isBot) return;
  } catch (error) {
    log.warn("bot_check_failed", { error: describeError(error) });
    return;
  }
  log.warn("not_a_browser");
  return NextResponse.json({ error: "Request not allowed" }, { status: 403 });
}
