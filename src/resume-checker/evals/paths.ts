import path from "node:path";

export const EVALS_DIR = path.join(process.cwd(), "src/resume-checker/evals");
export const PDF_DIR = path.join(EVALS_DIR, "pdfs");
export const RESULTS_DIR = path.join(EVALS_DIR, "results");

export function pdfPath(caseId: string) {
  return path.join(PDF_DIR, `${caseId}.pdf`);
}
