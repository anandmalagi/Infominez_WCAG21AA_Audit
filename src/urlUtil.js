'use strict';
const DOC_EXT = { pdf: 'pdf', doc: 'docx', docx: 'docx', xls: 'xlsx', xlsx: 'xlsx', ppt: 'pptx', pptx: 'pptx', odt: 'odt', ods: 'ods', odp: 'odp' };
const MEDIA_EXT = { mp4: 'video', webm: 'video', mov: 'video', m4v: 'video', mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio' };
const SKIP_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico', 'zip', 'gz', 'tar', 'exe', 'dmg', 'css', 'js', 'json', 'xml', 'csv', 'txt', 'woff', 'woff2']);
const TRACKING = /^(utm_|fbclid$|gclid$|mc_eid$|_ga$)/i;

function normalize(raw) {
  const u = new URL(raw);
  u.hash = '';
  u.hostname = u.hostname.toLowerCase();
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.toString();
}

// -> { type: 'page' | 'document' | 'skip', kind? }
function classify(raw) {
  let u;
  try { u = new URL(raw); } catch { return { type: 'skip' }; }
  if (!/^https?:$/.test(u.protocol)) return { type: 'skip' };
  const ext = (u.pathname.match(/\.([a-z0-9]{2,5})$/i) || [])[1]?.toLowerCase();
  if (ext && DOC_EXT[ext]) return { type: 'document', kind: DOC_EXT[ext] };
  if (ext && MEDIA_EXT[ext]) return { type: 'document', kind: MEDIA_EXT[ext] };
  if (ext && SKIP_EXT.has(ext)) return { type: 'skip' };
  return { type: 'page' };
}
const sameOrigin = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

module.exports = { normalize, classify, sameOrigin };
