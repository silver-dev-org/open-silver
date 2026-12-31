import pdf from "pdf-parse";
import { PDFJS_WARNING_PREFIX } from "./constants";
import type { PageRender, PdfPage } from "./types";

export class InvalidResumePdfError extends Error {
  constructor(readonly cause: unknown) {
    super("InvalidPDFException");
    this.name = "InvalidResumePdfError";
  }
}

let activeParses = 0;
let restoreConsoleLog = () => {};

/*
 * pdf-parse's bundled pdf.js reports font and structure problems through
 * console.log, so they land as INFO. Route them to console.warn while any
 * parse is in flight; the counter keeps concurrent requests from restoring
 * the original logger under each other.
 */
function forwardPdfjsWarnings() {
  const log = console.log;
  console.log = (...args: unknown[]) => {
    const [message] = args;
    if (
      typeof message === "string" &&
      message.startsWith(PDFJS_WARNING_PREFIX)
    ) {
      console.warn(...args);
      return;
    }
    log(...args);
  };
  restoreConsoleLog = () => {
    console.log = log;
  };
}

/*
 * Grading only reads the PDF metadata. Rendering page text makes pdf.js load
 * and sanitize every embedded font, which is where "TT: undefined function"
 * warnings come from.
 */
function skipPageText() {
  return "";
}

async function readPdf(buffer: Buffer, pagerender: PageRender) {
  if (activeParses++ === 0) {
    forwardPdfjsWarnings();
  }

  try {
    return await pdf(buffer, { pagerender });
  } catch (e) {
    throw new InvalidResumePdfError(e);
  } finally {
    if (--activeParses === 0) {
      restoreConsoleLog();
    }
  }
}

export function parseResume(buffer: Buffer) {
  return readPdf(buffer, skipPageText);
}

function copyOutOfBufferPool(buffer: Buffer) {
  return new Uint8Array(buffer) as Buffer;
}

export async function extractResumeText(buffer: Buffer) {
  let readPages = 0;
  const readPage = async (page: PdfPage) => {
    const { items } = await page.getTextContent();
    readPages++;
    return items.map((item) => item.str).join("");
  };
  const { text, numpages } = await readPdf(
    copyOutOfBufferPool(buffer),
    readPage,
  );
  return readPages === numpages ? text : "";
}
