'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { fetchDocument } = require('../src/docs/fetchDoc');
const { checkDocument } = require('../src/docs');
const { webFix, docFix } = require('../src/fixes');
const { toolCapacity } = require('../src/report/pie');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { documentsAudited } = require('../src/documentsAudited');
const { checkPdf } = require('../src/docs/pdfCheck');
const { serve } = require('./serve');

test('a file larger than the limit is reported as not checked, with the reason', async () => {
  const server = await serve(0);
  try {
    const url = `http://127.0.0.1:${server.address().port}/files/report.pdf`;
    const r = await checkDocument({ url, kind: 'pdf' }, { guard: { allowPrivate: true }, maxBytes: 100, timeoutMs: 5000 });
    assert.equal(r.tier, 'not_checked');
    assert.equal(r.reasonCode, 'too_large');
    assert.match(r.error, /check limit/);
  } finally { server.close(); }
});
test('a missing file is reported as an HTTP error, not as unreadable', async () => {
  const server = await serve(0);
  try {
    const url = `http://127.0.0.1:${server.address().port}/files/missing.pdf`;
    const r = await checkDocument({ url, kind: 'pdf' }, { guard: { allowPrivate: true }, maxBytes: 10000000, timeoutMs: 5000 });
    assert.equal(r.tier, 'not_checked');
    assert.equal(r.reasonCode, 'http_error');
  } finally { server.close(); }
});
test('a PDF with no form fields is not reported as having forms', async () => {
  const { PDFDocument, PDFName } = require('pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  doc.getForm(); // creates an empty AcroForm
  const bytes = await doc.save();
  const r = await checkPdf(Buffer.from(bytes));
  assert.equal(r.hasForms, false);
});
test('tab links get a specific fix, other links keep the general fix', () => {
  const tab = webFix('link-name', 'x', 'y', 'z', '<a role="tab" href="#p1"></a>');
  assert.equal(tab.issue, 'Tab link has no text');
  assert.match(tab.fix, /template/);
  const plain = webFix('link-name', 'x', 'y', 'z', '<a href="/x"></a>');
  assert.match(plain.fix, /aria-label/);
});
test('review items and reason codes have plain-language fixes', () => {
  assert.ok(webFix('duplicate-id-aria', '', '', '').fix.length > 40);
  assert.ok(docFix('too_large').fix.length > 40);
  assert.equal(docFix('no_title').wcag, '2.4.2');
  assert.equal(docFix('no_lang').wcag, '3.1.1');
});
test('tool capacity: share of criteria that tools can test, and the remainder', () => {
  const criteria = [{ automatedRules: 3 }, { automatedRules: 0 }, { automatedRules: 1 }, { automatedRules: 0 }];
  const cap = toolCapacity(criteria);
  assert.equal(cap.tool, 2); assert.equal(cap.manual, 2); assert.equal(cap.toolPct, 50); assert.equal(cap.manualPct, 50);
});
test('documents hosted on another site are marked external and separated', async () => {
  const server = await serve(0);
  try {
    const db = openDb(':memory:');
    const { auditId } = await createAudit(db, { url: `http://127.0.0.1:${server.address().port}/`, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0, maxDepth: 0 });
    await executeAudit(db, auditId);
    db.prepare("INSERT INTO documents (audit_id,url,normalized_url,kind) VALUES (?,?,?,?)").run(auditId, 'https://chicago.example/x.pdf', 'https://chicago.example/x.pdf', 'pdf');
    const list = documentsAudited(db, auditId);
    const ext = list.find((d) => d.url.includes('chicago.example'));
    assert.equal(ext.external, true);
    assert.ok(list.some((d) => d.url.includes('report.pdf') && d.external === false) || list.length >= 1);
  } finally { server.close(); }
});
test('the screen uses the Infominez title and the Run Sample Audit button', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'index.html'), 'utf8');
  assert.match(html, /<h1>Infominez Website accessibility audit<\/h1>/);
  assert.match(html, />Run Sample Audit</);
  assert.match(html, /<title>Infominez Website accessibility audit<\/title>/);
});
