'use strict';
// Production engine: real Chromium, so layout, CSS, JavaScript and contrast rules all work.
const { UA, shapeAxe } = require('./common');

class PlaywrightEngine {
  constructor({ tags, viewport = { width: 1280, height: 800 } }) {
    this.name = 'playwright';
    this.tags = tags;
    this.viewport = viewport;
  }
  async open() {
    const { chromium } = require('playwright');
    this.browser = await chromium.launch();
    this.version = this.browser.version();
    this.context = await this.browser.newContext({ viewport: this.viewport, userAgent: UA });
  }
  async scanPage(url) {
    const { AxeBuilder } = require('@axe-core/playwright');
    const page = await this.context.newPage();
    try {
      const resp = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
      const status = resp ? resp.status() : null;
      const contentType = resp ? resp.headers()['content-type'] || '' : '';
      if (!/html/i.test(contentType)) return { status, contentType, finalUrl: page.url(), nonHtml: true, links: [] };
      const title = await page.title();
      const links = await page.$$eval('a[href]', (as) => as.map((a) => a.href));
      const axe = shapeAxe(await new AxeBuilder({ page }).withTags(this.tags).analyze());
      return { status, contentType, finalUrl: page.url(), title, links, axe };
    } finally {
      await page.close();
    }
  }
  async close() { if (this.browser) await this.browser.close(); }
}
module.exports = { PlaywrightEngine };
