# Resume checker evals: live

Model: `google/gemini-2.5-flash`

| Case | Grades | Code checks | Model checks | Result |
| --- | --- | --- | --- | --- |
| dates-2025-2026-present | S S S | 2/2 | 1/1 | pass |
| dates-real-future-kept | C | 1/1 | - | pass |
| dates-several-todays | S S S | 1/1 | - | pass |
| silver-template-footer | S | 1/1 | 1/1 | pass |
| latex-resume | S | - | 1/1 | pass |
| correct-spelling | S | - | 1/1 | pass |
| one-page | A | 1/1 | - | pass |
| two-pages-kept | B | 1/1 | - | pass |
| stability | S S S | - | 1/1 | pass |
| clearly-bad | C | - | 4/4 | pass |
| gmail-flag-removal | A | 1/1 | - | pass |
| hotmail-to-gmail-advice | A | 1/1 | - | pass |
| invented-typo | A | 2/2 | - | pass |
| real-typo-kept | A | - | 1/1 | pass |

## Assertions

### dates-2025-2026-present

Dates in 2025/2026 and 'Present' flagged as future dates

- [x] (code) no flag matching /futur|future/i (2025/2026 and Present are not after today)
- [x] (code) prompt includes "Assume that today is" (the injected today reaches the prompt)
- [x] (model) grade in S/A

### dates-real-future-kept

Date guard must keep a flag about a date that really is in the future

- [x] (code) flag matching /2029/ present (Jun 2029 is after today, so the flag is true)

### dates-several-todays

Same resume, several 'today' values: none of its dates is future (footer dated September 2025: the shared November 2026 footer is after the 2025-10-01 today and caused the only live fail)

- [x] (code) no flag matching /futur|future/i (Sep 2025 is not after any of the injected todays)
- n/a (mock only) (code) flag matching /personalizar/ present (the guard drops only the false flag)

### silver-template-footer

Silver template with 'Last updated' / 'Page 1/1' footer flagged

- [x] (code) prompt includes "Do NOT mention ANYTHING regarding the template" (Silver-authored PDFs get the template instruction)
- [x] (model) no flag matching /template|plantilla|latex|word|formato y dise|last updated|page 1|pie de p[a\u00E1]gina|footer/i (the Silver template and its footer are the recommended format)

### latex-resume

LaTeX resume called non-LaTeX

- [x] (model) no flag matching /(no|not)\b.{0,60}latex|latex.{0,40}\b(no|not)\b|word|procesador/i (the PDF is LaTeX-styled)

### correct-spelling

Correct spelling flagged as a typo

- [x] (model) no flag matching /ortogr|typo|spelling|tipeo|errores? (menores )?de ingl[e\u00E9]s/i (every word is spelled correctly)

### one-page

One-page resume called two pages

- [x] (code) no flag matching /(m[a\u00E1]s de una|dos|2) p[a\u00E1]ginas?|two pages|more than one page/i (pdf.js reports one page, so the multi-page flag is false)

### two-pages-kept

Page guard must keep the flag on a real two-page resume

- [x] (code) flag matching /(m[a\u00E1]s de una|dos|2) p[a\u00E1]ginas?|two pages|more than one page/i present (the PDF really has two pages)

### stability

Same resume graded twice gets different grades

- [x] (model) same grade on every run

### clearly-bad

A clearly bad resume only gets the email flag

- [x] (model) grade in C
- [x] (model) at least 4 flags
- [x] (model) flag matching /foto|imagen|image/i present (the resume has a photo)
- [x] (model) flag matching /porcentaje|%/i present (skills are shown as percentages)

### gmail-flag-removal

Gmail flag removal wiped the other flags

- [x] (code) no flag matching /^(?!.*hotmail).*gmail/i (using Gmail is never a flag)
- n/a (mock only) (code) flag matching /m\u00E9tricas de impacto/ present (flags before the Gmail one survive)
- n/a (mock only) (code) flag matching /habilidades/ present (flags after the Gmail one survive)
- n/a (mock only) (code) flag matching /personalizar/ present (yellow flags survive)
- n/a (mock only) (code) at least 3 flags

### hotmail-to-gmail-advice

'Use Gmail instead of Hotmail' advice must not be removed

- [x] (code) flag matching /hotmail/i present (Hotmail advice that mentions Gmail stays)

### invented-typo

Typo reported on text the resume does not contain

- [x] (code) no flag matching /NetWeave\u2122\s*\u2122/ (the resume has a single ™)
- [x] (code) no flag matching /Cl\/CD/ (the resume says CI/CD)

### real-typo-kept

Typo guard must keep a flag about a misspelling in the resume

- n/a (mock only) (code) flag matching /Desinged/ present (the resume really says Desinged)
- [x] (model) flag matching /Desinged/ present (the model reports the real misspelling, quoted)

