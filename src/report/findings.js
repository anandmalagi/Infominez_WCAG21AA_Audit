'use strict';
// Findings-and-fixes report: what is wrong, where, why it matters, and what to do. Written for staff, not developers.
const { buildReportData } = require('../reportData');
const { computeRisk } = require('../risk');
const { webFix, docFix } = require('../fixes');
const { PLAN } = require('../config/titleII');
const { esc } = require('../report');
const { pagesAudited } = require('../pagesAudited');
const { documentsAudited } = require('../documentsAudited');
const { toolCapacity, toolPie } = require('./pie');

const SEVERITY = { critical: 'Critical', serious: 'High', moderate: 'Medium', minor: 'Low' };
const ORDER = { critical: 0, serious: 1, moderate: 2, minor: 3 };
const KIND = { pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel' };
const DOC_SEVERITY = { encrypted: 'High', scanned: 'High', forms: 'High', untagged: 'High', unreadable: 'High', images_no_alt: 'High',
  no_title: 'Medium', no_lang: 'Medium', tables_no_header: 'Medium', too_large: 'Medium', timeout: 'Medium', http_error: 'High', network: 'Medium', blocked: 'Medium' };

function collect(db, auditId) {
  const d = buildReportData(db, auditId);
  const nodeOf = (g) => g.nodes;
  const webItems = d.violations.map((g) => {
    const f = webFix(g.rule, g.help, g.description, g.helpUrl, (g.nodes[0] || {}).html);
    return { type: 'Automated problem', severity: SEVERITY[g.impact] || g.impact, rank: ORDER[g.impact] ?? 9, issue: f.issue,
      where: g.pages.map((p) => p.url), count: g.nodeTotal, wcag: g.scs.join(', ') || '', why: f.why, fix: f.fix, rule: g.rule, detail: nodeOf(g).length };
  });
  const reviewItems = d.review.map((g) => {
    const f = webFix(g.rule, g.help, g.description, g.helpUrl, (g.nodes[0] || {}).html);
    return { type: 'Needs a person to check', severity: SEVERITY[g.impact] || g.impact, rank: ORDER[g.impact] ?? 9, issue: f.issue,
      where: g.pages.map((p) => p.url), count: g.nodeTotal, wcag: g.scs.join(', ') || '',
      why: f.why + ' The tool could not decide this automatically.', fix: f.fix, rule: g.rule, detail: nodeOf(g).length };
  });
  const docs = documentsAudited(db, auditId).filter((x) => !x.external);
  const byCode = new Map();
  for (const x of docs) for (const code of x.issues) {
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push(x.url);
  }
  const docItems = [...byCode].map(([code, urls]) => {
    const f = docFix(code);
    const isReason = ['too_large', 'timeout', 'http_error', 'blocked', 'network'].includes(code);
    return { type: isReason ? 'Document not checked' : 'Document problem', severity: DOC_SEVERITY[code] || 'Medium',
      rank: { High: 1, Medium: 2, Low: 3 }[DOC_SEVERITY[code] || 'Medium'], issue: f.issue, where: urls, count: urls.length,
      wcag: f.wcag, why: f.why, fix: f.fix, rule: code, detail: 0 };
  });
  const items = [...webItems, ...reviewItems, ...docItems].sort((a, b) => a.rank - b.rank || b.count - a.count);
  const risk = computeRisk(db, auditId, {});
  const cap = toolCapacity(d.criteria);
  return { d, items, risk, cap, docs, pa: pagesAudited(db, auditId) };
}

function renderFindingsHtml(db, auditId, entity = {}) {
  const { d, items, risk, cap, docs, pa } = collect(db, auditId);
  const name = entity.name || d.audit.project;
  const date = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const sum = d.summary;
  const problems = items.filter((i) => i.type === 'Automated problem' || i.type === 'Document problem').length;
  const toCheck = items.filter((i) => i.type === 'Needs a person to check').length;
  const criticalCheck = sum.reviewCritical;
  const rowsFor = (list) => list.map((it, i) => `
    <tr><td>${i + 1}</td><td><strong>${esc(it.severity)}</strong></td><td>${esc(it.type)}</td>
    <td>${esc(it.issue)}<br><span class="small">${esc(it.why)}</span></td>
    <td>${it.count}</td><td>${esc(it.wcag)}</td>
    <td><ul class="where">${it.where.slice(0, 8).map((u) => `<li><a href="${esc(u)}">${esc(u)}</a></li>`).join('')}${it.where.length > 8 ? `<li>and ${it.where.length - 8} more</li>` : ''}</ul></td>
    <td>${esc(it.fix)}</td></tr>`).join('');
  const top = items.slice(0, 5);
  const pageRows = pa.pages.map((p) => `<tr><td>${p.n}</td><td><a href="${esc(p.url)}">${esc(p.url)}</a></td><td>${esc(p.title)}</td><td>${p.httpStatus ?? ''}</td><td>${esc(p.result)}</td><td>${p.violations}</td></tr>`).join('')
    || '<tr><td colspan="6">No pages found.</td></tr>';
  const docRows = docs.map((x) => {
    const result = x.state === 'checked' ? (x.issues.length ? 'Problems found' : 'No automated problems')
      : x.state === 'not_checked' ? 'Not checked' : x.state === 'pending' ? 'Not checked' : x.state === 'media' ? 'Video or audio, manual review' : '';
    return `<tr><td><a href="${esc(x.url)}">${esc(x.url)}</a></td><td>${esc(KIND[x.kind] || x.kind)}</td><td>${x.units ?? ''}</td><td>${esc(result)}</td><td>${esc(x.reason)}</td></tr>`;
  }).join('') || '<tr><td colspan="5">No documents found.</td></tr>';
  const external = documentsAudited(db, auditId).filter((x) => x.external);
  const externalRows = external.map((x) => `<li><a href="${esc(x.url)}">${esc(x.url)}</a> <span class="small">(found on ${esc(x.foundOn)})</span></li>`).join('');
  const notChecked = docs.filter((x) => x.state === 'not_checked' || x.state === 'pending').length;
  const secondRows = db.prepare(`SELECT p.url, s.engine, s.ok, s.issue_count, s.error, s.result_json FROM second_opinions s JOIN pages p ON p.id=s.page_id WHERE s.audit_id=? ORDER BY p.url, s.engine`).all(auditId);
  const secondSection = secondRows.length ? `<table><thead><tr><th scope="col">Page</th><th scope="col">Tool</th><th scope="col">Result</th><th scope="col">Top items</th></tr></thead><tbody>${secondRows.map((r) => {
    const j = r.result_json ? JSON.parse(r.result_json) : null;
    const topItems = j && j.items ? j.items.slice(0, 5).map((i) => esc(i.message || i.title || i.code || i.id)).join('<br>') : '';
    const res = r.ok ? esc(r.issue_count + ' issue(s)' + (j && j.score != null ? ', score ' + j.score + '/100' : '')) : 'Not run: ' + esc(r.error || '');
    return `<tr><td>${esc(r.url)}</td><td>${esc(r.engine)}</td><td>${res}</td><td>${topItems}</td></tr>`;
  }).join('')}</tbody></table>` : '<p>No second-opinion tools were run. To add them, use <code>--second pa11y,lighthouse</code> (see the audit status report).</p>';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Infominez Website accessibility audit: findings and fixes, ${esc(name)}</title>
<style>
  body { font: 15px/1.55 system-ui, "Segoe UI", Arial, sans-serif; color:#1d1b16; max-width:72rem; margin:2rem auto; padding:0 1rem; }
  h1 { font-size:1.6rem; margin:.2rem 0; } h2 { font-size:1.2rem; margin-top:2rem; border-bottom:1px solid #d9d4c7; padding-bottom:.3rem; }
  table { width:100%; border-collapse:collapse; font-size:.9rem; margin:.5rem 0 1.5rem; }
  th, td { border-bottom:1px solid #d9d4c7; padding:.45rem .5rem; text-align:left; vertical-align:top; }
  th { background:#f4f1e6; }
  .small { color:#4a463d; font-size:.86rem; } .meta { color:#4a463d; }
  .where { margin:0; padding-left:1rem; font-size:.84rem; overflow-wrap:anywhere; }
  .cards { display:flex; flex-wrap:wrap; gap:.7rem; margin:1rem 0; } .cards div { border:1px solid #d9d4c7; padding:.6rem .9rem; border-radius:4px; min-width:9rem; }
  .cards strong { display:block; font-size:1.35rem; }
  .note { background:#f4f1e6; border-left:4px solid #7a6a00; padding:.6rem .9rem; font-size:.9rem; }
  .warn { background:#fbeee9; border-left:4px solid #8a1c10; padding:.6rem .9rem; font-size:.92rem; }
  figure.pie { display:flex; flex-wrap:wrap; gap:1.2rem; align-items:flex-start; margin:1rem 0; }
  figure.pie svg { flex:0 0 220px; } figure.pie figcaption { flex:1 1 20rem; font-size:.92rem; }
  .pie-table { flex:1 1 100%; } .swatch { display:inline-block; width:.9rem; height:.9rem; margin-right:.4rem; vertical-align:middle; border-radius:2px; }
  a:focus-visible { outline:3px solid #1f5fbf; outline-offset:2px; }
</style></head>
<body>
<header>
  <p class="meta">${esc(PLAN.vendorName)} &middot; ${esc(date)}</p>
  <h1>Infominez Website accessibility audit: ${esc(name)}</h1>
  <p class="meta">Website: <a href="${esc(d.audit.baseUrl)}">${esc(d.audit.baseUrl)}</a> &middot; Standard: WCAG 2.1 Level A and AA &middot; Deadline: ${esc(risk.deadline.date)}</p>
</header>

<h2>How this audit was done</h2>
${toolPie(cap)}

<div class="cards" role="list">
  <div role="listitem"><strong>${risk.score}/100</strong>Risk score (${esc(risk.band)})</div>
  <div role="listitem"><strong>${pa.scanned} of ${pa.pages.length}</strong>Web pages scanned</div>
  <div role="listitem"><strong>${risk.docsChecked} of ${risk.docsChecked + notChecked}</strong>Documents checked</div>
  <div role="listitem"><strong>${problems}</strong>Automated problems</div>
  <div role="listitem"><strong>${toCheck}</strong>Items for a person to check${criticalCheck ? ` (${criticalCheck} critical elements)` : ''}</div>
  <div role="listitem"><strong>$${risk.costLow.toLocaleString('en-US')}&ndash;$${risk.costHigh.toLocaleString('en-US')}</strong>Estimated fix cost</div>
</div>
${pa.lowCoverage ? '<p class="warn"><strong>Coverage warning:</strong> only a few pages were scanned, so this report does not describe the whole site.</p>' : ''}
${pa.limitReached ? `<p class="warn"><strong>Sample only:</strong> the page limit was reached. ${pa.notScanned} page(s) were found but not scanned. This is a sample, not a full audit of the site.</p>` : ''}
${notChecked ? `<p class="warn"><strong>${notChecked} document(s) were not checked.</strong> They are listed below with the reason.</p>` : ''}

<h2>Fix these first</h2>
<ol>${top.map((it) => `<li><strong>${esc(it.issue)}</strong> (${esc(it.type)}, ${it.count} instance${it.count === 1 ? '' : 's'}): ${esc(it.fix)}</li>`).join('') || '<li>No automated problems found.</li>'}</ol>

<h2>All findings and recommended fixes</h2>
<p class="small">Automated problems are confirmed by a rule. Items marked "Needs a person to check" were flagged but could not be decided automatically.</p>
<table><thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Type</th><th scope="col">Problem</th><th scope="col">Count</th><th scope="col">WCAG</th><th scope="col">Where</th><th scope="col">Recommended fix</th></tr></thead>
<tbody>${rowsFor(items) || '<tr><td colspan="8">No problems found by automated checks.</td></tr>'}</tbody></table>

<h2>Pages audited</h2>
<p>${pa.scanned} of ${pa.pages.length} page(s) were scanned.${pa.limitReached ? ` The page limit of ${pa.limit} was reached, so the site may have more pages that were not checked.` : ''}</p>
<table><thead><tr><th scope="col">#</th><th scope="col">Page</th><th scope="col">Title</th><th scope="col">HTTP</th><th scope="col">Result</th><th scope="col">Open problems</th></tr></thead><tbody>${pageRows}</tbody></table>

<h2>Documents</h2>
<p>${risk.docsChecked} checked, ${notChecked} not checked${external.length ? `, ${external.length} hosted on another organization's site (listed separately)` : ''}.</p>
<table><thead><tr><th scope="col">File</th><th scope="col">Type</th><th scope="col">Pages or units</th><th scope="col">Result</th><th scope="col">Reason</th></tr></thead><tbody>${docRows}</tbody></table>
${external.length ? `<h3>Hosted on another organization's site</h3><p class="small">The county cannot change these files. Ask the hosting organization, or link to an accessible copy.</p><ul>${externalRows}</ul>` : ''}

<h2>Second-opinion checks (optional tools)</h2>
${secondSection}

<h2>Important limits</h2>
<p class="note">This is an automated scan. It finds many common problems but not all of them, and it does not certify that the site or any document meets WCAG 2.1 AA or the ADA. Keyboard use, screen reader behaviour, captions and PDF reading order need a person to check. Cost figures are planning estimates, not quotes. This report is not legal advice.</p>
</body></html>`;
}

function renderFindingsCsv(db, auditId) {
  const { items } = collect(db, auditId);
  const esc2 = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['severity', 'type', 'problem', 'count', 'wcag', 'where', 'recommended_fix'].join(',')];
  for (const it of items) rows.push([it.severity, it.type, it.issue, it.count, it.wcag, it.where.join(' | '), it.fix].map(esc2).join(','));
  return rows.join('\n') + '\n';
}
module.exports = { renderFindingsHtml, renderFindingsCsv, collect };
