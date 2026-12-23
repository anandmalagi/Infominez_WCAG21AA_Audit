'use strict';
// Optional PDF/UA validation with veraPDF (open source, Java). Runs only if the `verapdf` command is installed.
// Install on macOS: download the installer from https://verapdf.org, then confirm with `verapdf --version`.
// The parser below was written from veraPDF's JSON report layout and has not been run against real veraPDF output
// in the build environment. If the output does not parse, the result is recorded as "error", never as a pass.
const { execFile } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');

let cached;
function verapdfAvailable() {
  if (cached !== undefined) return Promise.resolve(cached);
  return new Promise((resolve) => {
    execFile('verapdf', ['--version'], { timeout: 15000 }, (err, stdout) => {
      cached = err ? null : String(stdout).trim().split('\n')[0];
      resolve(cached);
    });
  });
}

function runVerapdf(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpdf-'));
  const file = path.join(dir, 'doc.pdf');
  fs.writeFileSync(file, buf);
  return new Promise((resolve) => {
    execFile('verapdf', ['--flavour', 'ua1', '--format', 'json', file], { timeout: 120000, maxBuffer: 50 * 1024 * 1024 }, (err, stdout) => {
      fs.rmSync(dir, { recursive: true, force: true });
      try {
        const report = JSON.parse(String(stdout));
        const v = report.report.jobs[0].validationResult[0];
        resolve({ compliant: v.compliant === true ? 1 : 0, failedRules: v.details ? v.details.failedRules : null, error: null });
      } catch (e) {
        resolve({ compliant: null, failedRules: null, error: `veraPDF output not understood: ${e.message}` });
      }
    });
  });
}
module.exports = { verapdfAvailable, runVerapdf };
