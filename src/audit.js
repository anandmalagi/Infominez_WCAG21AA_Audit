'use strict';
const crypto = require('node:crypto');
const { DEFAULT_TAGS, scsForTags } = require('./wcag');
const { makeEngine } = require('./engines');
const { crawl } = require('./crawler');
const { assertPublicUrl } = require('./urlGuard');
const { auditDocuments } = require('./docs/auditDocuments');
const { normalize } = require('./urlUtil');

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');

const DEFAULTS = { engine: 'playwright', maxPages: 25, maxDepth: 2, delayMs: 250, allowPrivate: false, respectRobots: true, bestPractices: false, scanDocuments: true, maxDocs: 50, maxDocMb: 100 };

// Step 1: validate the URL and create queued audit + scan_run rows (so an API can return an id immediately).
async function createAudit(db, { url, title, orgId = 1, createdBy = null, ...opts }) {
  const config = { ...DEFAULTS, ...opts };
  const start = await assertPublicUrl(url, { allowPrivate: config.allowPrivate });
  const base = start.origin;
  const project = db.prepare('SELECT id FROM projects WHERE org_id=? AND base_url=?').get(orgId, base)
    || { id: db.prepare('INSERT INTO projects (org_id,name,base_url) VALUES (?,?,?)').run(orgId, start.hostname, base).lastInsertRowid };
  const auditId = db.prepare('INSERT INTO audits (project_id,title,config_json,created_by) VALUES (?,?,?,?)')
    .run(project.id, title || `Automated scan of ${start.hostname}`, JSON.stringify({ ...config, startUrl: start.toString() }), createdBy).lastInsertRowid;
  return { auditId: Number(auditId), startUrl: start.toString() };
}

