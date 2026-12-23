'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MANUAL_CHECKLIST } = require('../src/manualChecklist');
const VN = require('../src/verifyNotes');
const { verapdfAvailable } = require('../src/docs/verapdf');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { pagesAudited } = require('../src/pagesAudited');
const { renderAuditStatus } = require('../src/report/auditStatus');
const { renderFindingsHtml } = require('../src/report/findings');
const { serve } = require('./serve');
const { toolInventory } = require('../src/second');

test('every manual criterion has a one-line verification note', () => {
  assert.equal(MANUAL_CHECKLIST.length, 50);
  for (const c of MANUAL_CHECKLIST) {
    assert.ok(c.verify && c.verify.length > 20 && c.verify.length < 200, c.sc);
    assert.ok(c.verify.endsWith('?'), `${c.sc} should be a question to verify`);
  }
  assert.ok(VN.page.length > 20);
  assert.ok(VN.document.default.length > 20);
});
test('veraPDF is reported as absent cleanly when not installed', async () => {
  const v = await verapdfAvailable();
  assert.ok(v === null || typeof v === 'string');
});
test('pages audited list and reports show coverage and the limit', async () => {
  const server = await serve(0);
  try {
    const db = openDb(':memory:');
    const { auditId } = await createAudit(db, { url: `http://127.0.0.1:${server.address().port}/`, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0, maxPages: 2 });
    await executeAudit(db, auditId);
    const pa = pagesAudited(db, auditId);
    assert.equal(pa.limit, 2);
    assert.equal(pa.scanned, 2);
    assert.ok(pa.pages.length >= 3, 'found pages beyond the limit are listed');
    assert.ok(pa.notScanned >= 1);
    assert.ok(pa.limitReached);
    assert.ok(pa.pages.every((p) => p.url && p.result));
    const status = renderAuditStatus(db, auditId, { name: 'Test' }, { tools: await toolInventory() });
    assert.match(status, /Pages audited/);
    assert.match(status, /page limit of 2 was reached/);
    assert.match(status, /veraPDF[\s\S]*Not installed/);
    const findings = renderFindingsHtml(db, auditId, { name: 'Test' });
    assert.match(findings, /Pages audited/);
    assert.match(findings, /page limit of 2/);
  } finally { server.close(); }
});
