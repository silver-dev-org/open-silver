import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import { renderToBuffer } from "@react-pdf/renderer";
import { getResend } from "@/lib/resend";
import handler from "@/pages/api/submit-invoice";

vi.mock("formidable", () => ({ default: vi.fn() }));
vi.mock("@react-pdf/renderer", () => ({ renderToBuffer: vi.fn() }));
vi.mock("@/app/invoice-generator/components/InvoicePDF", () => ({
  InvoicePDF: vi.fn(),
}));
vi.mock("@/app/invoice-generator/components/InvoiceEmail", () => ({
  InvoiceEmail: vi.fn(),
}));
vi.mock("@/lib/resend", () => ({ getResend: vi.fn() }));
vi.mock("@/lib/route-log", () => ({
  createRouteLog: () => ({
    info: vi.fn(),
    misconfigured: vi.fn(),
    unexpected: vi.fn(),
  }),
}));

const send = vi.fn();
const parse = vi.fn();

const invoiceData = {
  invoiceNumber: "123",
  invoiceName: "Ada",
  invoiceSubtitle: "Interviews",
  billingName: "Silver",
  billingAddress: "Main St 1",
  bankName: "Bank",
  accountNumber: "1",
  routingNumber: "2",
  items: [],
  dueDate: "2026-12-01",
  silveredCourse: "Course",
  silveredAmount: "100",
};

async function submit(
  submitterEmail?: string,
  invoiceType = "interviewers",
  data: Record<string, unknown> = invoiceData,
  files: Record<string, unknown> = {},
) {
  parse.mockResolvedValue([
    {
      invoiceType: [invoiceType],
      invoiceData: [JSON.stringify(data)],
      ...(submitterEmail === undefined
        ? {}
        : { submitterEmail: [submitterEmail] }),
    },
    files,
  ]);
  const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
  await handler(
    { method: "POST" } as NextApiRequest,
    res as unknown as NextApiResponse,
  );
  return res;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(formidable).mockReturnValue({ parse } as never);
  vi.mocked(getResend).mockReturnValue({ emails: { send } } as never);
  vi.mocked(renderToBuffer).mockResolvedValue(Buffer.from("invoice PDF"));
  send.mockResolvedValue({ error: null });
});

describe("invoice submitter CC", () => {
  it.each(["interviewers", "silvered"])(
    "copies the submitter on %s invoices",
    async (invoiceType) => {
      const res = await submit("  submitter@example.com  ", invoiceType);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: ["silver-dev@ap.mercury.com"],
          cc: ["submitter@example.com"],
          attachments: [
            {
              content: Buffer.from("invoice PDF").toString("base64"),
              filename: "invoice_123.pdf",
            },
          ],
        }),
      );
    },
  );

  it.each([undefined, "", "   "])(
    "preserves submissions without a CC email (%s)",
    async (email) => {
      const res = await submit(email);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ cc: undefined }),
      );
    },
  );

  it.each(["invalid", "a@example.com,b@example.com"])(
    "rejects invalid or multiple addresses (%s)",
    async (email) => {
      const res = await submit(email);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(send).not.toHaveBeenCalled();
      expect(renderToBuffer).not.toHaveBeenCalled();
    },
  );
});

describe("invoice validation", () => {
  it.each(["dueDate", "billingName", "invoiceNumber"])(
    "rejects invoice data without %s",
    async (field) => {
      const { [field]: _, ...data } = invoiceData as Record<string, unknown>;
      const res = await submit(undefined, "interviewers", data);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(send).not.toHaveBeenCalled();
      expect(renderToBuffer).not.toHaveBeenCalled();
    },
  );

  it("rejects an unknown invoice type", async () => {
    const res = await submit(undefined, "other");
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects invoice data that is not JSON", async () => {
    parse.mockResolvedValue([
      { invoiceType: ["interviewers"], invoiceData: ["{"] },
      {},
    ]);
    const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler(
      { method: "POST" } as NextApiRequest,
      res as unknown as NextApiResponse,
    );
    expect(res.status).toHaveBeenCalledWith(400);
  });

  it.each([
    ["a file that is not a PDF", { mimetype: "image/png", size: 10 }],
    ["a PDF over the size cap", { mimetype: "application/pdf", size: 6e6 }],
  ])("rejects a course invoice that is %s", async (_, file) => {
    const res = await submit(undefined, "silvered", invoiceData, {
      silveredInvoiceFile: [{ filepath: "/nonexistent", ...file }],
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("invoice hardening", () => {
  it.each([null, ""])("rejects a %s due date", async (dueDate) => {
    const res = await submit(undefined, "interviewers", {
      ...invoiceData,
      dueDate,
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(renderToBuffer).not.toHaveBeenCalled();
  });

  it.each([
    ["billingName", 201],
    ["billingAddress", 2001],
  ])("rejects a %s longer than %i characters", async (field, length) => {
    const res = await submit(undefined, "interviewers", {
      ...invoiceData,
      [field]: "a".repeat(length),
    });
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });

  it("limits the upload size while parsing", async () => {
    await submit();
    expect(formidable).toHaveBeenCalledWith(
      expect.objectContaining({ maxFileSize: 5 * 1024 * 1024 }),
    );
  });

  it("answers 400 when the upload is over the limit", async () => {
    parse.mockRejectedValue(
      Object.assign(new Error("maxFileSize exceeded"), { httpCode: 413 }),
    );
    const res = { status: vi.fn().mockReturnThis(), send: vi.fn() };
    await handler(
      { method: "POST" } as NextApiRequest,
      res as unknown as NextApiResponse,
    );
    expect(res.status).toHaveBeenCalledWith(400);
    expect(send).not.toHaveBeenCalled();
  });
});
