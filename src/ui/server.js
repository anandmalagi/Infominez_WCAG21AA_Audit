'use strict';
// Local one-page audit tool. Binds to 127.0.0.1 only. Runs audits one at a time, in the background.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('../db');
const { createAudit, executeAudit } = require('../audit');
const { writeAllReports } = require('../generate');

const PAGE = fs.readFileSync(path.join(__dirname, 'index.html'));
const REPORTS = [
  ['findings-and-fixes.html', 'Findings and fixes', 'Problems, where they are, and what to change. Start here.'],
  ['audit-status.html', 'Audit status and manual checks', 'What tools were used, and what a person must still verify before the audit is complete.'],
  ['findings-and-fixes.csv', 'Findings (spreadsheet)', 'The same findings as a CSV file.'],
  ['executive.html', 'Executive summary', 'Two-page summary with risk score, deadline and cost estimate.'],
  ['technical.html', 'Technical detail', 'Full technical findings for web developers.'],
  ['json', 'Raw data (JSON)', 'Machine-readable results.'],
];

function createServer({ dbFile, outDir, engine = 'playwright', allowPrivate = false, delayMs = 500, log = () => {} }) {
  const db = openDb(dbFile);
  const jobs = new Map();
  let nextId = 1;
  let chain = Promise.resolve();

  function json(res, code, body) {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function runJob(job) {
    job.state = 'running'; job.startedAt = new Date().toISOString();
    const say = (m) => { job.log.push(`${new Date().toLocaleTimeString('en-US', { hour12: false })}  ${m}`); if (job.log.length > 500) job.log.shift(); };
    try {
      const { auditId } = await createAudit(db, {
        url: job.url, title: `Infominez Website accessibility audit: ${job.org || new URL(job.url).hostname}`, engine, allowPrivate,
        maxPages: job.maxPages, maxDocs: 50, delayMs, respectRobots: true, name: job.org || null,
      });
      job.auditId = auditId;
      say(`Audit #${auditId} started for ${job.url}`);
      const result = await executeAudit(db, auditId, { log: say });
      if (result.coverageWarning) job.warnings.push('Only a few pages were scanned. Check the log before relying on this result.');
      say('Writing reports');
      const folder = path.join(outDir, `audit-${auditId}`);
      await writeAllReports(db, auditId, folder, { name: job.org || null });
      job.reports = REPORTS.map(([file, label, help]) => ({ label, help, href: `/reports/${auditId}/${file === 'json' ? `audit-${auditId}.json` : `audit-${auditId}-${file}`}` }));
      say('Done. Reports are ready.');
      job.state = 'completed';
    } catch (e) {
      job.state = 'failed'; job.error = e.message; say(`Stopped: ${e.message}`);
    } finally {
      job.finishedAt = new Date().toISOString();
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(PAGE);
      }
      if (req.method === 'POST' && url.pathname === '/api/audit') {
        let raw = ''; for await (const c of req) { raw += c; if (raw.length > 10000) return json(res, 413, { error: 'Request too large.' }); }
        let body; try { body = JSON.parse(raw || '{}'); } catch { return json(res, 400, { error: 'Invalid request.' }); }
        let u; try { u = new URL(String(body.url || '').trim()); } catch { return json(res, 400, { error: 'Enter a full web address that starts with https://.' }); }
        if (!['http:', 'https:'].includes(u.protocol)) return json(res, 400, { error: 'Only http and https addresses can be scanned.' });
        const maxPages = Math.min(100, Math.max(1, Number(body.maxPages) || 25));
        const job = { id: String(nextId++), url: u.toString(), org: String(body.org || '').slice(0, 120), maxPages,
          state: 'queued', log: [], reports: [], warnings: [], auditId: null, error: null, createdAt: new Date().toISOString() };
        jobs.set(job.id, job);
        chain = chain.then(() => runJob(job));
        log(`queued job ${job.id}: ${job.url}`);
        return json(res, 202, { jobId: job.id });
      }
      const jm = url.pathname.match(/^\/api\/jobs\/(\d+)$/);
      if (req.method === 'GET' && jm) {
        const job = jobs.get(jm[1]);
        if (!job) return json(res, 404, { error: 'Unknown job.' });
        const { id, url: u, state, log: l, reports, warnings, auditId, error } = job;
        return json(res, 200, { id, url: u, state, log: l.slice(-200), reports, warnings, auditId, error });
      }
      const rm = url.pathname.match(/^\/reports\/(\d+)\/([a-z0-9.\-]+)$/);
      if (req.method === 'GET' && rm) {
        const file = path.join(outDir, `audit-${rm[1]}`, rm[2]);
        const base = path.resolve(outDir, `audit-${rm[1]}`);
        if (!path.resolve(file).startsWith(base + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
        const type = file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.csv') ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';
        res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'content-disposition': `inline; filename="${rm[2]}"` });
        return fs.createReadStream(file).pipe(res);
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found');
    } catch (e) {
      json(res, 500, { error: 'Unexpected error: ' + e.message });
    }
  });
  server.on('close', () => db.close());
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer({ dbFile: path.join('out', 'ui.db'), outDir: 'out', log: (m) => console.log(m) });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Audit tool running at http://127.0.0.1:${port}  (Ctrl+C to stop)`);
  });
}
module.exports = { createServer };
