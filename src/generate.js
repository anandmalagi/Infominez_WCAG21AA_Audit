'use strict';
// Writes every report for one audit into a folder. Used by the UI and batch runs.
const fs = require('node:fs');
const path = require('node:path');
const { renderReport } = require('./report');
const { buildExecutive } = require('./report/executive');
const { renderFindingsHtml, renderFindingsCsv } = require('./report/findings');
const { renderAuditStatus } = require('./report/auditStatus');
const { toolInventory } = require('./second');

async function writeAllReports(db, auditId, outDir, entity = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const tools = await toolInventory();
  const files = {
    'findings-and-fixes.html': renderFindingsHtml(db, auditId, entity),
    'findings-and-fixes.csv': renderFindingsCsv(db, auditId),
    'audit-status.html': renderAuditStatus(db, auditId, entity, { tools }),
    'executive.html': buildExecutive(db, auditId, entity),
    'technical.html': renderReport(db, auditId, 'html'),
    'json': renderReport(db, auditId, 'json'),
  };
  const written = [];
  for (const [suffix, content] of Object.entries(files)) {
    const name = suffix === 'json' ? `audit-${auditId}.json` : `audit-${auditId}-${suffix}`;
    fs.writeFileSync(path.join(outDir, name), content);
    written.push(name);
  }
  return written;
}
module.exports = { writeAllReports };
