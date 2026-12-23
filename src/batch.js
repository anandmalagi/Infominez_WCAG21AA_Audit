'use strict';
// Batch scan for a list of entities (plan: "run the free scan on 300 Texas entities").
// Input CSV columns: name,website,entity_type,state,population,contact_email
// Output CSV: one row per entity with score, cost range, fee, deadline and the top issue, ready for personalised outreach.
const fs = require('node:fs');
const { openDb } = require('./db');
const { createAudit, executeAudit } = require('./audit');
const { computeRisk } = require('./risk');
const { buildReportData } = require('./reportData');
const { buildExecutive } = require('./report/executive');
const { renderHtml } = require('./report');
const { renderReport } = require('./report');
const { PLAIN_RULE } = require('./config/titleII');
const { renderFindingsHtml, renderFindingsCsv } = require('./report/findings');

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (cell || row.length) { row.push(cell); rows.push(row); row = []; cell = ''; } }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim().toLowerCase(), (r[i] || '').trim()])));
}
const csvOut = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

async function runBatch({ inputCsv, outDir, dbFile, engine = 'playwright', maxPages = 25, delayMs = 1000, maxDocs = 50, allowPrivate = false, respectRobots = true, log = () => {} }) {
  const entities = parseCsv(fs.readFileSync(inputCsv, 'utf8')).filter((e) => e.website);
  fs.mkdirSync(outDir, { recursive: true });
  const db = openDb(dbFile);
  const header = ['name', 'website', 'entity_type', 'state', 'population', 'contact_email', 'status', 'audit_id', 'risk_score', 'risk_band',
    'pages_scanned', 'docs_checked', 'docs_with_issues', 'est_cost_low_usd', 'est_cost_high_usd', 'assessment_fee_usd', 'deadline', 'top_issue', 'error'];
  const lines = [header.join(',')];
  const results = [];
  for (const [i, e] of entities.entries()) {
    log(`[${i + 1}/${entities.length}] ${e.name} ${e.website}`);
    const base = { name: e.name, website: e.website, entity_type: e.entity_type, state: e.state, population: e.population, contact_email: e.contact_email };
    try {
      const { auditId, startUrl } = await createAudit(db, { url: e.website, title: `ADA Title II risk scan: ${e.name}`, engine, maxPages, delayMs, maxDocs, allowPrivate, respectRobots,
        name: e.name, entityType: e.entity_type, state: e.state, population: e.population ? Number(e.population) : null });
      await executeAudit(db, auditId, { log: () => {} });
      const risk = computeRisk(db, auditId, { entityType: e.entity_type, population: e.population ? Number(e.population) : null });
      const d = buildReportData(db, auditId);
      const top = d.violations[0];
      const row = { ...base, status: 'completed', audit_id: auditId, risk_score: risk.score, risk_band: risk.band,
        pages_scanned: d.scan.pagesScanned, docs_checked: risk.docsChecked, docs_with_issues: risk.docsWithIssues,
        est_cost_low_usd: risk.costLow, est_cost_high_usd: risk.costHigh, assessment_fee_usd: risk.assessmentFee,
        deadline: risk.deadline.date, top_issue: top ? (PLAIN_RULE[top.rule] || top.help) : '', error: '' };
      const slug = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `audit-${auditId}`;
      fs.writeFileSync(`${outDir}/${slug}-executive.html`, buildExecutive(db, auditId, { name: e.name, entityType: e.entity_type, population: e.population ? Number(e.population) : null }));
      fs.writeFileSync(`${outDir}/${slug}-technical.html`, renderReport(db, auditId, 'html'));
      fs.writeFileSync(`${outDir}/${slug}-findings-and-fixes.html`, renderFindingsHtml(db, auditId, { name: e.name }));
      fs.writeFileSync(`${outDir}/${slug}-findings-and-fixes.csv`, renderFindingsCsv(db, auditId));
      results.push(row);
    } catch (err) {
      results.push({ ...base, status: 'failed', error: err.message });
    }
    const r = results[results.length - 1];
    lines.push(header.map((h) => csvOut(r[h])).join(','));
    fs.writeFileSync(`${outDir}/batch-summary.csv`, lines.join('\n') + '\n');
    if (delayMs) await new Promise((res) => setTimeout(res, delayMs));
  }
  db.close();
  return { total: entities.length, completed: results.filter((r) => r.status === 'completed').length, outDir };
}
module.exports = { runBatch, parseCsv };
