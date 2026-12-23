'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePa11y, parseLighthouse, toolInventory } = require('../src/second');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { renderFindingsHtml } = require('../src/report/findings');
const { renderAuditStatus } = require('../src/report/auditStatus');
const { serve } = require('./serve');

test('Pa11y output is read into counts and items', () => {
  const r = parsePa11y(JSON.stringify([
    { type: 'error', code: 'WCAG2AA.Principle1.Guideline1_1.1_1_1.H37', message: 'Img element missing an alt attribute', selector: 'img' },
    { type: 'warning', code: 'x', message: 'Check contrast', selector: 'p' }]));
  assert.equal(r.issueCount, 2); assert.equal(r.errors, 1); assert.equal(r.warnings, 1);
  assert.match(r.items[0].message, /alt attribute/);
});
test('Lighthouse output: score and failing audits are read; passing audits ignored', () => {
  const r = parseLighthouse({ categories: { accessibility: { score: 0.82 } }, audits: {
    'image-alt': { id: 'image-alt', title: 'Image elements have alt attributes', score: 0 },
    'color-contrast': { id: 'color-contrast', title: 'Background and foreground colors have sufficient contrast', score: 1 },
    'manual': { id: 'manual', title: 'Manual check', score: null, scoreDisplayMode: 'manual' } } });
  assert.equal(r.score, 82); assert.equal(r.issueCount, 1); assert.equal(r.items[0].id, 'image-alt');
});
test('tool inventory separates automated, manual and not-used tools, and includes the requested tools', async () => {
  const inv = await toolInventory();
  const names = [...inv.automated, ...inv.manual].map((t) => t.name).join(' | ');
  for (const n of ['axe-core', 'WAVE', 'Lighthouse', 'Pa11y', 'NVDA', 'JAWS', 'Accessibility Insights', 'PAC', 'veraPDF']) assert.match(names, new RegExp(n), n);
  assert.ok(inv.notUsed.length >= 1);
});
test('reports show the second-opinion section and the tools tables', async () => {
  const server = await serve(0);
  try {
    const db = openDb(':memory:');
    const { auditId } = await createAudit(db, { url: `http://127.0.0.1:${server.address().port}/`, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0, maxPages: 2 });
    await executeAudit(db, auditId);
    const inv = await toolInventory();
    const status = renderAuditStatus(db, auditId, { name: 'Test' }, { tools: inv });
    assert.match(status, /Automated \(run by this tool/);
    assert.match(status, /Manual \(used by the auditor/);
    assert.match(status, /Considered and not used/);
    assert.match(renderFindingsHtml(db, auditId, { name: 'Test' }), /Second-opinion checks/);
  } finally { server.close(); }
});
