'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sameSite, baseHost } = require('../src/crawler');
const { openDb } = require('../src/db');
const { createAudit, executeAudit } = require('../src/audit');
const { serve } = require('./serve');

test('www and apex are the same site; look-alike domains are not', () => {
  const host = baseHost('lacounty.gov');
  assert.equal(sameSite('https://www.lacounty.gov/health', host), true);
  assert.equal(sameSite('https://lacounty.gov/a', host), true);
  assert.equal(sameSite('https://notlacounty.gov/', host), false);
  assert.equal(sameSite('https://lacounty.gov.example.com/', host), false);
});
test('a one-page crawl raises a coverage warning and logs why', async () => {
  const server = await serve(0);
  try {
    const db = openDb(':memory:');
    const logs = [];
    const { auditId } = await createAudit(db, { url: `http://127.0.0.1:${server.address().port}/`, engine: 'jsdom', allowPrivate: true, respectRobots: false, delayMs: 0, maxPages: 25, maxDepth: 0 });
    const r = await executeAudit(db, auditId, { log: (m) => logs.push(m) });
    assert.equal(r.coverageWarning, true);
    assert.ok(logs.some((l) => /Crawl finished: 1 page/.test(l)));
    assert.ok(logs.some((l) => /Coverage warning/.test(l)));
    assert.ok(logs.some((l) => /page: status=200/.test(l)));
  } finally { server.close(); }
});
