'use strict';
const axeCore = require('axe-core');
const { SC, PRINCIPLES, IMPACTS, DEFAULT_TAGS, scsForTags } = require('./wcag');

const NODE_DISPLAY_LIMIT = 50;
const impactRank = (i) => IMPACTS.indexOf(i);

// Which success criteria can axe test at all? (the rest can only be verified by a person)
function automatedCoverage() {
  const map = new Map();
  for (const r of axeCore.getRules(DEFAULT_TAGS)) for (const sc of scsForTags(r.tags)) map.set(sc, (map.get(sc) || 0) + 1);
  return map;
}

function buildReportData(db, auditId) {
  const audit = db.prepare(`SELECT a.*, p.name AS project_name, p.base_url FROM audits a JOIN projects p ON p.id=a.project_id WHERE a.id=?`).get(auditId);
  if (!audit) throw new Error(`Audit ${auditId} not found`);
  const run = db.prepare('SELECT * FROM scan_runs WHERE audit_id=? ORDER BY id DESC LIMIT 1').get(auditId) || {};
  const config = JSON.parse(audit.config_json);

  const rows = db.prepare(`SELECT f.id, f.rule_id, f.result_type, f.impact, f.status, pg.url AS page_url, pg.id AS page_id,
      r.help, r.description, r.help_url, (SELECT group_concat(sc_id) FROM rule_criteria rc WHERE rc.rule_id=f.rule_id) AS scs
    FROM findings f JOIN pages pg ON pg.id=f.page_id JOIN rules r ON r.rule_id=f.rule_id
    WHERE f.audit_id=? AND f.status IN ('open','needs_review')`).all(auditId);
  const nodesOf = db.prepare('SELECT selector, html_snippet AS html, failure_summary AS summary FROM finding_nodes WHERE finding_id=?');
  const nodeCount = db.prepare('SELECT COUNT(*) c FROM finding_nodes WHERE finding_id=?');

  // Group per rule: the unit a developer fixes.
  const groups = new Map();
  for (const f of rows) {
    const key = `${f.result_type}:${f.rule_id}`;
    if (!groups.has(key)) groups.set(key, { rule: f.rule_id, type: f.result_type, impact: f.impact, help: f.help, description: f.description, helpUrl: f.help_url,
      scs: f.scs ? f.scs.split(',').sort() : [], pages: [], nodeTotal: 0, nodes: [] });
    const g = groups.get(key);
    if (impactRank(f.impact) < impactRank(g.impact)) g.impact = f.impact;
    const total = nodeCount.get(f.id).c;
    g.pages.push({ url: f.page_url, nodes: total });
    g.nodeTotal += total;
    for (const n of nodesOf.all(f.id)) if (g.nodes.length < NODE_DISPLAY_LIMIT) g.nodes.push({ ...n, page: f.page_url });
  }
  const all = [...groups.values()].sort((a, b) => impactRank(a.impact) - impactRank(b.impact) || b.nodeTotal - a.nodeTotal);
  const violations = all.filter((g) => g.type === 'violation');
  const review = all.filter((g) => g.type === 'incomplete');

  // Criteria matrix. Deliberately has no "pass" state: automation cannot prove conformance.
  const automated = automatedCoverage();
  const criteria = SC.map((s) => {
    const failing = violations.filter((g) => g.scs.includes(s.id));
    const pending = review.filter((g) => g.scs.includes(s.id));
    let status = 'manual';
    if (failing.length) status = 'fail';
    else if (pending.length) status = 'review';
    else if (automated.has(s.id)) status = 'clean';
    return { ...s, principle: PRINCIPLES[s.id[0]], status, rules: failing.map((g) => g.rule), automatedRules: automated.get(s.id) || 0 };
  });

  const pages = db.prepare(`SELECT pg.id, pg.url, pg.title, pg.http_status AS status, pg.depth,
      (SELECT error FROM page_scans ps WHERE ps.page_id=pg.id ORDER BY ps.id DESC LIMIT 1) AS error
    FROM pages pg WHERE pg.audit_id=? ORDER BY pg.depth, pg.url`).all(auditId);
  const perPage = db.prepare(`SELECT f.impact, COUNT(n.id) AS c FROM findings f JOIN finding_nodes n ON n.finding_id=f.id
    WHERE f.page_id=? AND f.result_type='violation' AND f.status='open' GROUP BY f.impact`);
  for (const p of pages) { p.counts = Object.fromEntries(IMPACTS.map((i) => [i, 0])); for (const r of perPage.all(p.id)) p.counts[r.impact] = r.c; }

  const documents = db.prepare(`SELECT d.url, d.kind, d.audit_status AS status, pg.url AS found_on FROM documents d LEFT JOIN pages pg ON pg.id=d.found_on_page_id WHERE d.audit_id=? ORDER BY d.kind, d.url`).all(auditId);
  const fixed = db.prepare("SELECT COUNT(*) c FROM findings WHERE audit_id=? AND status='fixed'").get(auditId).c;

  const impactNodes = Object.fromEntries(IMPACTS.map((i) => [i, violations.filter((g) => g.impact === i).reduce((s, g) => s + g.nodeTotal, 0)]));
  const tally = (st) => criteria.filter((c) => c.status === st).length;
  return {
    generatedAt: new Date().toISOString(),
    audit: { id: audit.id, title: audit.title, status: audit.status, standard: audit.standard, project: audit.project_name, baseUrl: audit.base_url, startedAt: audit.started_at, completedAt: audit.completed_at },
    scan: { engine: run.engine, engineVersion: run.engine_version, axeVersion: run.axe_version, pagesScanned: run.pages_scanned, pagesFailed: run.pages_failed, config },
    summary: { impactNodes, reviewNodes: review.reduce((s, g) => s + g.nodeTotal, 0), reviewCritical: review.filter((g) => g.impact === 'critical').reduce((s, g) => s + g.nodeTotal, 0), reviewKinds: review.length, failingRules: violations.length, criteriaFailing: tally('fail'), criteriaReview: tally('review'), criteriaClean: tally('clean'), criteriaManual: tally('manual'), fixedSinceEarlierRuns: fixed },
    criteria, violations, review, pages, documents,
  };
}
module.exports = { buildReportData, NODE_DISPLAY_LIMIT };
