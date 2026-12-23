'use strict';
// List of pages in the latest scan: scanned, failed, or found but not reached because of the page limit.
function pagesAudited(db, auditId) {
  const cfg = JSON.parse(db.prepare('SELECT config_json FROM audits WHERE id=?').get(auditId).config_json);
  const rows = db.prepare(`SELECT pg.url, pg.title, pg.http_status, pg.depth,
      (SELECT ps.violations FROM page_scans ps WHERE ps.page_id=pg.id ORDER BY ps.id DESC LIMIT 1) AS violations,
      (SELECT ps.incomplete FROM page_scans ps WHERE ps.page_id=pg.id ORDER BY ps.id DESC LIMIT 1) AS incomplete,
      (SELECT ps.error FROM page_scans ps WHERE ps.page_id=pg.id ORDER BY ps.id DESC LIMIT 1) AS error
    FROM pages pg WHERE pg.audit_id=? ORDER BY pg.depth, pg.url`).all(auditId);
  const pages = rows.map((r, i) => {
    const notScanned = r.violations === null && !r.error;
    const result = r.error ? 'Could not be scanned'
      : notScanned ? 'Found, not scanned (page limit reached)'
      : (r.violations ? 'Scanned, problems found' : 'Scanned, no automated problems');
    return { n: i + 1, url: r.url, title: r.title || '', httpStatus: r.http_status, depth: r.depth,
      violations: r.violations ?? 0, incomplete: r.incomplete ?? 0, result, error: r.error || null, notScanned };
  });
  const scanned = pages.filter((p) => !p.error && !p.notScanned);
  return { pages, limit: cfg.maxPages, scanned: scanned.length, failed: pages.filter((p) => p.error).length,
    notScanned: pages.filter((p) => p.notScanned).length,
    limitReached: pages.some((p) => p.notScanned),
    lowCoverage: scanned.length <= 3 && cfg.maxPages > 3 };
}
module.exports = { pagesAudited };
