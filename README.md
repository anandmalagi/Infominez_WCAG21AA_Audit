# a11y-audit: county website and document accessibility scanner

Scans a county website and its PDF and Word/PowerPoint/Excel files against WCAG 2.1 Level A and AA. Produces a plain-language findings-and-fixes report.

## One-time setup on your Mac (Node.js 20+)

```bash
cd a11y-audit
npm install
npx playwright install chromium
```

If `npm install` fails building `better-sqlite3`, run `xcode-select --install` once, then retry.

## Scan one county

```bash
npm run scan -- https://www.YOURCOUNTY.gov --name "County of YOURCOUNTY" --type county --population 140000 --state TX
```

Useful options: `--max-pages 25` (web pages to crawl), `--max-docs 50` (documents to check), `--delay 1000` (milliseconds between requests, default 250), `--no-docs` (skip documents).

Results are written to `out/`. Open these first:

- `audit-N-findings-and-fixes.html`: problems, where they are, and what to do. Start here.
- `audit-N-findings-and-fixes.csv`: the same list as a spreadsheet, for tracking.
- `audit-N-executive.html`: two-page summary with risk score, deadline and estimated cost.
- `audit-N-technical.html`: full technical detail for web developers.

## Scan many counties

Put them in a CSV (see `test/data/entities-sample.csv`), then:

```bash
npm run batch -- my-counties.csv --out out/batch --delay 2000
```

This writes one set of reports per entity and `out/batch/batch-summary.csv`.

## Rules the scanner follows

- It only scans the site you name, and stays on that domain.
- It respects `robots.txt` by default. Only scan sites you are authorised to audit.
- It refuses to scan private or internal network addresses.

## What it does not do

It does not certify WCAG or ADA conformance. Keyboard use, screen reader behaviour, captions and PDF reading order need a person to check. See the "Important limits" section of each report.

## Optional: PDF/UA validation with veraPDF

If you install veraPDF (https://verapdf.org), the scanner runs it on every PDF and the audit status report shows the result. Without it, the report says PDF/UA validation was not run. The veraPDF output parser has not yet been tested against real veraPDF output, so check the first results against a PDF you know.
