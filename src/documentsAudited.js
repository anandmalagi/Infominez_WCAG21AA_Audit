'use strict';
// Every document the crawl found, with its status: checked, not checked (and why), external, or media.
const { baseHost } = require('./crawler');
const { DOC_ISSUE_TEXT } = require('./config/titleII');
const { DOC_KINDS } = require('./docs');

const REASON = {
  too_large: 'File is larger than the check limit (raise it with --max-doc-mb)',
  timeout: 'Download took too long',
  http_error: 'Link returned a server error or the file is missing',
  blocked: 'Address is not allowed for scanning',
  network: 'Network error during download',
  not_checked: 'Not checked',
};

function documentsAudited(db, auditId) {
  const cfg = JSON.parse(db.prepare('SELECT config_json FROM audits WHERE id=?').get(auditId).config_json);
  const startHost = baseHost(new URL(cfg.startUrl).hostname);
  const rows = db.prepare(`SELECT d.id, d.url, d.kind, d.audit_status, pg.url AS found_on, dc.tier, dc.issues_json, dc.error, dc.units, dc.est_price_usd
    FROM documents d LEFT JOIN document_checks dc ON dc.document_id=d.id LEFT JOIN pages pg ON pg.id=d.found_on_page_id
    WHERE d.audit_id=? ORDER BY d.kind, d.url`).all(auditId);
  return rows.map((r) => {
    let host = ''; try { host = baseHost(new URL(r.url).hostname); } catch { /* keep blank */ }
    const external = host !== startHost;
    const issues = JSON.parse(r.issues_json || '[]');
    let state;
    if (!DOC_KINDS.includes(r.kind)) state = 'media';
    else if (!r.tier) state = 'pending';
    else if (r.tier === 'not_checked') state = 'not_checked';
    else state = 'checked';
    return {
      url: r.url, kind: r.kind, foundOn: r.found_on || '', external, state, tier: r.tier,
      issues, units: r.units, estPrice: r.est_price_usd,
      reason: state === 'not_checked' ? (REASON[issues[0]] || r.error || 'Not checked') : (state === 'pending' ? 'Not checked: document limit reached for this scan' : (state === 'media' ? 'Video or audio: needs a person to check captions and description' : '')),
      issueText: issues.map((i) => (DOC_ISSUE_TEXT[i] || i)),
    };
  });
}
module.exports = { documentsAudited };
