'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { serve } = require('./serve');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { renderReport } = require('../src/report');
const fs = require('node:fs'); const path = require('node:path');

let server; let base;
test.before(async () => { server = await serve(0); base = `http://127.0.0.1:${server.address().port}/`; });
test.after(() => server.close());

test('full pipeline: scan fixture site, find defects, detect document, render report', async () => {
  const db = openDb(':memory:');
  const { auditId } = await createAudit(db, { url: base, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0 });
  const r = await executeAudit(db, auditId);
  assert.equal(r.pagesScanned, 3);
  assert.equal(r.pagesFailed, 0);
  const rules = db.prepare("SELECT DISTINCT rule_id r FROM findings WHERE audit_id=? AND result_type='violation'").all(auditId).map((x) => x.r);
  for (const expected of ['image-alt', 'label', 'button-name', 'html-has-lang', 'link-name', 'select-name']) assert.ok(rules.includes(expected), expected);
  const doc = db.prepare('SELECT kind FROM documents WHERE audit_id=?').get(auditId);
  assert.equal(doc.kind, 'pdf');
  const html = renderReport(db, auditId, 'html');
  assert.match(html, /Scope and limits/);
  assert.match(html, /Manual testing required/);
  assert.doesNotMatch(html, /<script/i);
  const json = JSON.parse(renderReport(db, auditId, 'json'));
  assert.ok(json.summary.criteriaFailing >= 4);
});

test('re-scan marks defects fixed, never reports conformance', async () => {
  const db = openDb(':memory:');
  const { auditId } = await createAudit(db, { url: base, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0 });
  await executeAudit(db, auditId);
  const aboutFile = path.join(__dirname, 'fixtures', 'site', 'about.html');
  const original = fs.readFileSync(aboutFile, 'utf8');
  try {
    fs.writeFileSync(aboutFile, original.replace('<button></button>', '<button>Save</button>'));
    await executeAudit(db, auditId);
  } finally { fs.writeFileSync(aboutFile, original); }
  const fixed = db.prepare("SELECT rule_id FROM findings WHERE audit_id=? AND status='fixed'").all(auditId).map((x) => x.rule_id);
  assert.ok(fixed.includes('button-name'));
  assert.doesNotMatch(renderReport(db, auditId, 'html'), /conforms|compliant with WCAG/i);
});

test('SSRF: scanner refuses private targets by default', async () => {
  const db = openDb(':memory:');
  await assert.rejects(createAudit(db, { url: base }), /private/);
});

test('document pipeline: PDFs and DOCX are checked, priced and flagged', async () => {
  const { computeRisk } = require('../src/risk');
  const db = openDb(':memory:');
  const { auditId } = await createAudit(db, { url: base, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0, name: 'Test City', entityType: 'city', population: 52000 });
  await executeAudit(db, auditId);
  const checks = db.prepare('SELECT d.kind, dc.tier, dc.error FROM document_checks dc JOIN documents d ON d.id=dc.document_id WHERE d.audit_id=?').all(auditId);
  assert.ok(checks.length >= 4, 'expected at least 4 document checks');
  assert.ok(checks.every((c) => !c.error), 'no document should error');
  const risk = computeRisk(db, auditId, { entityType: 'city', population: 52000 });
  assert.ok(risk.score > 0 && risk.score <= 100);
  assert.ok(risk.costHigh >= risk.costLow && risk.costLow > 0);
  assert.equal(risk.deadline.date, 'April 26, 2027');
  const exec = require('../src/report/executive').buildExecutive(db, auditId, { name: 'Test City', entityType: 'city', population: 52000 });
  assert.match(exec, /Risk score/);
  assert.match(exec, /not legal advice/);
  assert.doesNotMatch(exec, /100% compliant|certified compliant|is compliant/i);
});

test('findings-and-fixes report lists problems with fixes and no forbidden claims', async () => {
  const { renderFindingsHtml, renderFindingsCsv } = require('../src/report/findings');
  const db = openDb(':memory:');
  const { auditId } = await createAudit(db, { url: base, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0 });
  await executeAudit(db, auditId);
  const html = renderFindingsHtml(db, auditId, { name: 'Test County' });
  assert.match(html, /Fix these first/);
  assert.match(html, /Recommended fix/);
  assert.match(html, /Add alt text/);
  assert.match(html, /Acrobat/);
  assert.doesNotMatch(html, /100% compliant|is compliant|certified/i);
  const csv = renderFindingsCsv(db, auditId);
  assert.match(csv.split('\n')[0], /recommended_fix/);
  assert.ok(csv.split('\n').length > 3);
});
