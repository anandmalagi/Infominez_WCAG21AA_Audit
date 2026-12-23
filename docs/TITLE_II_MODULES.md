# Title II modules (built from the Infominez market entry plan, Dec 14, 2026)

Scope: WCAG 2.1 Level A and AA only. AAA criteria are not tested or reported.

## What the tool now does
| Plan item | Implementation | Status |
|---|---|---|
| Free Title II Risk Scan: crawler + axe-core, counts every PDF and Office file, score, cost estimate, 2-page report | `scan` command; `out/audit-N-executive.html` (two printed pages) | Built. Tested on fixture site. Not yet run on a live public site from this environment |
| Batch scan of many entities, personalised outreach data | `batch` command; `batch-summary.csv` plus one executive and one technical report per entity | Built and tested on fixture site with three entities |
| Document checks: PDF tagging, title, language, forms, scanned pages; DOCX/PPTX/XLSX alt text, table headers, title | `src/docs/` (pdf-lib, adm-zip) | Built. Verified on real generated PDFs and DOCX |
| Pricing tiers: $3.50 standard, $6.50 complex, $12 forms or scanned | `src/docs/index.js` `classify()` | Built. Tier mapping is our proxy, see limits |
| Remediation cost estimate for web and documents, shown as a range | `src/risk.js` | Built. Hours per rule are assumptions |
| Risk score 0–100 with bands | `src/risk.js` | Built. Formula documented in the file |
| Deadlines by entity type and population | `src/config/titleII.js` | Built. Dates as summarised in the plan |
| Assessment fee ($3,500 / $9,500) | `assessmentFeeFor()` | Built. Boundary is our assumption |
| Plain-language report (no jargon, no "100% compliant") | `src/report/executive.js` | Built. Tests check for forbidden phrasing |
| PAC and veraPDF validation (PDF/UA) | Not built | Planned for Phase 2 |
| Adobe PDF Services / AWS auto-tagging | Not built | Pipeline step for DocFix, Phase 2 |
| Upload portal and human remediation workflow | Not built | Phase 2, per plan weeks 1–2 |

## Scoring formulas
- **Web part (0–50):** `50 × (1 − e^(−W/60))`, where W = Σ over open violation elements of impact weight (critical 3, serious 2, moderate 1, minor 0.5).
- **Document part (0–50):** `50 × (documents with ≥1 issue ÷ documents checked)`.
- **Bands:** under 25 Low; under 50 Moderate; under 75 High; otherwise Severe.
- **Document cost:** pages (or slides or sheets) × tier unit price. The total is shown as a range of 0.8× to 1.3× the point estimate.
- **Web cost:** Σ(elements × assumed hours per rule) × $40/hour, with the same range.

## Pricing tiers (what they mean in code)
| Tier | Rule | Plan price |
|---|---|---|
| scanned-or-forms | PDF with no text but images, or with form fields | $12/page |
| untagged | PDF with no structure tree | $6.50/page |
| tagged | PDF with structure tree | $3.50/page |
| complex | Office file with 3+ tables lacking header rows | $6.50/page |
| standard | Other Office files | $3.50/page |
| blocked | Encrypted PDF (cannot be checked or remediated without the password) | not priced |
| unreadable | File did not parse | not priced |

## Assumptions to validate in the week-2 pilot
1. **Tier mapping.** An untagged PDF is not always complex. Some are simple text that only needs tags added. Measure real effort on 200 pages before publishing prices.
2. **Hours per element.** The numbers in `PLAN.webHoursPerElement` are guesses for planning, not measurements.
3. **Scanned detection.** This is a heuristic (image operators and no text operators in the first five pages). It can miss scanned PDFs with OCR text layers, and it can flag text PDFs that use unusual encodings.
4. **Office page counts.** Taken from `docProps/app.xml`. Files without that metadata are counted as one unit and flagged as estimates.
5. **Assessment fee boundary.** Plan does not define "small entity". We use county or city at 50,000+ (or unknown population) for $9,500.
6. **Deadlines.** From the plan's summary. Verify against the Federal Register before quoting.

## Known limits
- The Playwright engine (real browser, needed for production web scans) has not been run in this build environment. Install Chromium first.
- The sandbox could not reach infominez.com, so no live scan has been run against any public website.
- PDF checks are heuristics. They are not PDF/UA or Matterhorn validation. Use veraPDF for that.
- The redirect SSRF gap described in ARCHITECTURE.md applies to documents too.
- Batch scanning of 300 entities is sequential. At one-second delays and several minutes per site, plan for a multi-hour run and resume support (not built).
