-- A11y Audit Platform: relational schema (SQLite for the prototype).
-- Portable to PostgreSQL: INTEGER PRIMARY KEY -> BIGINT GENERATED ALWAYS AS IDENTITY,
-- TEXT timestamps -> TIMESTAMPTZ, *_json TEXT -> JSONB, add org_id to every tenant table + row-level security.

PRAGMA foreign_keys = ON;

-- ───────────── Tenancy and people ─────────────
CREATE TABLE IF NOT EXISTS organizations (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  plan        TEXT NOT NULL DEFAULT 'internal',            -- internal | team | enterprise
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  org_id        INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('owner','admin','auditor','reviewer','client_viewer')),
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ───────────── Engagement structure ─────────────
CREATE TABLE IF NOT EXISTS projects (
  id                  INTEGER PRIMARY KEY,
  org_id              INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  base_url            TEXT NOT NULL,
  conformance_target  TEXT NOT NULL DEFAULT 'WCAG 2.1 AA',
  scope_notes         TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (org_id, base_url)
);

-- An audit is one engagement/report cycle (baseline, retest, or monitoring period).
CREATE TABLE IF NOT EXISTS audits (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'baseline' CHECK (kind IN ('baseline','retest','monitoring')),
  standard      TEXT NOT NULL DEFAULT 'WCAG 2.1 AA',
  status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','cancelled')),
  config_json   TEXT NOT NULL DEFAULT '{}',                 -- crawl limits, tags, engine, viewports
  created_by    INTEGER REFERENCES users(id),
  error         TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  started_at    TEXT,
  completed_at  TEXT
);

-- One automated execution inside an audit (re-running = new scan_run, same audit).
CREATE TABLE IF NOT EXISTS scan_runs (
  id               INTEGER PRIMARY KEY,
  audit_id         INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  engine           TEXT NOT NULL,                           -- playwright | jsdom
  engine_version   TEXT,
  axe_version      TEXT,
  status           TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  pages_scanned    INTEGER NOT NULL DEFAULT 0,
  pages_failed     INTEGER NOT NULL DEFAULT 0,
  violation_count  INTEGER NOT NULL DEFAULT 0,
  incomplete_count INTEGER NOT NULL DEFAULT 0,
  error            TEXT,
  started_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  finished_at      TEXT
);

-- ───────────── Inventory: pages and documents ─────────────
CREATE TABLE IF NOT EXISTS pages (
  id                   INTEGER PRIMARY KEY,
  audit_id             INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  url                  TEXT NOT NULL,
  normalized_url       TEXT NOT NULL,
  title                TEXT,
  http_status          INTEGER,
  content_type         TEXT,
  depth                INTEGER NOT NULL DEFAULT 0,
  template_key         TEXT,                                 -- Phase 2: template clustering for WCAG-EM sampling
  discovered_from_id   INTEGER REFERENCES pages(id),
  last_scan_run_id     INTEGER REFERENCES scan_runs(id),
  UNIQUE (audit_id, normalized_url)
);

