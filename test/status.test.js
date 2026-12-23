'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { renderAuditStatus } = require('../src/report/auditStatus');
const { serve } = require('./serve');

test('audit status report covers all 50 criteria and says NOT COMPLETE without manual sign-off', async () => {
  const server = await serve(0);
  try {
    const db = openDb(':memory:');
    const { auditId } = await createAudit(db, { url: `http://127.0.0.1:${server.address().port}/`, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0 });
    await executeAudit(db, auditId);
    const { toolInventory } = require('../src/second');
    const html = renderAuditStatus(db, auditId, { name: 'Test' }, { tools: await toolInventory() });
    const rows = (html.match(/<input type="checkbox" id="sc-/g) || []).length;
    assert.equal(rows, 50);
    assert.match(html, /NOT COMPLETE/);
    assert.match(html, /veraPDF/);
  } finally { server.close(); }
});
