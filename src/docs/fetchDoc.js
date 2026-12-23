'use strict';
const { assertPublicUrl } = require('../urlGuard');
const { UA } = require('../engines/common');

// Typed errors so the report can say WHY a file was not checked (size, timeout, server error...).
function typed(code, message) { const e = new Error(message); e.code = code; return e; }

async function fetchDocument(url, { maxBytes = 100 * 1024 * 1024, timeoutMs = 120000, guard = {} } = {}) {
  try { await assertPublicUrl(url, guard); } catch (e) { throw typed('blocked', e.message); }
  let resp;
  try {
    resp = await fetch(url, { redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const timedOut = e.name === 'TimeoutError' || e.name === 'AbortError';
    throw typed(timedOut ? 'timeout' : 'network', timedOut ? `Download took longer than ${Math.round(timeoutMs / 1000)} seconds` : `Network error: ${e.message}`);
  }
  if (!resp.ok) throw typed('http_error', `Server returned HTTP ${resp.status}`);
  const declared = Number(resp.headers.get('content-length') || 0);
  if (declared > maxBytes) throw typed('too_large', `File is ${Math.round(declared / 1048576)} MB, above the ${Math.round(maxBytes / 1048576)} MB check limit`);
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length > maxBytes) throw typed('too_large', `File is ${Math.round(buf.length / 1048576)} MB, above the ${Math.round(maxBytes / 1048576)} MB check limit`);
  return buf;
}
module.exports = { fetchDocument };