CREATE TABLE IF NOT EXISTS page_scans (
  id           INTEGER PRIMARY KEY,
  scan_run_id  INTEGER NOT NULL REFERENCES scan_runs(id) ON DELETE CASCADE,
  page_id      INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  viewport     TEXT NOT NULL DEFAULT '1280x800',
  duration_ms  INTEGER,
  violations   INTEGER NOT NULL DEFAULT 0,
  incomplete   INTEGER NOT NULL DEFAULT 0,
  passes       INTEGER NOT NULL DEFAULT 0,
  inapplicable INTEGER NOT NULL DEFAULT 0,
  error        TEXT,
  scanned_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- PDFs, Office files and media discovered during the crawl. Phase 2 modules will audit them.
CREATE TABLE IF NOT EXISTS documents (
  id               INTEGER PRIMARY KEY,
  audit_id         INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  url              TEXT NOT NULL,
  normalized_url   TEXT NOT NULL,
  kind             TEXT NOT NULL,                            -- pdf | docx | xlsx | pptx | video | audio ...
  found_on_page_id INTEGER REFERENCES pages(id),
  audit_status     TEXT NOT NULL DEFAULT 'pending' CHECK (audit_status IN ('pending','scanned','manual_review','done','skipped')),
  UNIQUE (audit_id, normalized_url)
);

-- ───────────── Standards reference data ─────────────
CREATE TABLE IF NOT EXISTS wcag_criteria (
  sc_id         TEXT PRIMARY KEY,                            -- e.g. 1.4.3
  name          TEXT NOT NULL,
  level         TEXT NOT NULL CHECK (level IN ('A','AA','AAA')),
  principle     TEXT NOT NULL,
  guideline     TEXT NOT NULL,
  wcag_version  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rules (
  rule_id      TEXT PRIMARY KEY,                             -- axe rule id, later also pdf-*, doc-* rules
  engine       TEXT NOT NULL DEFAULT 'axe-core',
  description  TEXT,
  help         TEXT,
  help_url     TEXT
);

CREATE TABLE IF NOT EXISTS rule_criteria (
  rule_id  TEXT NOT NULL REFERENCES rules(rule_id) ON DELETE CASCADE,
  sc_id    TEXT NOT NULL REFERENCES wcag_criteria(sc_id),
  PRIMARY KEY (rule_id, sc_id)
);

-- ───────────── Findings ─────────────
-- One finding = one rule failing (or needing review) on one page. Elements live in finding_nodes.
-- fingerprint = sha1(rule | page | result_type): stable across scan runs, so re-scans update
-- the same row, and a finding that disappears can be auto-marked "fixed" (regression tracking).
CREATE TABLE IF NOT EXISTS findings (
  id                      INTEGER PRIMARY KEY,
  audit_id                INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  page_id                 INTEGER REFERENCES pages(id) ON DELETE CASCADE,
  document_id             INTEGER REFERENCES documents(id) ON DELETE CASCADE,   -- Phase 2
  rule_id                 TEXT NOT NULL REFERENCES rules(rule_id),
  result_type             TEXT NOT NULL CHECK (result_type IN ('violation','incomplete')),
  impact                  TEXT NOT NULL CHECK (impact IN ('critical','serious','moderate','minor')),
  status                  TEXT NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open','fixed','false_positive','accepted_risk','needs_review')),
  fingerprint             TEXT NOT NULL,
  first_seen_scan_run_id  INTEGER NOT NULL REFERENCES scan_runs(id),
  last_seen_scan_run_id   INTEGER NOT NULL REFERENCES scan_runs(id),
  assignee_id             INTEGER REFERENCES users(id),
  reviewer_note           TEXT,
  UNIQUE (audit_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS finding_nodes (
  id               INTEGER PRIMARY KEY,
  finding_id       INTEGER NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
  selector         TEXT NOT NULL,
  html_snippet     TEXT,
  failure_summary  TEXT,
  evidence_id      INTEGER REFERENCES evidence(id)
);

-- ───────────── Manual testing workflow (UI in Phase 2) ─────────────
CREATE TABLE IF NOT EXISTS manual_checks (
  id          INTEGER PRIMARY KEY,
  audit_id    INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  sc_id       TEXT NOT NULL REFERENCES wcag_criteria(sc_id),
  page_id     INTEGER REFERENCES pages(id),
  document_id INTEGER REFERENCES documents(id),
  method      TEXT,                                          -- keyboard | NVDA | JAWS | VoiceOver | zoom | visual
  result      TEXT NOT NULL DEFAULT 'not_tested' CHECK (result IN ('not_tested','pass','fail','not_applicable','cannot_tell')),
  tester_id   INTEGER REFERENCES users(id),
  notes       TEXT,
  tested_at   TEXT
);

CREATE TABLE IF NOT EXISTS evidence (
  id          INTEGER PRIMARY KEY,
  audit_id    INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,                                 -- screenshot | video | trace | file
  storage_key TEXT NOT NULL,                                 -- object-store key (S3/GCS) in production
  sha256      TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ───────────── Deliverables and traceability ─────────────
CREATE TABLE IF NOT EXISTS reports (
  id            INTEGER PRIMARY KEY,
  audit_id      INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('html','json','vpat','pdf')),
  version       INTEGER NOT NULL DEFAULT 1,
  storage_key   TEXT NOT NULL,
  generated_by  INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY,
  org_id      INTEGER REFERENCES organizations(id),
  user_id     INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   INTEGER,
  detail_json TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_pages_audit        ON pages(audit_id);
CREATE INDEX IF NOT EXISTS idx_findings_audit     ON findings(audit_id, status);
CREATE INDEX IF NOT EXISTS idx_findings_rule      ON findings(rule_id);
CREATE INDEX IF NOT EXISTS idx_nodes_finding      ON finding_nodes(finding_id);
CREATE INDEX IF NOT EXISTS idx_manual_audit_sc    ON manual_checks(audit_id, sc_id);
CREATE INDEX IF NOT EXISTS idx_docs_audit         ON documents(audit_id);

-- ───────────── Document checks (Title II plan: PDF and Office inventory, pricing) ─────────────
-- One row per PDF/Office document. Units are pages (PDF, DOCX), slides (PPTX) or sheets (XLSX).
CREATE TABLE IF NOT EXISTS document_checks (
  id                     INTEGER PRIMARY KEY,
  document_id            INTEGER NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
  bytes                  INTEGER,
  units                  INTEGER,
  units_are_estimates    INTEGER NOT NULL DEFAULT 0,
  tagged                 INTEGER,
  has_title              INTEGER,
  has_lang               INTEGER,
  has_forms              INTEGER,
  likely_scanned         INTEGER,
  encrypted              INTEGER,
  images_without_alt     INTEGER,
  tables_without_header  INTEGER,
  tier                   TEXT,
  unit_price_usd         REAL,
  est_price_usd          REAL,
  issues_json            TEXT NOT NULL DEFAULT '[]',
  verapdf_compliant      INTEGER,
  verapdf_failed_rules   INTEGER,
  error                  TEXT,
  checked_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);


-- Second-opinion results (optional tools such as Pa11y and Lighthouse), one row per page and tool.
CREATE TABLE IF NOT EXISTS second_opinions (
  id          INTEGER PRIMARY KEY,
  audit_id    INTEGER NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  page_id     INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  engine      TEXT NOT NULL,
  ok          INTEGER NOT NULL DEFAULT 0,
  issue_count INTEGER,
  result_json TEXT,
  error       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
