'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalize, classify } = require('../src/urlUtil');
const { assertPublicUrl, isPrivateIp } = require('../src/urlGuard');
const { scsForTags, tagToSc, SC } = require('../src/wcag');
const { esc } = require('../src/report');

test('WCAG 2.1 A+AA contains exactly 50 success criteria', () => {
  assert.equal(SC.length, 50);
});
test('axe tags map to success criteria', () => {
  assert.equal(tagToSc('wcag143'), '1.4.3');
  assert.equal(tagToSc('wcag1410'), '1.4.10');
  assert.deepEqual(scsForTags(['wcag2aa', 'wcag21aa', 'wcag412', 'cat.text']), ['4.1.2']);
});
test('URL normalisation strips fragments, tracking params and trailing slashes', () => {
  assert.equal(normalize('HTTP://Example.com/a/?utm_source=x&b=1#top'), 'http://example.com/a?b=1');
});
test('document and media links are classified', () => {
  assert.deepEqual(classify('https://x.gov/a.PDF'), { type: 'document', kind: 'pdf' });
  assert.deepEqual(classify('https://x.gov/v.mp4'), { type: 'document', kind: 'video' });
  assert.equal(classify('https://x.gov/logo.png').type, 'skip');
  assert.equal(classify('mailto:a@b.c').type, 'skip');
});
test('SSRF guard blocks private and metadata addresses', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1']) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  await assert.rejects(assertPublicUrl('http://127.0.0.1/'), /private/);
  await assert.rejects(assertPublicUrl('http://169.254.169.254/latest/meta-data/'), /private/);
  await assert.rejects(assertPublicUrl('file:///etc/passwd'), /http/);
});
test('HTML escaping protects the report', () => {
  assert.equal(esc('<img onerror="x">'), '&lt;img onerror=&quot;x&quot;&gt;');
});
