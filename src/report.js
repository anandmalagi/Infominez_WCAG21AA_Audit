'use strict';
const { buildReportData } = require('./reportData');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS_LABEL = { fail: 'Fails', review: 'Needs review', clean: 'No automated failures', manual: 'Manual testing required' };

function renderHtml(d) {
  const crit = d.criteria.map((c) => `<tr>
      <td>${esc(c.id)}</td><td>${esc(c.name)}</td><td>${esc(c.level)}</td>
      <td class="st st-${c.status}">${esc(STATUS_LABEL[c.status])}</td>
      <td>${c.rules.length ? c.rules.map((r) => `<code>${esc(r)}</code>`).join(' ') : '&mdash;'}</td></tr>`).join('\n');

  const findings = d.violations.map((g, i) => `
    <section class="finding" aria-labelledby="f${i}">
      <h3 id="f${i}"><span class="impact impact-${esc(g.impact)}">${esc(g.impact)}</span> ${esc(g.help)} <code>${esc(g.rule)}</code></h3>
      <p>${esc(g.description)} ${g.helpUrl ? `<a href="${esc(g.helpUrl)}">Guidance</a>` : ''}</p>
      <p>WCAG: ${g.scs.map(esc).join(', ') || 'n/a'} &middot; ${g.nodeTotal} element(s) on ${g.pages.length} page(s)</p>
      <table><caption>Affected elements (first ${d.nodeLimit} shown)</caption>
        <thead><tr><th scope="col">Page</th><th scope="col">Element</th><th scope="col">Problem</th></tr></thead>
        <tbody>${g.nodes.map((n) => `<tr><td><a href="${esc(n.page)}">${esc(n.page)}</a></td>
          <td><code>${esc(n.selector)}</code><br><code class="snip">${esc(n.html)}</code></td>
          <td>${esc(n.summary)}</td></tr>`).join('')}</tbody></table>
    </section>`).join('\n');

  const review = d.review.map((g) => `<li><code>${esc(g.rule)}</code> ${esc(g.help)} (${g.nodeTotal} element(s)) &middot; WCAG ${g.scs.map(esc).join(', ') || 'n/a'}</li>`).join('\n');
  const pages = d.pages.map((p) => `<tr><td><a href="${esc(p.url)}">${esc(p.url)}</a></td><td>${esc(p.status ?? '')}</td>
      <td>${p.error ? `Error: ${esc(p.error)}` : 'Scanned'}</td>
      <td>${['critical','serious','moderate','minor'].map((i) => p.counts[i]).join(' / ')}</td></tr>`).join('\n');
  const docs = d.documents.map((x) => `<tr><td><a href="${esc(x.url)}">${esc(x.url)}</a></td><td>${esc(x.kind)}</td><td>${esc(x.status)}</td><td>${esc(x.found_on || '')}</td></tr>`).join('\n');
  const s = d.summary;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.audit.title)} - accessibility report</title>
