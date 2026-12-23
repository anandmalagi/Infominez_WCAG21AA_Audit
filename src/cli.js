#!/usr/bin/env node
'use strict';
const path = require('node:path');
const { openDb } = require('./db');
const { createAudit, executeAudit } = require('./audit');
const { renderReport } = require('./report');
const { computeRisk } = require('./risk');
const { runBatch } = require('./batch');
const { writeAllReports } = require('./generate');

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const has = (name) => args.includes(`--${name}`);
const usage = `ADA Title II / WCAG 2.1 AA scanner

  a11y scan <url> [--name "County of X"] [--type city|county|state|school_district|special_district|hhs|other]
                  [--population 52000] [--state TX] [--max-pages 25] [--max-docs 50] [--delay 250]
                  [--engine playwright|jsdom] [--no-docs] [--no-robots] [--allow-private]
                  [--second pa11y,lighthouse] [--second-pages 5] [--max-doc-mb 100] [--db out/audit.db] [--out out]
  a11y report <auditId> [--format html|json] [--db out/audit.db] [--out out]
  a11y batch <entities.csv> [--out out/batch] [--engine playwright] [--max-pages 25] [--delay 1000] [--max-docs 50]

Environment: A11Y_VENDOR_NAME sets the vendor name printed on reports (default: Infominez).`;

(async () => {
  const cmd = args[0];
  const dbFile = flag('db', 'out/audit.db');
  const outDir = flag('out', 'out');
  if (!cmd || cmd === '--help') return console.log(usage);
  if (cmd === 'batch') {
    const input = args[1];
    if (!input) { console.error('Missing <entities.csv>'); process.exitCode = 1; return; }
    const r = await runBatch({ inputCsv: input, outDir: flag('out', 'out/batch'), dbFile: flag('db', 'out/batch.db'),
      engine: flag('engine', 'playwright'), maxPages: Number(flag('max-pages', 25)), delayMs: Number(flag('delay', 1000)),
      maxDocs: Number(flag('max-docs', 50)), allowPrivate: has('allow-private'), respectRobots: !has('no-robots'), log: console.log });
    console.log(`Batch done: ${r.completed}/${r.total} completed. Summary: ${r.outDir}/batch-summary.csv`);
    return;
  }
  const db = openDb(dbFile);
  try {
    if (cmd === 'scan') {
      const url = args[1];
      if (!url) throw new Error('Missing <url>');
      const entity = { name: flag('name', null), entityType: flag('type', null), state: flag('state', null),
        population: flag('population', null) ? Number(flag('population', null)) : null };
      const { auditId, startUrl } = await createAudit(db, {
        url, title: entity.name ? `Infominez Website accessibility audit: ${entity.name}` : undefined,
        engine: flag('engine', 'playwright'), maxPages: Number(flag('max-pages', 25)), maxDocs: Number(flag('max-docs', 50)),
        delayMs: Number(flag('delay', 250)), scanDocuments: !has('no-docs'), maxDocMb: Number(flag('max-doc-mb', 100)),
        allowPrivate: has('allow-private'), respectRobots: !has('no-robots'), ...entity,
        secondOpinion: flag('second', '') ? flag('second', '').split(',').map((s) => s.trim()).filter(Boolean) : [],
        secondOpinionPages: Number(flag('second-pages', 5)),
      });
      console.log(`Audit #${auditId} created for ${startUrl}`);
      const r = await executeAudit(db, auditId, { log: (m) => console.log(m) });
      console.log(`Done: ${r.pagesScanned} pages scanned, ${r.pagesFailed} failed, ${r.violationNodes} violating elements, ${r.incompleteNodes} to review`);
      const risk = computeRisk(db, auditId, { entityType: entity.entityType, population: entity.population });
      const folder = path.join(outDir, `audit-${auditId}`);
      await writeAllReports(db, auditId, folder, entity);
      console.log(`Risk score ${risk.score}/100 (${risk.band}); estimated cost $${risk.costLow}-$${risk.costHigh}; deadline ${risk.deadline.date}`);
      console.log(`\nFolder: ${folder}`);
      console.log(`  audit-${auditId}-findings-and-fixes.html   (open this first)`);
      console.log(`  audit-${auditId}-audit-status.html         (pages audited, tools, manual checks)`);
      console.log(`  audit-${auditId}-findings-and-fixes.csv    (spreadsheet)`);
      console.log(`  audit-${auditId}-executive.html            (two-page summary)`);
      console.log(`  audit-${auditId}-technical.html            (technical detail)`);
      console.log(`  audit-${auditId}.json                      (raw data)`);
    } else if (cmd === 'report') {
      const id = Number(args[1]);
      const format = flag('format', 'html');
      const fs = require('node:fs');
      fs.mkdirSync(outDir, { recursive: true });
      const file = path.join(outDir, `audit-${id}.${format}`);
      fs.writeFileSync(file, renderReport(db, id, format));
      console.log(`Wrote ${file}`);
    } else {
      console.log(usage); process.exitCode = 1;
    }
  } catch (e) {
    console.error(`Error: ${e.message}`); process.exitCode = 1;
  } finally { db.close(); }
})();
