import formidable from "formidable";
import type { NextApiRequest, NextApiResponse } from "next";
import fs from "node:fs";
import { renderToBuffer } from "@react-pdf/renderer";
import { InvoicePDF } from "@/app/invoice-generator/components/InvoicePDF";
import { InvoiceEmail } from "@/app/invoice-generator/components/InvoiceEmail";
import { getResend } from "@/lib/resend";
import { createRouteLog } from "@/lib/route-log";
import * as z from "zod";
import { invoiceSubmissionSchema } from "@/app/invoice-generator/schemas";
import { MAX_COURSE_INVOICE_BYTES } from "@/app/invoice-generator/constants";

function parseJson(value?: string) {
  try {
    return value ? (JSON.parse(value) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const log = createRouteLog("/api/submit-invoice");
  const resend = getResend();
  if (!resend) {
    log.misconfigured("RESEND_KEY");
    res.status(503).send({ message: "Email service is not configured" });
    return;
  }

  try {
    if (req.method !== "POST") {
      log.info("not_found");
      res.status(404).send({ message: "Not Found" });
      return;
    }

    const form = formidable({
      maxFiles: 1,
      maxFileSize: MAX_COURSE_INVOICE_BYTES,
    });
    const upload = await form.parse(req).catch((err: { httpCode?: number }) => {
      if (err.httpCode) return null;
      throw err;
    });
    if (!upload) {
      log.info("invalid_upload");
      res.status(400).send({ message: "Check the course invoice file" });
      return;
    }
    const [fields, files] = upload;
    const submitterEmail = fields.submitterEmail?.[0]?.trim();

    if (submitterEmail && !z.email().safeParse(submitterEmail).success) {
      res.status(400).send({ message: "Enter a valid email address" });
      return;
    }

    const parsed = invoiceSubmissionSchema.safeParse({
      ...(parseJson(fields.invoiceData?.[0]) as object),
      invoiceType: fields.invoiceType?.[0] || "interviewers",
    });
    const silveredFile = files.silveredInvoiceFile?.[0];
    const isValidFile =
      !silveredFile ||
      (silveredFile.mimetype === "application/pdf" &&
        silveredFile.size <= MAX_COURSE_INVOICE_BYTES);

    if (!parsed.success || !isValidFile) {
      log.info("invalid_body");
      res.status(400).send({ message: "Check the invoice details" });
      return;
    }

    const invoiceData = parsed.data;
    const { invoiceType } = invoiceData;

    let attachments: Array<{
      content?: string;
      path?: string;
      filename: string;
    }> = [];

    const pdfBuffer = await renderToBuffer(
      InvoicePDF({
        data: {
          invoiceNumber: invoiceData.invoiceNumber,
          invoiceName: invoiceData.invoiceName,
          invoiceSubtitle: invoiceData.invoiceSubtitle,
          billingName: invoiceData.billingName,
          billingAddress: invoiceData.billingAddress,
          bankName: invoiceData.bankName,
          bankAddress: invoiceData.bankAddress,
          accountNumber: invoiceData.accountNumber,
          routingNumber: invoiceData.routingNumber,
          items: invoiceData.items || [],
          dueDate: invoiceData.dueDate,
          invoiceType: invoiceType,
          silveredAmount: invoiceData.silveredAmount,
          silveredCourse: invoiceData.silveredCourse,
        },
      }),
    );

    attachments.push({
      content: pdfBuffer.toString("base64"),
      filename: `invoice_${invoiceData.invoiceNumber}.pdf`,
    });

    if (invoiceType === "silvered" && silveredFile) {
      attachments.push({
        content: fs.readFileSync(silveredFile.filepath).toString("base64"),
        filename: silveredFile.originalFilename || "course_invoice.pdf",
      });
    }

    const emailSubject =
      invoiceType === "interviewers"
        ? `Invoice #${invoiceData.invoiceNumber} - ${invoiceData.billingName}`
        : `SilverEd Course Invoice - ${invoiceData.silveredCourse}`;

    const { error } = await resend.emails.send({
      from: "Invoice Generator <invoices@notifications.silver.dev>",
      to: ["silver-dev@ap.mercury.com"],
      cc: submitterEmail ? [submitterEmail] : undefined,
      subject: emailSubject,
      react: InvoiceEmail({
        invoiceNumber: invoiceData.invoiceNumber,
        invoiceType: invoiceType,
        billingName: invoiceData.billingName,
        billingAddress: invoiceData.billingAddress,
        bankName: invoiceData.bankName,
        bankAddress: invoiceData.bankAddress,
        accountNumber: invoiceData.accountNumber,
        routingNumber: invoiceData.routingNumber,
        silveredCourse: invoiceData.silveredCourse,
        silveredAmount: invoiceData.silveredAmount,
      }),
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    if (error) {
      throw new Error(error.message);
    }

    log.info("sent", { invoiceType });
    res.status(200).send({ success: true });
  } catch (err) {
    log.unexpected(err);
    res.status(500).send({
      message: "Error sending invoice email. Please try again.",
    });
  }
}

export const config = {
  maxDuration: 30,
  api: {
    bodyParser: false,
  },
};