<style>
  :root { --ink:#1d1b16; --paper:#fbfaf6; --rule:#d9d4c7; --crit:#8a1c10; --ser:#b4501a; --mod:#7a6a00; --min:#44566a; --ok:#2d6a3e; }
  body { font: 16px/1.6 Georgia, "Times New Roman", serif; color:var(--ink); background:var(--paper); max-width:72rem; margin:2rem auto; padding:0 1.25rem; }
  h1 { font-size:2rem; margin-bottom:.25rem; } h2 { border-bottom:1px solid var(--rule); padding-bottom:.25rem; margin-top:2.5rem; }
  table { border-collapse:collapse; width:100%; margin:.75rem 0 1.5rem; font-size:.92rem; }
  th, td { border-bottom:1px solid var(--rule); padding:.4rem .5rem; text-align:left; vertical-align:top; }
  caption { text-align:left; font-style:italic; padding-bottom:.3rem; }
  code { font: .85em ui-monospace, Menlo, Consolas, monospace; overflow-wrap:anywhere; }
  .snip { display:inline-block; max-width:100%; white-space:pre-wrap; color:#4a463d; }
  .meta { color:#4a463d; } .finding { margin-bottom:2rem; }
  .impact { font: .8rem system-ui, sans-serif; text-transform:none; padding:.1rem .45rem; border-radius:3px; color:#fff; }
  .impact-critical{background:var(--crit)} .impact-serious{background:var(--ser)} .impact-moderate{background:var(--mod)} .impact-minor{background:var(--min)}
  .st-fail{color:var(--crit);font-weight:bold} .st-review{color:var(--mod)} .st-clean{color:var(--ok)} .st-manual{color:#4a463d;font-style:italic}
  .counts { display:flex; flex-wrap:wrap; gap:1rem; margin:1rem 0; } .counts div { border:1px solid var(--rule); padding:.6rem .9rem; min-width:8rem; }
  .counts strong { display:block; font-size:1.5rem; }
  .limits { border-left:4px solid var(--mod); padding:.5rem 1rem; background:#f4f1e6; }
  a:focus-visible, summary:focus-visible { outline:3px solid #1f5fbf; outline-offset:2px; }
</style></head>
<body>
<header>
  <p class="meta">Automated WCAG 2.1 AA scan &middot; ${esc(d.audit.project)}</p>
  <h1>${esc(d.audit.title)}</h1>
  <p class="meta">Base URL: <a href="${esc(d.audit.baseUrl)}">${esc(d.audit.baseUrl)}</a><br>
  Generated ${esc(d.generatedAt)} &middot; Engine ${esc(d.scan.engine)} ${esc(d.scan.engineVersion || '')} &middot; axe-core ${esc(d.scan.axeVersion || '')}</p>
</header>

<p class="limits"><strong>Scope and limits.</strong> This report covers automated checks on ${d.scan.pagesScanned} HTML page(s) found by crawling from the base URL.
Automated tools detect only part of WCAG 2.1 AA. Criteria marked "Manual testing required" have not been verified, and a "No automated failures" result is not a conformance statement.
Conformance requires manual keyboard, screen reader and zoom testing, plus review of PDFs, documents and media. This report is not legal advice.</p>

<h2>Summary</h2>
<div class="counts" role="list">
  <div role="listitem"><strong>${s.impactNodes.critical}</strong>critical elements</div>
  <div role="listitem"><strong>${s.impactNodes.serious}</strong>serious elements</div>
  <div role="listitem"><strong>${s.impactNodes.moderate}</strong>moderate elements</div>
  <div role="listitem"><strong>${s.impactNodes.minor}</strong>minor elements</div>
  <div role="listitem"><strong>${s.criteriaFailing}</strong>criteria failing</div>
  <div role="listitem"><strong>${s.criteriaReview}</strong>criteria to review</div>
  <div role="listitem"><strong>${s.criteriaManual}</strong>criteria manual only</div>
  <div role="listitem"><strong>${s.fixedSinceEarlierRuns}</strong>fixed since earlier run</div>
</div>

<h2>Success criteria (WCAG 2.1 Level A and AA)</h2>
<table><thead><tr><th scope="col">SC</th><th scope="col">Name</th><th scope="col">Level</th><th scope="col">Automated result</th><th scope="col">Rules</th></tr></thead>
<tbody>${crit}</tbody></table>

<h2>Violations</h2>
${findings || '<p>No automated violations found.</p>'}

<h2>Needs review (incomplete)</h2>
<p>axe could not decide these automatically. A tester must check them.</p>
<ul>${review || '<li>None.</li>'}</ul>

<h2>Pages</h2>
<table><thead><tr><th scope="col">URL</th><th scope="col">HTTP</th><th scope="col">Result</th><th scope="col">Open violations (critical / serious / moderate / minor)</th></tr></thead><tbody>${pages}</tbody></table>

<h2>Documents and media found (not yet audited)</h2>
<table><thead><tr><th scope="col">URL</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col">Linked from</th></tr></thead><tbody>${docs || '<tr><td colspan="4">None found.</td></tr>'}</tbody></table>
</body></html>`;
}

function renderReport(db, auditId, format = 'html') {
  const data = buildReportData(db, auditId);
  data.nodeLimit = require('./reportData').NODE_DISPLAY_LIMIT;
  if (format === 'json') return JSON.stringify(data, null, 2);
  if (format === 'html') return renderHtml(data);
  throw new Error(`Unknown report format: ${format}`);
}
module.exports = { renderReport, renderHtml, esc };
