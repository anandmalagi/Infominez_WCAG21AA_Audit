'use strict';
const { PLAN, assessmentFeeFor, deadlineFor } = require('./config/titleII');
const { documentsAudited } = require('./documentsAudited');

// Risk score 0-100 = web part (0-50) + document part (0-50). Automated, not a legal or conformance measure.
//   web part:  50 * (1 - exp(-weighted/60)), weighted = sum over open violation elements of impact weight
//   doc part:  50 * (documents with at least one issue / documents checked)
// Bands: <25 Low, <50 Moderate, <75 High, otherwise Severe.
function band(score) { return score < 25 ? 'Low' : score < 50 ? 'Moderate' : score < 75 ? 'High' : 'Severe'; }

function computeRisk(db, auditId, entity = {}) {
  const w = PLAN.impactWeights;
  const webRows = db.prepare(`SELECT f.rule_id, f.impact, COUNT(n.id) AS nodes FROM findings f JOIN finding_nodes n ON n.finding_id=f.id
    WHERE f.audit_id=? AND f.result_type='violation' AND f.status='open' GROUP BY f.rule_id, f.impact`).all(auditId);
  let weighted = 0; let webHours = 0; let webElements = 0;
  for (const r of webRows) {
    weighted += r.nodes * (w[r.impact] ?? 1);
    webHours += r.nodes * (PLAN.webHoursPerElement[r.rule_id] ?? PLAN.webHoursDefault);
    webElements += r.nodes;
  }
  const webScore = 50 * (1 - Math.exp(-weighted / 60));

  const docsAll = documentsAudited(db, auditId).filter((d) => !d.external);
  const docs = docsAll.filter((d) => d.state === 'checked' || d.state === 'not_checked').map((d) => ({ ...d, est_price_usd: d.estPrice, units: d.units }));
  const checked = docs.filter((d) => d.state === 'checked');
  const withIssues = checked.filter((d) => d.issues.length > 0);
  const docScore = checked.length ? 50 * (withIssues.length / checked.length) : 0;
  const docCost = docs.reduce((s, d) => s + (d.est_price_usd || 0), 0);
  const docUnits = docs.reduce((s, d) => s + (d.units || 0), 0);
  const webCost = webHours * PLAN.pricing.webHourlyUsd;
  const { low, high } = PLAN.rangeFactors;
  const total = webCost + docCost;
  const score = Math.round(webScore + docScore);
  const fee = assessmentFeeFor(entity);

  return {
    score, band: band(score), webScore: Math.round(webScore), docScore: Math.round(docScore),
    webElements, webHours: Math.round(webHours * 10) / 10,
    docsChecked: checked.length, docsWithIssues: withIssues.length, docsMediaForReview: db.prepare(
      "SELECT COUNT(*) c FROM documents WHERE audit_id=? AND audit_status='manual_review' AND kind IN ('video','audio')").get(auditId).c,
    docUnits, docCost: Math.round(docCost),
    costLow: Math.round(total * low), costHigh: Math.round(total * high),
    webCost: Math.round(webCost), assessmentFee: fee,
    deadline: deadlineFor(entity),
    byTier: docs.reduce((m, d) => { m[d.tier || 'unknown'] = (m[d.tier || 'unknown'] || 0) + 1; return m; }, {}),
    docsNotChecked: docs.filter((d) => d.state === 'not_checked').length,
  };
}
module.exports = { computeRisk, band };
