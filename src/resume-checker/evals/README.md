# Resume checker evals

Synthetic, public eval cases for `/api/grade`. Every resume is fictional: the names, companies, schools and emails are invented.

## Layout

- `cases.ts`: each case has the resume content, the `today` values to grade with, the assertions, and the replies the mock model gives.
- `resume-document.tsx` + `generate.tsx`: render each case to `pdfs/<case>.pdf` with `@react-pdf/renderer`. Three styles: `silver` (author `silver`, "Last updated" and "Page 1/1" footer), `latex` (Times, pdfTeX producer) and `word` (photo, skill percentages, two pages).
- `run.ts`: grades every PDF through `gradeResume`, the same function `/api/grade` calls (same prompt, few-shot examples, PDF metadata parsing and post-processing). It writes `results/<mode>.json` (raw and final output for each run, pass/fail per assertion) and `results/<mode>.md` (summary table).

## Running

```sh
bun run eval:resume:generate   # re-render the PDFs after changing cases.ts
bun run eval:resume            # mock model, no key needed -> results/mock.*
bun run eval:resume -- --case=stability
```

With a real model (needs `AI_GATEWAY_API_KEY`):

```sh
bun run eval:resume -- --live                          # production model
EVAL_MODEL=google/gemini-2.5-pro bun run eval:resume -- --live
```

The live run writes `results/live.*`. Each case is graded once per `today`; `stability` grades the same PDF three times.

## Reading the results

Each assertion is tagged:

- `code`: checks what our code does with the model output (date guard, page guard, Gmail filter, prompt contents). The mock run proves these.
- `model`: checks the model's judgement (template, LaTeX, spelling, stability, bad-resume coverage). The mock replays the failures users reported, so these fail in `results/mock.*` on purpose. Only a `--live` run says whether the model gets them right.

The `silver-template-footer` prompt check fails until the `isSilver ?? ...` line in `prompts/grade.ts` is fixed. Contributor PR #63 fixes it, so it is not changed here. In `--live` it shows as `n/a (needs PR #63)`.

Checks tagged `mock only` expect flags that only the replayed replies contain. They run in mock mode and show as `n/a (mock only)` in `--live`, where they do not count toward the result.
