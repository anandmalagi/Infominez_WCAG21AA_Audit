# A11y Audit Platform: Phase 1 architecture

## Status
| Component | State |
|---|---|
| Schema (SQLite, PostgreSQL-portable) | Built, tested |
| URL guard (SSRF protection) | Built, unit-tested |
| Breadth-first same-origin crawler, robots.txt, document discovery | Built, integration-tested |
| axe-core engine, jsdom | Built, integration-tested. No layout, so no contrast checks |
| axe-core engine, Playwright (Chromium) | Built, **not executed**: Chromium could not be downloaded in the build sandbox. Run `npx playwright install chromium` before first use |
| Regression tracking (fixed / open via fingerprints) | Built, integration-tested |
| HTML and JSON report with WCAG 2.1 A/AA matrix | Built, tested for structure and escaping |
| CLI (`scan`, `report`) | Built, run end to end |
| Web UI, auth, multi-tenancy enforcement, queue workers | Not in Phase 1 (see roadmap) |

## Pipeline
```
URL ─► urlGuard (DNS-resolved private-IP block)
     ─► createAudit  (project, audit, config in DB)
     ─► executeAudit
          crawler (BFS, same-origin, robots.txt, depth/page caps)
            ├─ HTML page ─► engine (Playwright | jsdom) ─► axe-core ─► shapeAxe
            │                 └─► persist pages, page_scans, rules, findings, finding_nodes
            └─ PDF/Office/media link ─► documents (queued for Phase 2 modules)
          fingerprint = sha1(rule | page | result_type)  → upsert; unseen ⇒ fixed
     ─► reportData (group by rule, criteria matrix, per-page counts)
     ─► renderHtml / JSON  → out/audit-N.{html,json}
```

## Data model (db/schema.sql)
- **Tenancy:** `organizations`, `users` (roles: owner, admin, auditor, reviewer, client_viewer).
- **Engagement:** `projects` (per org + base URL) → `audits` (baseline, retest, monitoring) → `scan_runs` (one per execution).
- **Inventory:** `pages`, `page_scans` (per run, per page), `documents` (PDF, Office, media).
- **Standards:** `wcag_criteria` (50 A/AA SCs), `rules`, `rule_criteria` (axe rule → SC mapping from tags).
- **Findings:** `findings` (one per rule × page × result type, with fingerprint for regression), `finding_nodes` (elements, HTML, failure summary).
- **Manual workflow (schema ready, UI Phase 2):** `manual_checks` (SC × page/document × method × result, with tester).
- **Evidence and deliverables:** `evidence` (object-store keys + SHA-256), `reports` (versioned), `audit_log`.

Design decisions:
- `manual_checks` has no "pass" default; `not_tested` is the default, because automation cannot prove conformance.
- The report matrix shows "No automated failures" for clean criteria, never "Pass".
- A finding is fixed only when its page was re-scanned and the finding did not recur, so a failed page scan never marks findings fixed.

## Security
- **SSRF:** every URL is DNS-resolved and rejected if it points to loopback, RFC1918, link-local (cloud metadata 169.254.169.254), CGNAT or IPv6 private ranges. Off by default; `--allow-private` is for internal tests only.
- **Known gap:** the check runs before the fetch, so DNS rebinding (the name changing between check and fetch) is possible. Production fix: pin the resolved IP for the request, or run workers in an isolated network with egress filtering.
- **Crawler:** capped pages and depth, delay between requests, robots.txt honoured by default, identifiable User-Agent.
- **Report output:** all page-derived strings are HTML-escaped. Tests check that no script tag is emitted.

## Limitations of Phase 1 (state these in reports and sales)
1. **Automated only.** Covers roughly the automatable share of WCAG. Keyboard, screen reader, zoom, PDFs, documents and media are not yet audited.
2. **jsdom cannot check color contrast** (1.4.3, 1.4.11) or visibility-dependent rules. Use the Playwright engine for production scans.
3. **Single-page-app content** is only seen by Playwright. jsdom sees static HTML.
4. **Sampling** is a page cap, not WCAG-EM sampling by template. Phase 2 adds template clustering.
5. **Authenticated areas** are not crawled. Phase 2 adds a credential vault and scripted login.
6. **SQLite** is single-writer. Move to PostgreSQL before multi-user SaaS.

## Roadmap
- **Phase 2:** PDF module (veraPDF plus PDF/UA checks), Office OOXML checks, forms checks, manual checklist UI and evidence upload, WCAG-EM template sampling, authenticated crawling.
- **Phase 3:** media checks, VPAT/ACR generator, retest workflow, scheduled monitoring.
- **Phase 4:** SaaS: PostgreSQL with row-level security, job queue with workers (BullMQ or SQS), SSO, billing, API keys, CI integration.

## Testing
`node --test test/unit.test.js test/integration.test.js`: 9 tests, all passing. They cover the WCAG reference set, URL handling, the SSRF guard, escaping, the full pipeline against the fixture site, and regression fixing.

## Title II additions (see docs/TITLE_II_MODULES.md)
- `document_checks` table: per-document checks, tier, unit price, estimated price, issues.
- `src/docs/`: fetch with SSRF guard and size limit; PDF checks (pdf-lib); Office checks (adm-zip); tiering.
- `src/risk.js`: risk score and cost range. `src/config/titleII.js`: plan parameters, deadlines, plain-language text.
- `src/report/executive.js`: two-page executive report. `src/batch.js`: batch runner and summary CSV.
- Tests: `test/titleII.test.js`, extra cases in `test/integration.test.js`. Fixtures generated by `test/make-fixtures.js`.
