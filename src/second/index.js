'use strict';
// Optional second-opinion tools. Each runs only if its command is installed. None of these runners were executed
// in the build environment (no browser available there). Parsers follow each tool's documented JSON output.
// Install on macOS (once): npm install -g pa11y lighthouse   (Lighthouse also needs Google Chrome installed)
const { execFile } = require('node:child_process');

function run(cmd, args, { timeout = 120000 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, maxBuffer: 50 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || ''), notInstalled: !!(err && err.code === 'ENOENT') });
    });
  });
}
async function version(cmd, args = ['--version']) {
  const r = await run(cmd, args, { timeout: 30000 });
  if (r.err && !r.stdout) return null;
  return r.stdout.trim().split('\n')[0] || 'installed';
}

// Pa11y: JSON array of issues. Exit code 2 means issues were found, so judge by output, not exit code.
function parsePa11y(stdout) {
  const list = JSON.parse(stdout);
  if (!Array.isArray(list)) throw new Error('Pa11y output is not a list');
  const issues = list.map((i) => ({ type: i.type, code: i.code, message: i.message, selector: i.selector || '' }));
  return { issueCount: issues.length, errors: issues.filter((i) => i.type === 'error').length,
    warnings: issues.filter((i) => i.type === 'warning').length, items: issues.slice(0, 20) };
}
async function runPa11y(url) {
  const r = await run('pa11y', [url, '--standard', 'WCAG2AA', '--reporter', 'json', '--timeout', '60000']);
  if (r.notInstalled) return { ok: false, error: 'Pa11y is not installed. Install it with: npm install -g pa11y' };
  try { return { ok: true, ...parsePa11y(r.stdout) }; }
  catch (e) { return { ok: false, error: `Pa11y did not produce readable output: ${(r.stderr || e.message).slice(0, 300)}` }; }
}

// Lighthouse: accessibility category. Failing audits have score < 1.
function parseLighthouse(json) {
  const lhr = typeof json === 'string' ? JSON.parse(json) : json;
  const cat = lhr.categories && lhr.categories.accessibility;
  if (!cat) throw new Error('No accessibility category in Lighthouse output');
  const failing = Object.values(lhr.audits || {})
    .filter((a) => a.score !== null && a.score !== undefined && a.score < 1 && a.scoreDisplayMode !== 'notApplicable' && a.scoreDisplayMode !== 'manual')
    .map((a) => ({ id: a.id, title: a.title, score: a.score }));
  return { score: Math.round((cat.score || 0) * 100), issueCount: failing.length, items: failing.slice(0, 20) };
}
async function runLighthouse(url) {
  const r = await run('lighthouse', [url, '--only-categories=accessibility', '--output=json', '--output-path=stdout', '--quiet', '--chrome-flags=--headless'], { timeout: 180000 });
  if (r.notInstalled) return { ok: false, error: 'Lighthouse is not installed. Install it with: npm install -g lighthouse (Google Chrome also required)' };
  try { return { ok: true, ...parseLighthouse(r.stdout) }; }
  catch (e) { return { ok: false, error: `Lighthouse did not produce readable output: ${(r.stderr || e.message).slice(0, 300)}` }; }
}

const RUNNERS = { pa11y: runPa11y, lighthouse: runLighthouse };

// Inventory of every tool, automated or manual, for the audit status report.
async function toolInventory() {
  const [pa11y, lighthouse, verapdf] = await Promise.all([version('pa11y'), version('lighthouse'), version('verapdf')]);
  return {
    automated: [
      { name: 'Playwright with Chromium', free: 'Yes, open source', mode: 'Used in this tool', use: 'Renders each page for the checks.', status: 'Used' },
      { name: 'axe-core (Deque)', free: 'Yes, open source', mode: 'Used in this tool', use: 'Main rule-based website checks, mapped to WCAG 2.1 A and AA.', status: 'Used' },
      { name: 'pdf-lib, adm-zip', free: 'Yes, open source', mode: 'Used in this tool', use: 'PDF and Office structure checks.', status: 'Used' },
      { name: 'veraPDF (PDF/UA validator)', free: 'Yes, open source (needs Java)', mode: 'Optional in this tool', use: 'PDF/UA-1 validation of every PDF.', status: verapdf ? `Installed: ${verapdf}` : 'Not installed' },
      { name: 'Pa11y (HTML_CodeSniffer WCAG2AA)', free: 'Yes, open source', mode: 'Optional second opinion', use: 'Second check of sampled pages using a different rule engine.', status: pa11y ? `Installed: ${pa11y}` : 'Not installed' },
      { name: 'Google Lighthouse (accessibility only)', free: 'Yes, open source', mode: 'Optional second opinion', use: 'Accessibility score and failing audits for sampled pages. Needs Chrome.', status: lighthouse ? `Installed: ${lighthouse}` : 'Not installed' },
    ],
    manual: [
      { name: 'axe DevTools (browser extension)', free: 'Free tier', mode: 'Manual', use: 'Run on each sampled page, then review issues it finds. Uses the same axe-core engine as this tool.' },
      { name: 'WAVE (WebAIM, browser extension)', free: 'Free extension; WAVE API needs a key and has usage limits', mode: 'Manual', use: 'Visual overlay of errors, alerts and structure on each sampled page.' },
      { name: 'Microsoft Accessibility Insights', free: 'Yes, free (Windows, Chrome, Edge)', mode: 'Manual', use: 'FastPass automated checks, then guided assessment for keyboard and screen reader tests.' },
      { name: 'NVDA screen reader', free: 'Yes, open source (Windows)', mode: 'Manual', use: 'Screen reader test of each sampled page and form.' },
      { name: 'JAWS screen reader', free: 'Commercial (Windows); demo mode available', mode: 'Manual', use: 'Second screen reader test, the one most government users rely on.' },
      { name: 'VoiceOver (built into macOS, Cmd+F5)', free: 'Yes, included with macOS', mode: 'Manual', use: 'Screen reader test on the Mac, including Safari.' },
      { name: 'PAC (PDF Accessibility Checker)', free: 'Yes, free (Windows desktop app)', mode: 'Manual', use: 'Checks and guides for PDF/UA issues, reading order and tags. Check the current platform support on its site.' },
      { name: 'Adobe Acrobat Pro (Accessibility tools)', free: 'Paid', mode: 'Manual', use: 'Reading order, tags, alt text and form fields in PDFs. Used to fix files.' },
    ],
    notUsed: [
      { name: 'Python crawlers (Scrapy and similar)', reason: 'The Node crawler already renders JavaScript sites through Playwright. A second language would add upkeep without new checks.' },
    ],
  };
}

module.exports = { RUNNERS, runPa11y, runLighthouse, parsePa11y, parseLighthouse, toolInventory, version };
