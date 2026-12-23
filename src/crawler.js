'use strict';
const { assertPublicUrl } = require('./urlGuard');
const { normalize, classify } = require('./urlUtil');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "www.example.gov" and "example.gov" are the same site. Anything else is not followed.
const baseHost = (h) => String(h || '').toLowerCase().replace(/^www\./, '');
const hostOf = (u) => { try { return baseHost(new URL(u).hostname); } catch { return ''; } };
const sameSite = (u, host) => !!host && hostOf(u) === host;
const BLOCK_TEXT = /access denied|request blocked|just a moment|attention required|are you a robot|captcha|you have been blocked/i;

async function loadRobots(origin) {
  try {
    const resp = await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) return () => true;
    const disallow = [];
    let applies = false;
    for (const line of (await resp.text()).split(/\r?\n/)) {
      const [k, ...rest] = line.split('#')[0].split(':');
      const key = (k || '').trim().toLowerCase(); const val = rest.join(':').trim();
      if (key === 'user-agent') applies = val === '*';
      else if (applies && key === 'disallow' && val) disallow.push(val);
    }
    return (p) => !disallow.some((d) => p.startsWith(d));
  } catch { return () => true; }
}

// Breadth-first crawl of one site. Pages go to onPage; PDFs/Office/media links go to onDocument.
// Returns counts so the caller can report how much of the site was actually reached.
async function crawl({ startUrl, engine, maxPages = 25, maxDepth = 2, delayMs = 250, guard = {}, respectRobots = true, onPage, onDocument, log = () => {} }) {
  const origin = new URL(startUrl).origin;
  const host = hostOf(startUrl);
  const allowed = respectRobots ? await loadRobots(origin) : () => true;
  const queue = [{ url: startUrl, depth: 0, parent: null }];
  const seen = new Set([normalize(startUrl)]);
  const docs = new Set();
  const stats = { pageLinks: 0, sameSiteLinks: 0, documentLinks: 0, externalLinks: 0, skippedByRobots: 0, blockSignals: 0, redirectedTo: null, pageErrors: 0 };
  let scanned = 0;

  while (queue.length && scanned < maxPages) {
    const item = queue.shift();
    const normalized = normalize(item.url);
    try { await assertPublicUrl(item.url, guard); } catch (e) { stats.pageErrors++; log(`  skipped ${item.url}: ${e.message}`); await onPage({ ...item, normalized, error: e.message }); continue; }
    if (!allowed(new URL(item.url).pathname)) { stats.skippedByRobots++; log(`skip (robots.txt) ${item.url}`); continue; }

    log(`scan [d${item.depth}] ${item.url}`);
    let result; let error;
    const t0 = Date.now();
    try { result = await engine.scanPage(item.url); } catch (e) { error = e.message; }
    scanned++;
    await onPage({ ...item, normalized, result, error, durationMs: Date.now() - t0 });

    if (error) { stats.pageErrors++; log(`  error: ${error}`); continue; }
    if (!result) continue;
    if (result.nonHtml) { log(`  not an HTML page (${result.contentType || 'unknown type'}), links not read`); continue; }

    const landed = result.finalUrl || item.url;
    const landedSame = sameSite(landed, host);
    if (!landedSame) { stats.redirectedTo = landed; log(`  note: this address redirected to ${landed}, a different site. Its links are not followed.`); }
    log(`  page: status=${result.status} title="${String(result.title || '').slice(0, 80)}" links on page=${result.links.length}`);
    if ((result.status && [401, 403, 429, 503].includes(result.status)) || BLOCK_TEXT.test(result.title || '')) {
      stats.blockSignals++;
      log('  note: the site may be blocking automated access (error status or a block/challenge page). Results may be incomplete.');
    }

    if (landedSame && item.depth < maxDepth) {
      stats.pageLinks += result.links.length;
      for (const href of result.links) {
        const c = classify(href);
        if (c.type === 'skip') continue;
        const n = normalize(href);
        if (c.type === 'document') {
          stats.documentLinks++;
          if (!docs.has(n)) { docs.add(n); await onDocument({ url: href, normalized: n, kind: c.kind, parent: normalized }); }
          continue;
        }
        if (!sameSite(href, host)) { stats.externalLinks++; continue; }
        stats.sameSiteLinks++;
        if (seen.has(n)) continue;
        seen.add(n);
        queue.push({ url: href, depth: item.depth + 1, parent: normalized });
      }
      log(`  links followed: ${stats.sameSiteLinks} same-site, ${stats.documentLinks} document, ${stats.externalLinks} external (running totals)`);
    }
    if (delayMs) await sleep(delayMs);
  }
  return { scanned, remainingInQueue: queue.length, leftover: queue.map((q) => q.url), stats };
}
module.exports = { crawl, sameSite, baseHost };