// Step 2: crawl, scan, persist findings. Safe to call again on the same audit to re-scan (regression tracking).
async function executeAudit(db, auditId, { log = () => {} } = {}) {
  const audit = db.prepare('SELECT * FROM audits WHERE id=?').get(auditId);
  const cfg = JSON.parse(audit.config_json);
  const tags = cfg.bestPractices ? [...DEFAULT_TAGS, 'best-practice'] : DEFAULT_TAGS;
  const engine = makeEngine(cfg.engine, { tags });

  db.prepare("UPDATE audits SET status='running', started_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), error=NULL WHERE id=?").run(auditId);
  const runId = Number(db.prepare('INSERT INTO scan_runs (audit_id,engine) VALUES (?,?)').run(auditId, cfg.engine).lastInsertRowid);

  const upsertPage = db.prepare(`INSERT INTO pages (audit_id,url,normalized_url,title,http_status,content_type,depth,discovered_from_id,last_scan_run_id)
    VALUES (@audit_id,@url,@normalized,@title,@status,@ct,@depth,@parent_id,@run)
    ON CONFLICT(audit_id,normalized_url) DO UPDATE SET title=excluded.title, http_status=excluded.http_status,
      content_type=excluded.content_type, last_scan_run_id=excluded.last_scan_run_id RETURNING id`);
  const pageIdByNorm = (n) => (db.prepare('SELECT id FROM pages WHERE audit_id=? AND normalized_url=?').get(auditId, n) || {}).id || null;
  const upsertRule = db.prepare('INSERT OR REPLACE INTO rules (rule_id,description,help,help_url) VALUES (?,?,?,?)');
  const linkRule = db.prepare('INSERT OR IGNORE INTO rule_criteria (rule_id,sc_id) VALUES (?,?)');
  const upsertFinding = db.prepare(`INSERT INTO findings (audit_id,page_id,rule_id,result_type,impact,status,fingerprint,first_seen_scan_run_id,last_seen_scan_run_id)
    VALUES (@audit,@page,@rule,@type,@impact,@status,@fp,@run,@run)
    ON CONFLICT(audit_id,fingerprint) DO UPDATE SET impact=excluded.impact, last_seen_scan_run_id=excluded.last_seen_scan_run_id,
      status=CASE WHEN findings.status='fixed' THEN excluded.status ELSE findings.status END RETURNING id`);
  const insNode = db.prepare('INSERT INTO finding_nodes (finding_id,selector,html_snippet,failure_summary) VALUES (?,?,?,?)');

  let pagesScanned = 0; let pagesFailed = 0; let violationNodes = 0; let incompleteNodes = 0; let axeVersion = null;
  const scannedPageIds = [];

  const persistPage = db.transaction((p) => {
    const r = p.result;
    const pageId = upsertPage.get({
      audit_id: auditId, url: p.url, normalized: p.normalized, title: r && r.title || null, status: r ? r.status : null,
      ct: r ? r.contentType : null, depth: p.depth || 0, parent_id: p.parent ? pageIdByNorm(p.parent) : null, run: runId,
    }).id;
    const ax = r && r.axe;
    db.prepare('INSERT INTO page_scans (scan_run_id,page_id,duration_ms,violations,incomplete,passes,inapplicable,error) VALUES (?,?,?,?,?,?,?,?)')
      .run(runId, pageId, p.durationMs || null, ax ? ax.violations.length : 0, ax ? ax.incomplete.length : 0, ax ? ax.passes : 0, ax ? ax.inapplicable : 0, p.error || null);
    if (!ax) { if (p.error) pagesFailed++; return; }
    pagesScanned++; scannedPageIds.push(pageId); axeVersion = axeVersion || ax.axeVersion;
    for (const [type, list] of [['violation', ax.violations], ['incomplete', ax.incomplete]]) {
      for (const f of list) {
        upsertRule.run(f.id, f.description, f.help, f.helpUrl);
        for (const sc of scsForTags(f.tags)) linkRule.run(f.id, sc);
        const findingId = upsertFinding.get({
          audit: auditId, page: pageId, rule: f.id, type, impact: f.impact, status: type === 'violation' ? 'open' : 'needs_review',
          fp: sha1(`${f.id}|${p.normalized}|${type}`), run: runId,
        }).id;
        db.prepare('DELETE FROM finding_nodes WHERE finding_id=?').run(findingId);
        for (const n of f.nodes) insNode.run(findingId, n.selector, n.html, n.summary);
        if (type === 'violation') violationNodes += f.nodes.length; else incompleteNodes += f.nodes.length;
      }
    }
  });

  const persistDoc = db.prepare(`INSERT OR IGNORE INTO documents (audit_id,url,normalized_url,kind,found_on_page_id) VALUES (?,?,?,?,?)`);

  try {
    await engine.open();
    const crawlResult = await crawl({
      startUrl: cfg.startUrl, engine, maxPages: cfg.maxPages, maxDepth: cfg.maxDepth, delayMs: cfg.delayMs,
      guard: { allowPrivate: cfg.allowPrivate }, respectRobots: cfg.respectRobots, log,
      onPage: async (p) => persistPage(p),
      onDocument: async (d) => persistDoc.run(auditId, d.url, d.normalized, d.kind, pageIdByNorm(d.parent)),
    });
    for (const u of crawlResult.leftover || []) {
      db.prepare('INSERT OR IGNORE INTO pages (audit_id,url,normalized_url,depth) VALUES (?,?,?,1)').run(auditId, u, normalize(u));
    }
    const cs = crawlResult.stats;
    log(`Crawl finished: ${crawlResult.scanned} page(s) scanned. Links: ${cs.sameSiteLinks} same-site, ${cs.documentLinks} document, ${cs.externalLinks} external. Robots skips: ${cs.skippedByRobots}.`);
    if (cs.redirectedTo) log(`Warning: start address redirected to ${cs.redirectedTo}`);
    if (cs.blockSignals) log('Warning: the site may be blocking automated access. Results may be incomplete.');
    if (crawlResult.scanned <= 3 && cfg.maxPages > 3) log(`Coverage warning: only ${crawlResult.scanned} page(s) were scanned. Check the log above before relying on this result.`);
    if (Array.isArray(cfg.secondOpinion) && cfg.secondOpinion.length) {
      const { RUNNERS } = require('./second');
      const scannedPages = db.prepare(`SELECT pg.id, pg.url FROM pages pg WHERE pg.audit_id=? AND EXISTS (SELECT 1 FROM page_scans ps WHERE ps.page_id=pg.id AND ps.error IS NULL)
        ORDER BY pg.depth, pg.url LIMIT ?`).all(auditId, cfg.secondOpinionPages || 5);
      for (const pg of scannedPages) {
        for (const eng of cfg.secondOpinion) {
          if (!RUNNERS[eng]) { log(`unknown second-opinion engine: ${eng}`); continue; }
          log(`second opinion [${eng}] ${pg.url}`);
          const r = await RUNNERS[eng](pg.url);
          db.prepare('INSERT INTO second_opinions (audit_id,page_id,engine,ok,issue_count,result_json,error) VALUES (?,?,?,?,?,?,?)')
            .run(auditId, pg.id, eng, r.ok ? 1 : 0, r.ok ? r.issueCount : null, r.ok ? JSON.stringify(r) : null, r.ok ? null : r.error);
        }
      }
    }
    if (cfg.scanDocuments !== false) {
      const dr = await auditDocuments(db, auditId, { maxDocs: cfg.maxDocs, maxBytes: (cfg.maxDocMb || 100) * 1048576, timeoutMs: 120000, guard: { allowPrivate: cfg.allowPrivate }, delayMs: cfg.delayMs, log });
      log(`documents: ${dr.checked} checked, ${dr.notChecked} not checked (see report), ${dr.skippedMedia} media for manual review`);
    }
    db.transaction(() => {
      // Findings on pages re-scanned this run that did not recur are fixed.
      if (scannedPageIds.length) {
        db.prepare(`UPDATE findings SET status='fixed' WHERE audit_id=? AND last_seen_scan_run_id<>? AND status IN ('open','needs_review')
          AND page_id IN (${scannedPageIds.map(() => '?').join(',')})`).run(auditId, runId, ...scannedPageIds);
      }
      db.prepare(`UPDATE scan_runs SET status='completed', finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), pages_scanned=?, pages_failed=?,
        violation_count=?, incomplete_count=?, engine_version=?, axe_version=? WHERE id=?`)
        .run(pagesScanned, pagesFailed, violationNodes, incompleteNodes, `${engine.name} ${engine.version || ''}`.trim(), axeVersion, runId);
      db.prepare("UPDATE audits SET status='completed', completed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(auditId);
    })();
    return { auditId, runId, pagesScanned, pagesFailed, violationNodes, incompleteNodes, coverageWarning: crawlResult.scanned <= 3 && cfg.maxPages > 3 };
  } catch (e) {
    db.prepare("UPDATE scan_runs SET status='failed', error=?, finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?").run(e.message, runId);
    db.prepare("UPDATE audits SET status='failed', error=? WHERE id=?").run(e.message, auditId);
    throw e;
  } finally { await engine.close(); }
}
module.exports = { createAudit, executeAudit, DEFAULTS };
