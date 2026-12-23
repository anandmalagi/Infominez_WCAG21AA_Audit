'use strict';
// Lightweight fallback engine (no browser binary needed): static HTML + axe-core inside jsdom.
// Limits: no layout/CSS rendering, so colour-contrast and visibility-based rules are skipped,
// and client-side-rendered content is not seen. Use for CI smoke tests and constrained hosts.
const { JSDOM } = require('jsdom');
const axeCore = require('axe-core');
const { UA, shapeAxe } = require('./common');

class JsdomEngine {
  constructor({ tags }) { this.name = 'jsdom'; this.tags = tags; this.version = require('jsdom/package.json').version; this.limited = true; }
  async open() {}
  async scanPage(url) {
    const resp = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
    const contentType = resp.headers.get('content-type') || '';
    const finalUrl = resp.url || url;
    if (!/html/i.test(contentType)) return { status: resp.status, contentType, finalUrl, nonHtml: true, links: [] };
    const html = await resp.text();
    const dom = new JSDOM(html, { url: finalUrl, runScripts: 'outside-only', pretendToBeVisual: true });
    try {
      const { window } = dom;
      window.eval(axeCore.source);
      const raw = await window.axe.run(window.document, {
        runOnly: { type: 'tag', values: this.tags },
        rules: { 'color-contrast': { enabled: false } },
        resultTypes: ['violations', 'incomplete', 'passes'],
      });
      const axe = shapeAxe(JSON.parse(JSON.stringify(raw)));
      const links = [...window.document.querySelectorAll('a[href]')].map((a) => { try { return new URL(a.getAttribute('href'), finalUrl).href; } catch { return null; } }).filter(Boolean);
      return { status: resp.status, contentType, finalUrl, title: window.document.title, links, axe };
    } finally { dom.window.close(); }
  }
  async close() {}
}
module.exports = { JsdomEngine };
