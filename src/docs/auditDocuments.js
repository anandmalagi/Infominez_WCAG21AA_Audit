'use strict';
const { DOC_KINDS, checkDocument } = require('./index');
const { fetchDocument } = require('./fetchDoc');
const { verapdfAvailable, runVerapdf } = require('./verapdf');

// Check every PDF and Office document found by the crawl that has not been checked yet.
// Media files are recorded for manual review (captions and audio description need a person).
async function auditDocuments(db, auditId, { maxDocs = 50, maxBytes, timeoutMs, guard = {}, delayMs = 250, log = () => {} } = {}) {
  const docs = db.prepare(`SELECT id, url, kind FROM documents WHERE audit_id=? AND id NOT IN (SELECT document_id FROM document_checks) ORDER BY id`).all(auditId);
  const media = docs.filter((d) => !DOC_KINDS.includes(d.kind));
  for (const m of media) db.prepare("UPDATE documents SET audit_status='manual_review' WHERE id=? AND audit_status='pending'").run(m.id);
  const todo = docs.filter((d) => DOC_KINDS.includes(d.kind)).slice(0, maxDocs);
  const vpdf = await verapdfAvailable();
  if (vpdf) log(`veraPDF found: ${vpdf}`); else log('veraPDF not installed: PDF/UA validation not run');
  const save = db.prepare(`INSERT INTO document_checks (document_id,bytes,units,units_are_estimates,tagged,has_title,has_lang,has_forms,likely_scanned,encrypted,
      images_without_alt,tables_without_header,tier,unit_price_usd,est_price_usd,issues_json,error,verapdf_compliant,verapdf_failed_rules)
    VALUES (@document_id,@bytes,@units,@est,@tagged,@title,@lang,@forms,@scanned,@encrypted,@img,@tbl,@tier,@unit,@price,@issues,@error,@vc,@vf)`);
  let checked = 0; let notChecked = 0;
  for (const d of todo) {
    log(`doc  [${d.kind}] ${d.url}`);
    const r = await checkDocument(d, { guard, maxBytes, timeoutMs });
    const c = r.c || {};
    const issues = [...(r.issues || [])];
    let vc = null; let vf = null;
    if (vpdf && d.kind === 'pdf' && r.c && !r.encrypted && r.tier !== 'blocked') {
      try {
        const buf = await fetchDocument(d.url, { guard, maxBytes, timeoutMs });
        const v = await runVerapdf(buf);
        vc = v.compliant; vf = v.failedRules;
        if (v.error) log(`veraPDF error: ${v.error}`);
      } catch (e) { log(`veraPDF skipped: ${e.message}`); }
    }
    if (r.tier === 'not_checked') notChecked++; else checked++;
    if (r.error) log(`  not checked: ${r.error}`);
    save.run({
      document_id: d.id, bytes: r.bytes ?? null, units: r.units ?? null, est: r.unitsAreEstimates ? 1 : 0,
      tagged: r.c ? (c.tagged ? 1 : 0) : null, title: r.c ? (c.hasTitle ? 1 : 0) : null, lang: r.c ? (c.hasLang ? 1 : 0) : null,
      forms: r.c ? (c.hasForms ? 1 : 0) : null, scanned: r.c ? (c.likelyScanned ? 1 : 0) : null,
      encrypted: r.c ? (c.encrypted ? 1 : 0) : (r.tier === 'blocked' ? 1 : 0),
      img: r.c ? c.imagesWithoutAlt ?? null : null, tbl: r.c ? c.tablesWithoutHeader ?? null : null,
      tier: r.tier || null, unit: r.unitPrice ?? null, price: r.estPrice ?? null, issues: JSON.stringify(issues), error: r.error || null,
      vc, vf,
    });
    const status = r.tier === 'not_checked' ? 'skipped' : (issues.length ? 'manual_review' : 'scanned');
    db.prepare('UPDATE documents SET audit_status=? WHERE id=?').run(status, d.id);
    if (delayMs) await new Promise((res) => setTimeout(res, delayMs));
  }
  const remaining = docs.length - media.length - todo.length;
  return { checked, notChecked, skippedMedia: media.length, remaining, verapdf: vpdf };
}
module.exports = { auditDocuments };
