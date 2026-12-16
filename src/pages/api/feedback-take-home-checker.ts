import { getResend } from "@/lib/resend";
import { escapeHtml } from "@/lib/utils";
import { feedbackRequestSchema } from "@/takehome-checker/schemas";
import { codebaseToString } from "@/takehome-checker/utils";
import type { NextApiRequest, NextApiResponse } from "next";
import { createRouteLog } from "@/lib/route-log";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const log = createRouteLog("/api/feedback-take-home-checker");
  const resend = getResend();
  if (!resend) {
    log.misconfigured("RESEND_KEY");
    res.status(503).send({ message: "Email service is not configured" });
    return;
  }

  if (req.method !== "POST") {
    log.info("method_not_allowed");
    res.status(405).send({ success: false });
    return;
  }

  const parsed = feedbackRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    log.info("invalid_body");
    res.status(400).send({ success: false });
    return;
  }

  try {
    const { description, takeHome, analysis } = parsed.data;
    const html = `<h1>Descripción</h1>
<p>${escapeHtml(description)}</p>

<h1>Contenido</h1>

<h2>Análisis</h2>
<pre>${escapeHtml(JSON.stringify(analysis, null, 2))}</pre>

<h2>Take-home</h2>

<h3>README</h3>
<pre>${escapeHtml(takeHome.docs ?? "")}</pre>

<h3>Codebase</h3>
<pre>${escapeHtml(codebaseToString(takeHome.code))}</pre>
`;

    const { error } = await resend.emails.send({
      from: "Take-home Checker <feedback@notifications.silver.dev>",
      to: ["engineering@silver.dev"],
      subject: "User feedback",
      html,
    });

    if (error) {
      throw new Error(error.message);
    }

    log.info("sent");
    res.status(200).send({ success: true });
  } catch (err) {
    log.unexpected(err);
    res.status(500).send({ success: false });
  }
}
