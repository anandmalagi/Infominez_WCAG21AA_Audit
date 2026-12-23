'use strict';
function makeEngine(name, opts) {
  if (name === 'playwright') return new (require('./playwright').PlaywrightEngine)(opts);
  if (name === 'jsdom') return new (require('./jsdom').JsdomEngine)(opts);
  throw new Error(`Unknown engine "${name}" (use playwright or jsdom)`);
}
module.exports = { makeEngine };
