import { getResend } from "@/lib/resend";
import { FeedbackEmail } from "@/resume-checker/components/feedback-email";
import formidable from "formidable";
import type { NextApiRequest, NextApiResponse } from "next";
import fs from "node:fs";
import { createRouteLog } from "@/lib/route-log";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { formErrorStatus } from "@/lib/utils";
import { feedbackFieldsSchema } from "@/resume-checker/schemas";
import { fetchRemoteResume } from "@/resume-checker/fetch-resume";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const log = createRouteLog("/api/feedback");
  const resend = getResend();
  if (!resend) {
    log.misconfigured("RESEND_KEY");
    res.status(503).send({ message: "Email service is not configured" });
    return;
  }

  try {
    if (req.method !== "POST") {
      log.info("method_not_allowed");
      res.status(405).send({ message: "Method Not Allowed" });
      return;
    }

    const form = formidable({ maxFileSize: MAX_UPLOAD_BYTES });
    const [fields, files] = await form.parse(req);

    const parsed = feedbackFieldsSchema.safeParse({
      description: fields.description?.[0],
      grade: fields.grade?.[0],
      url: fields.url?.[0] || undefined,
      red_flags: fields.red_flags?.[0],
      yellow_flags: fields.yellow_flags?.[0],
    });
    if (!parsed.success) {
      log.info("invalid_body");
      res.status(400).send({ message: "Revisá los datos del formulario" });
      return;
    }
    const { red_flags, yellow_flags, grade, description, url } = parsed.data;
    const resume = files.resume?.[0];
    let content: string | Buffer | undefined;
    let note: string | undefined;
    if (resume) {
      content = fs.readFileSync(resume.filepath).toString("base64");
    } else if (url) {
      try {
        content = await fetchRemoteResume(url);
      } catch (err) {
        log.info("resume_fetch_failed", { reason: String(err) });
        note = `No se pudo adjuntar el CV desde ${url}`;
      }
    }

    const { error } = await resend.emails.send({
      from: "Resume Checker <feedback@notifications.silver.dev>",
      to: ["engineering@silver.dev"],
      subject: "Resume Checker",
      react: FeedbackEmail({
        yellow_flags,
        red_flags,
        grade,
        description,
        note,
      }),
      attachments: content
        ? [{ content, filename: "resume.pdf" }]
        : undefined,
    });

    if (error) {
      throw new Error(error.message);
    }

    log.info("sent");
    res.status(200).send({ success: true });
  } catch (err) {
    const formStatus = formErrorStatus(err);
    if (formStatus) {
      log.info("invalid_upload", { status: formStatus });
      res.status(formStatus).send({ message: "Revisá los datos del formulario" });
      return;
    }
    log.unexpected(err);
    res.status(500).send({
      message: "Tuvimos un error inesperado al enviar tu mail, probá una vez más",
    });
  }
}

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: false,
  },
};
