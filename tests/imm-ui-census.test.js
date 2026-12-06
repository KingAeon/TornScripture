const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(process.env.TSIMM_TEST_SCRIPT || path.join(__dirname, '..', 'TornScripture-Item-Market-Margin.user.js'), 'utf8');

// Run the entire existing watchlist owner and its delegated click handler with
// inert timers. This models a first tap with no usable book decoration host.
function fixture(traders = []) {
  const elements = new Map();
  const listeners = [];
  const timers = new Map();
  const storage = new Map([['tornscripture-imm-traders-v1', JSON.stringify(traders)]]);
  let serial = 0;
  class Element {
    constructor() { this.dataset = {}; this.style = {}; this.innerHTML = ''; this.isConnected = true; }
    appendChild(child) { elements.set(child.id, child); }
    remove() { elements.delete(this.id); this.isConnected = false; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
  }
  const document = {
    body: new Element(), head: new Element(),
    getElementById(id) { return elements.get(id) || null; },
    createElement() { return new Element(); },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
  };
  const context = vm.createContext({
    document, Element, console,
    window: { addEventListener() {} },
    location: { href: 'https://www.torn.com/index.php', hostname: 'www.torn.com', hash: '' },
    localStorage: {
      getItem(k) { return storage.get(k) || null; },
      setItem(k, v) { storage.set(k, String(v)); }, removeItem(k) { storage.delete(k); },
    },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    setTimeout(fn) { const id = ++serial; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); }, setInterval() {},
    MutationObserver: class { observe() {} },
    state: { traders }, EARLY_CAPTURE_NOTICE: null,
    traderBookRenderGeneration() { return 7; },
    traderBookDecorationHost() { return null; },
    isWeav3rPriceListUrl(v) { return /^https:\/\/(www\.)?weav3r.dev\/pricelist\//.test(v); },
    isTornExchangePriceListUrl(v) { return /^https:\/\/(www\.)?tornexchange.com\/prices\//.test(v); },
  });
  for (const name of ['APP', 'IMM_LAYERS', 'MUSEUM_SET_DEFINITIONS']) {
    const start = source.indexOf(`  const ${name} = Object.freeze({`);
    vm.runInContext(source.slice(start, source.indexOf('\n  });', start) + 6), context);
  }
  const start = source.indexOf('(() => {', source.indexOf('ITEM-CENTRIC WATCHLIST MODULE'));
  vm.runInContext(source.slice(start, source.lastIndexOf('\n  }\n\n})();')), context);
  assert.equal(listeners.length, 1, 'existing watchlist click delegation booted');
  function click(attribute, value = '') {
    const button = { dataset: { [attribute.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]: value } };
    const event = {
      target: { closest(selector) { return selector === `[data-${attribute}]` ? button : null; } },
      preventDefault() {}, stopImmediatePropagation() {},
    };
    for (const fn of listeners) fn(event);
  }
  return {
    click, storage, elements, context,
    dialog: () => elements.get('tsimm-trader-refresh-dialog'),
    flush() { const pending = [...timers.values()]; timers.clear(); for (const fn of pending) fn(); },
  };
}

function trader(id, hours = 100, disposition = 'normal', url = `https://weav3r.dev/pricelist/${id}`) {
  return { id: String(id), userId: id, name: `Trader ${id}`, disposition, pricePageUrl: url,
    pricePageCapturedAt: new Date(Date.now() - hours * 3600000).toISOString() };
}

test('first Price Check click opens the existing dialog synchronously without a decoration host or capture writes', () => {
  const f = fixture([trader(101), trader(102, 2), trader(103, 100, 'avoid'), trader(104, 100, 'hidden'), trader(105, 100, 'normal', '')]);
  const before = [...f.storage];
  f.click('watch-bulk-open');
  assert.ok(f.dialog(), 'first click must display Census before any scheduled book pass');
  assert.match(f.dialog().innerHTML, /Saved traders<\/span><strong>5/);
  assert.match(f.dialog().innerHTML, /Supported price pages<\/span><strong>2/);
  assert.match(f.dialog().innerHTML, /data-watch-bulk-start="stale" >START 1/);
  assert.match(f.dialog().innerHTML, /data-watch-bulk-start="all" >START 2/);
  assert.deepEqual([...f.storage], before, 'opening is read-only, including queue and trader data');
});

test('repeated clicks reuse one modal; close survives delayed stale decoration and reopen cycles', () => {
  const f = fixture();
  f.click('watch-bulk-open');
  const first = f.dialog();
  assert.ok(first);
  for (let i = 0; i < 3; i++) {
    f.click('watch-bulk-open');
    assert.equal(f.dialog(), first);
  }
  f.click('watch-bulk-cancel');
  f.flush();
  f.context.window.__TSIMM_WATCHLIST_API__.decorateBook(1);
  assert.equal(f.dialog(), undefined, 'no latent open flag after dismissal');
  f.click('watch-bulk-open');
  assert.ok(f.dialog());
  assert.notEqual(f.dialog(), first);
  assert.match(f.dialog().innerHTML, /data-watch-bulk-start="stale" disabled/);
  assert.match(f.dialog().innerHTML, /data-watch-bulk-start="all" disabled/);
});

test('72 hour freshness, eligibility and disabled stale/all actions remain distinct', () => {
  const f = fixture([trader(101, 71.9), trader(102, 72.1), trader(103, 0, 'hidden')]);
  f.click('watch-bulk-open');
  assert.ok(f.dialog());
  assert.match(f.dialog().innerHTML, /Fresh within 72h<\/span><strong>1/);
  assert.match(f.dialog().innerHTML, /Stale or missing<\/span><strong>1/);
  assert.match(f.dialog().innerHTML, /Avoided \/ hidden<\/span><strong>1/);
  const fresh = fixture([trader(104, 1)]);
  fresh.click('watch-bulk-open');
  assert.ok(fresh.dialog());
  assert.match(fresh.dialog().innerHTML, /data-watch-bulk-start="stale" disabled/);
  assert.match(fresh.dialog().innerHTML, /data-watch-bulk-start="all" >START 1/);
});
