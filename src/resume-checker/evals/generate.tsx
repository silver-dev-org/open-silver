import { cases } from "@/resume-checker/evals/cases";
import { PDF_DIR, pdfPath } from "@/resume-checker/evals/paths";
import { ResumeDocument } from "@/resume-checker/evals/resume-document";
import { renderToFile } from "@react-pdf/renderer";
import fs from "node:fs";
import path from "node:path";

fs.mkdirSync(PDF_DIR, { recursive: true });

for (const evalCase of cases) {
  const file = pdfPath(evalCase.id);
  await renderToFile(<ResumeDocument resume={evalCase.resume} />, file);
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
}
