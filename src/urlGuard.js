'use strict';
// SSRF protection: a SaaS scanner fetches URLs on behalf of strangers, so it must never reach
// internal networks or cloud-metadata endpoints. Called for every URL before it is fetched.
const dns = require('node:dns').promises;
const net = require('node:net');

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = ip.toLowerCase();
  if (l.startsWith('::ffff:')) return isPrivateIp(l.slice(7));
  return l === '::1' || l === '::' || l.startsWith('fc') || l.startsWith('fd') || l.startsWith('fe80');
}

async function assertPublicUrl(raw, { allowPrivate = false } = {}) {
  let url;
  try { url = new URL(raw); } catch { throw new Error(`Invalid URL: ${raw}`); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error(`Only http(s) URLs are allowed, got ${url.protocol}`);
  if (allowPrivate) return url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error(`Blocked: ${host} resolves to a private or internal address`);
  return url;
}
module.exports = { assertPublicUrl, isPrivateIp };
