import * as z from "zod";
import {
  MAX_INVOICE_ITEMS,
  MAX_NAME_LENGTH,
  MAX_TEXT_LENGTH,
} from "./constants";

export const invoiceItemSchema = z.object({
  id: z.string().max(MAX_NAME_LENGTH),
  name: z.string().min(1, "Item name is required").max(MAX_NAME_LENGTH),
  price: z.number().min(0, "Price must be positive"),
  isBonified: z.boolean(),
  bonifiedReason: z.string().max(MAX_TEXT_LENGTH).optional(),
});

const invoiceFieldsSchema = z.object({
  invoiceType: z.enum(["interviewers", "silvered"]),
  submitterEmail: z
    .string()
    .trim()
    .max(MAX_NAME_LENGTH)
    .pipe(z.email("Enter a valid email address").or(z.literal("")))
    .optional(),
  invoiceName: z.string().min(1, "Name is required").max(MAX_NAME_LENGTH),
  invoiceSubtitle: z
    .string()
    .min(1, "Service is required")
    .max(MAX_NAME_LENGTH),
  bankName: z.string().min(1, "Bank name is required").max(MAX_NAME_LENGTH),
  bankAddress: z.string().max(MAX_TEXT_LENGTH).optional(),
  accountNumber: z
    .string()
    .min(1, "Account number is required")
    .max(MAX_NAME_LENGTH),
  routingNumber: z
    .string()
    .min(1, "Routing number is required")
    .max(MAX_NAME_LENGTH),
  billingName: z
    .string()
    .min(1, "Name or Company Name is required")
    .max(MAX_NAME_LENGTH),
  billingAddress: z
    .string()
    .min(1, "Billing address is required")
    .max(MAX_TEXT_LENGTH),
  items: z.array(invoiceItemSchema).max(MAX_INVOICE_ITEMS).optional(),
  dueDate: z.date(),
  silveredCourse: z.string().max(MAX_NAME_LENGTH).optional(),
  silveredAmount: z.string().max(MAX_NAME_LENGTH).optional(),
});

export const formSchema = invoiceFieldsSchema
  .extend({
    itemName: z.string().optional(),
    itemPrice: z.string().optional(),
    bulkText: z.string().optional(),
    bulkPrice: z.string().optional(),
    silveredInvoiceFile: z.instanceof(File).optional().or(z.undefined()),
  })
  .superRefine((data, ctx) => {
    if (data.invoiceType === "silvered") {
      if (!data.silveredCourse || data.silveredCourse.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Course is required for SilverEd invoices",
          path: ["silveredCourse"],
        });
      }
      if (!data.silveredInvoiceFile) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Course invoice PDF is required",
          path: ["silveredInvoiceFile"],
        });
      }
      if (!data.silveredAmount || data.silveredAmount.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Amount paid is required for SilverEd invoices",
          path: ["silveredAmount"],
        });
      }
    }
  });

export const invoiceSubmissionSchema = invoiceFieldsSchema
  .omit({ submitterEmail: true })
  .extend({
    invoiceNumber: z.string().regex(/^[\w-]{1,32}$/),
    dueDate: z.string().min(1).pipe(z.coerce.date()),
  })
  .refine(
    (data) =>
      data.invoiceType !== "silvered" ||
      (!!data.silveredCourse?.trim() && !!data.silveredAmount?.trim()),
    { message: "Course and amount are required for SilverEd invoices" },
  );

export type FormData = z.infer<typeof formSchema>;
export type InvoiceItem = z.infer<typeof invoiceItemSchema>;
