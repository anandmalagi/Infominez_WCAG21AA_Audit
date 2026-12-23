'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os'); const path = require('node:path'); const fs = require('node:fs');
const { serve } = require('./serve');
const { createServer } = require('../src/ui/server');

let fixture; let ui; let uiBase; let fixtureBase; let tmp;
test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-ui-'));
  fixture = await serve(0);
  fixtureBase = `http://127.0.0.1:${fixture.address().port}/`;
  ui = createServer({ dbFile: path.join(tmp, 'ui.db'), outDir: path.join(tmp, 'out'), engine: 'jsdom', allowPrivate: true, delayMs: 0 });
  await new Promise((r) => ui.listen(0, '127.0.0.1', r));
  uiBase = `http://127.0.0.1:${ui.address().port}`;
});
test.after(async () => { await new Promise((r) => ui.close(r)); fixture.close(); });

test('one-page screen has a labelled URL field and a Run Sample Audit button', async () => {
  const html = await (await fetch(uiBase + '/')).text();
  assert.match(html, /<label for="url">Website address \(URL\)<\/label>/);
  assert.match(html, /<button type="submit" id="run">Run Sample Audit<\/button>/);
  assert.match(html, /<html lang="en">/);
});
test('invalid addresses are rejected before any scan starts', async () => {
  const r = await fetch(uiBase + '/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'ftp://x.gov' }) });
  assert.equal(r.status, 400);
  const r2 = await fetch(uiBase + '/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'not a url' }) });
  assert.equal(r2.status, 400);
});
test('full run: start audit, poll to completion, reports are served, status report lists manual checks', async () => {
  const start = await fetch(uiBase + '/api/audit', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url: fixtureBase, org: 'Fixture County', maxPages: 10 }) });
  assert.equal(start.status, 202);
  const { jobId } = await start.json();
  let job;
  for (let i = 0; i < 120; i++) {
    job = await (await fetch(`${uiBase}/api/jobs/${jobId}`)).json();
    if (job.state === 'completed' || job.state === 'failed') break;
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(job.state, 'completed', job.error || JSON.stringify(job.log.slice(-3)));
  assert.ok(job.reports.length >= 5);
  const statusHref = job.reports.find((r) => /Audit status/.test(r.label)).href;
  const status = await fetch(uiBase + statusHref);
  assert.equal(status.status, 200);
  const body = await status.text();
  assert.match(body, /NOT COMPLETE/);
  assert.match(body, /AI-based tools used in this audit: none/);
  assert.match(body, /axe-core/);
  assert.match(body, /Success criteria: manual verification \(all 50\)/);
  assert.match(body, /Sign-off/);
  const findings = await fetch(uiBase + job.reports[0].href);
  assert.equal(findings.status, 200);
  assert.match(await findings.text(), /Fix these first/);
});
test('report path traversal and unknown jobs are refused', async () => {
  assert.equal((await fetch(uiBase + '/reports/1/..%2F..%2Fpackage.json')).status, 404);
  assert.equal((await fetch(uiBase + '/reports/1/%2e%2e%2fsecret')).status, 404);
  assert.equal((await fetch(uiBase + '/api/jobs/999')).status, 404);
});
