const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = process.env.TSIMM_TEST_SCRIPT || path.join(__dirname, '..', 'TornScripture-Item-Market-Margin.user.js');
const source = new vm.Script(fs.readFileSync(script, 'utf8'), { filename: script });
const pendingKey = 'tornscripture-imm-pending-trade-sale-v1';
const apple = { id: 101, name: 'Apple', normalizedName: 'apple', marketPrice: 101 };
const pear = { id: 102, name: 'Pear', normalizedName: 'pear', marketPrice: 200 };

// Exercise the actual scan, audit and panel together, with no browser or network.
class Element {
  constructor(text = '') {
    this.innerText = this.textContent = text;
    this.childNodes = [{ nodeType: 3, textContent: text }];
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  }
  getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 24 }; }
  getAttribute() { return null; }
  querySelectorAll() { return []; }
  querySelector() { return null; }
  closest() { return null; }
  contains(node) { return this.children.includes(node); }
  appendChild(node) { this.children.push(node); node.parentElement = this; }
  remove() {}
}

function side(position, heading, items, cash) {
  const rows = items.map(text => new Element(text));
  const container = new Element([heading, cash, ...items].join('\n'));
  container.className = 'user ' + position;
  container.querySelectorAll = selector => selector === 'li.color2 div.name' ? rows : [];
  return container;
}

function page({ rows = [], catalog = [], step = 'view', cash = '$10,000 in trade',
  ownCash = 'No money in trade', received = [], market = false, completed = false, clock = {} } = {}) {
  const storage = new Map();
  const panels = new Map();
  const left = side('left', 'Your items', rows, ownCash);
  const right = side('right', 'Buyer', received, cash);
  const price = new Element('$90 (14)');
  const tile = new Element('Missing fruit\n$90 (14)');
  tile.querySelector = selector => selector === 'img' ? new Element() : null;
  tile.appendChild(price);
  const body = new Element(completed ? 'Trade was accepted and is now complete!' : '');
  body.appendChild = node => { if (node.id) panels.set(node.id, node); };
  const document = {
    body, head: new Element(), documentElement: new Element(),
    getElementById: id => panels.get(id) || null,
    createElement: () => new Element(),
    querySelector: () => null,
    querySelectorAll(selector) {
      if (market) return selector === 'span,div,p,strong,b' ? [price] : [];
      if (selector === '.trade-cont .user.left') return [left];
      if (selector === '.trade-cont .user.right') return [right];
      return [];
    },
  };
  const url = market ? 'page.php?sid=ItemMarket#/market/view=category' : 'trade.php#step=' + step + '&ID=2001';
  const context = vm.createContext({
    __TS_IMM_TEST_MODE__: true,
    document, Element, Node: { TEXT_NODE: 3 }, URL, URLSearchParams,
    location: new URL('https://www.torn.com/' + url),
    window: { innerWidth: 390, innerHeight: 844 },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key),
    },
    setTimeout() {}, clearTimeout() {}, ...clock,
  });
  source.runInContext(context);
  const imm = context.__TS_IMM_TEST_EXPORTS__;
  const { state } = imm;
  state.settings.collapsed = false;
  state.settings.showTradeExitAudit = true;
  state.settings.showTradeItemBreakdown = true;
  for (const item of catalog) {
    state.catalog.itemsByName[item.normalizedName] = item;
    state.catalog.itemsById[item.id] = item;
  }
  state.ledger.lots = [{ id: 'lot', itemId: apple.id, itemName: 'Apple', quantity: 10,
    remainingQuantity: 10, unitCost: 75, capturedAt: '2026-01-01T00:00:00Z' }];
  function scan() {
    imm.scanPage();
    const html = panels.get('tornscripture-imm-panel').innerHTML;
    return { stats: state.lastScan, text: html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') };
  }
  return { scan, imm, storage, state, document, left, right, location: context.location };
}

// Torn can render three blank native rows opposite three explicit empty rows.
// Keep the scanner's normal side queries intact so a placeholder stays unpriced.
function tradePanel(options = {}) {
  const fixture = page({ cash: 'No money in trade', ...options });
  const { document, left, right } = fixture;
  const wrapper = new Element();
  const frame = new Element();
  wrapper.appendChild(frame);
  const add = new Element();
  add.getAttribute = key => key === 'href' ? 'trade.php#step=add&ID=2001' : null;
  const ui = { columns: [left, right], controls: [add], notices: [] };
  const query = document.querySelectorAll;
  document.querySelectorAll = selector => selector === '.trade-cont' ? [frame] : query(selector);
  wrapper.querySelectorAll = selector => selector.includes('[role="alert"]') ? ui.notices : [];
  frame.querySelectorAll = selector => {
    if (selector === '.user.left, .user.right') return ui.columns;
    if (selector === 'a[href*="step=add"]') return ui.controls;
    return [];
  };
  function offer(column, lines) {
    const rows = lines.map(line => {
      const row = new Element(line ?? '');
      row.classList.contains = value => value === 'empty' && line === null;
      return row;
    });
    column.innerText = column.textContent = rows.map(row => row.innerText).join('\n');
    column.querySelectorAll = selector => {
      if (selector === 'ul.cont > li') return rows;
      if (selector === 'li.color2 div.name') return rows.filter(row => / x\d+/.test(row.innerText));
      return [];
    };
  }
  offer(left, ['No money in trade', 'No items in trade', 'No properties in trade']);
  offer(right, [null, null, null]);
  return { ...fixture, ui, offer };
}

test('a newly initiated trade with blank placeholders is open and empty, even on rescan', () => {
  const { scan, location, state, storage } = tradePanel();
  location.hash = '#/step=initiateTrade&inserter=123';
  const before = JSON.stringify(state.ledger);
  for (let n = 0; n < 2; n++) {
    const { stats, text } = scan();
    assert.match(text, /Trade open — Neither party has added an offer yet\./);
    assert.doesNotMatch(text, /not recognized|Copy diagnostics from|Side detection: not resolved|1 sides|Trade Exit Audit.*No items to audit|Record completed sale|Ledger sale state/i);
    assert.equal(stats.tradeNetCash, null);
    assert.equal(stats.tradeCompleted, false);
    assert.equal(stats.tradeSaleProfit, null);
    assert.equal(storage.has(pendingKey), false);
    assert.equal(JSON.stringify(state.ledger), before);
  }
});

test('visible offer count follows both directions and resets without declaring completion', () => {
  const { scan, left, right, offer, state } = tradePanel({ catalog: [apple] });
  const before = JSON.stringify(state.ledger);
  const empty = ['No money in trade', 'No items in trade', 'No properties in trade'];
  offer(right, empty);
  assert.match(scan().text, /Neither party has added/);
  offer(left, [empty[0], 'Apple x10', empty[2]]);
  offer(right, [null, null, null]);
  const waiting = scan();
  assert.match(waiting.text, /One party has added an offer/);
  assert.doesNotMatch(waiting.text, /not recognized|Neither party/);
  assert.equal(waiting.stats.tradeNetCash, null);
  offer(right, ['$990 in trade', empty[1], empty[2]]);
  const both = scan();
  assert.match(both.text, /Both parties have added offers/);
  assert.equal(both.stats.tradeDifference, 0);
  assert.equal(both.stats.tradeCompleted, false);
  offer(left, empty);
  assert.match(scan().text, /One party has added an offer/);
  offer(right, empty);
  assert.match(scan().text, /Neither party has added/);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('two readable empty columns keep the verified headings and the current trade identity', () => {
  const { scan, left, right, offer } = tradePanel();
  offer(right, ['No money in trade', 'No items in trade', 'No properties in trade']);
  left.querySelector = selector => selector === '.title-black' ? new Element('Your items') : null;
  right.querySelector = selector => selector === '.title-black' ? new Element('Buyer') : null;
  const { stats, text } = scan();
  assert.match(text, /Neither party has added/);
  assert.equal(stats.tradeCounterparty, 'Buyer');
  assert.equal(stats.tradeId, '2001');
  assert.equal(stats.tradeMySide, 'left');
  assert.equal(stats.tradeNetCash, null);
  assert.equal(stats.tradeCompleted, false);
});

test('missing, loading, ambiguous or stale columns cannot stand in for an empty offer', () => {
  for (const change of [
    ({ ui }) => ui.columns.pop(),
    ({ ui, left }) => ui.columns.push(left),
    ({ offer, right }) => offer(right, [null, null]),
    ({ offer, right }) => offer(right, ['', '', '']),
    ({ offer, right }) => offer(right, [null, 'Loading…', null]),
    ({ offer, left }) => offer(left, ['No money in trade', 'No items in trade', 'Villa']),
    ({ ui }) => { ui.controls.length = 0; },
    ({ ui }) => {
      const stale = new Element();
      stale.getAttribute = () => 'trade.php#step=add&ID=111';
      ui.controls.push(stale);
    },
    ({ location }) => { location.hash = '#step=view&ID=999'; },
    ({ location }) => { location.hash = '#step=add&ID=2001'; },
  ]) {
    const fixture = tradePanel();
    change(fixture);
    const { text } = fixture.scan();
    assert.doesNotMatch(text, /Neither party has added/);
    assert.match(text, /Trade sides were not recognized/);
  }
});

test('only an explicit expiration for this trade can close the preview as expired', () => {
  const { ui, scan, storage, state, document, offer, left, right } = tradePanel({ catalog: [apple] });
  const before = JSON.stringify(state.ledger);
  document.body.innerText = 'Your previous trade has expired.';
  ui.notices = [new Element('This trade has expired.')];
  assert.match(scan().text, /Neither party has added/);
  ui.controls = [];
  ui.notices = [new Element('This trade expires in 1 hour.')];
  assert.doesNotMatch(scan().text, /Trade expired/i);
  offer(left, ['No money in trade', 'Apple x10', 'No properties in trade']);
  offer(right, ['$990 in trade', 'No items in trade', 'No properties in trade']);
  ui.notices = [new Element('This trade has expired.')];
  const { stats, text } = scan();
  assert.match(text, /Trade expired/);
  assert.doesNotMatch(text, /Trade open|Record completed sale|Current route wins|Live cash vs best route/);
  assert.equal(stats.tradeCompleted, false);
  assert.equal(stats.tradeSaleProfit, null);
  assert.equal(storage.has(pendingKey), false);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('unpriced history takes priority over live pricing instructions without proving completion', () => {
  for (const completed of [true, false]) {
    const { scan } = page({ rows: ['Pear x3'], step: completed ? 'view' : 'logview', completed });
    const { text, stats } = scan();
    assert.match(text, /Past trade\. Live exit comparison is off\./);
    assert.match(text, /0 of 1 priced/);
    assert.doesNotMatch(text, /Price all items|Trade open|Current route wins/);
    assert.equal(stats.tradeCompleted, completed);
    assert.match(text, completed ? /Trade completed/ : /Trade history/);
  }
});

test('one priced type cannot absorb the entire offer or create a sale preview', () => {
  const { scan, storage, state, imm } = page({ rows: ['Apple x10', 'Pear x1'], catalog: [apple] });
  const before = JSON.stringify(state.ledger);
  const { stats, text } = scan();
  assert.equal(stats.tradeStatus, 'incomplete');
  assert.equal(stats.tradeNetCash, 10000);
  assert.equal(stats.tradeTargetTotal, 990);
  assert.equal(stats.tradeDifference, null);
  assert.equal(stats.tradeEffectivePercent, null);
  assert.equal(stats.tradeSaleProfit, null);
  assert.equal(stats.tradeLedgerFullCoverage, false);
  assert.equal(stats.tradeExitAudit.fullCoverage, false);
  assert.equal(stats.tradeExitAudit.totalTypes, 2);
  assert.equal(stats.tradeExitAudit.offerVsBest, null);
  assert.equal(stats.tradeExitAudit.potentialLeftBehind, null);
  assert.equal(stats.tradeExitAudit.items.some(i => i.currentQuote || i.actionable), false);
  assert.match(text, /1 of 2 priced/);
  assert.match(text, /[Ss]ubtotal.*\$990/);
  assert.match(text, /Trader cash minus your cash \$10,000/);
  assert.doesNotMatch(text, /Full market value|Required trader payout|SELL HERE|Current route wins|Record completed sale/);
  assert.throws(() => imm.recordTradeSale(stats), /Unmatched/);
  assert.equal(imm.savePendingTradeSaleFromStats(stats), null);
  assert.equal(storage.has(pendingKey), false);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('all eight types unpriced shows cash and coverage without inventing a dollar target', () => {
  const { scan } = page({ rows: Array.from({ length: 8 }, (_, i) => 'Fruit ' + i + ' x2'), step: 'logview' });
  const { stats, text } = scan();
  assert.equal(stats.tradeUnmatchedItems, 8);
  assert.equal(stats.tradeDifference, null);
  assert.equal(stats.tradeSaleProfit, null);
  assert.match(text, /0 of 8 priced/);
  assert.match(text, /Trader cash minus your cash \$10,000/);
  assert.doesNotMatch(text, /No items to audit|Add items to your side|\+\$10,000|Required trader payout|0\/0 fresh/);
});

test('unpriced lines prevent saved quotes or NPC payouts from producing an actionable exit', () => {
  const { scan, state } = page({ rows: ['Apple x10', 'Pear x1'], catalog: [{ ...apple, sellPrice: 120 }] });
  state.traders = [{ id: 'buyer', name: 'Buyer', normalizedName: 'buyer',
    pricePageCapturedAt: new Date().toISOString(), pricePageItems: [{ itemId: 101, unitPrice: 100 }] }];
  const { stats, text } = scan();
  assert.equal(stats.tradeExitAudit.actionableTypes, 0);
  assert.doesNotMatch(text, /SELL HERE|NPC BETTER|better elsewhere|Current route wins/i);
});

test('a catalog entry with only an NPC value is still missing its market price', () => {
  const { scan, storage } = page({ rows: ['Apple x10', 'Pear x1'],
    catalog: [apple, { ...pear, marketPrice: 0, sellPrice: 50 }] });
  const { stats } = scan();
  assert.equal(stats.tradeUnmatchedItems, 1);
  assert.equal(stats.tradeDifference, null);
  assert.equal(storage.has(pendingKey), false);
});

test('a grouped row preserves unknown quantities even if only one name resolves', () => {
  const { scan } = page({ rows: ['Apple x10 Pear x7'], catalog: [apple] });
  const { stats } = scan();
  assert.equal(stats.tradeMatchedItems, 1);
  assert.equal(stats.tradeUnmatchedItems, 1);
  assert.equal(stats.tradeUnmatched[0].quantity, 7);
  assert.equal(stats.tradeDifference, null);
});

test('a fully priced group preserves per-unit rounding and never infers a per-type quote', () => {
  const { scan } = page({ rows: ['Apple x10 Pear x7'], catalog: [apple, pear], ownCash: '$100 in trade' });
  const { stats } = scan();
  assert.equal(stats.tradeNetCash, 9900);
  assert.equal(stats.tradeTargetTotal, 10 * 99 + 7 * 198);
  assert.equal(stats.tradeDifference, 9900 - 2376);
  assert.equal(stats.tradeExitAudit.items.every(item => !item.currentQuote), true);
});

test('a single fully priced cash trade still shows a real quote, margin and preview', () => {
  const { scan, storage, imm } = page({ rows: ['Apple x10'], catalog: [apple], cash: '$990 in trade' });
  const { stats, text } = scan();
  assert.equal(stats.tradeStatus, 'good');
  assert.equal(stats.tradeDifference, 0);
  assert.equal(stats.tradeEffectivePercent, 990 / 1010 * 100);
  assert.equal(stats.tradeExitAudit.items[0].currentQuote.unitPrice, 99);
  assert.equal(stats.tradeSaleProfit, 240);
  assert.equal(stats.tradeExitAudit.fullCoverage, true);
  assert.match(text, /Current route wins/);
  // Check the existing snapshot writer independently of the page scan order.
  assert.equal(imm.savePendingTradeSaleFromStats(stats).tradeNetCash, 990);
  assert.equal(storage.has(pendingKey), true);
});

test('a past trade never becomes a fresh live offer or overwrites a pending live snapshot', () => {
  const { scan, storage } = page({ rows: ['Apple x10'], catalog: [apple], step: 'logview' });
  const { stats, text } = scan();
  assert.equal(stats.tradeCompleted, false, 'route alone cannot establish completion');
  assert.doesNotMatch(text, /live offer|Current route wins|SELL HERE|Live cash vs best route/);
  assert.equal(storage.has(pendingKey), false);
});

test('an empty manifest is distinct from missing prices even when cash is visible', () => {
  const { scan } = page();
  const { stats, text } = scan();
  assert.equal(stats.tradeStatus, 'empty');
  assert.equal(stats.tradeDifference, null);
  assert.match(text, /No items to audit/);
});

test('an unpriced completed trade cannot consume tracked quantities on repeated scans', () => {
  const { scan, state, storage } = page({ rows: ['Apple x10', 'Pear x1'], catalog: [apple], completed: true });
  const before = JSON.stringify(state.ledger);
  scan();
  assert.equal(scan().stats.tradeSaleRecorded, false);
  assert.equal(storage.has(pendingKey), false);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('empty market catalog gives one sync hint and the native tile count', () => {
  const { scan } = page({ market: true });
  const { stats } = scan();
  assert.equal(stats.categoryCandidates, 1);
  assert.equal(stats.notes.length, 1);
  assert.match(stats.notes[0], /1 (?:market )?tile.*Sync values/);
  assert.doesNotMatch(stats.notes[0], /did not match/);
});

test('genuine mismatch still appears when the catalog has data', () => {
  const { scan } = page({ market: true, catalog: [apple] });
  const { stats } = scan();
  assert.equal(stats.categoryCandidates, 1);
  assert.match(stats.notes.join(' '), /did not match/);
  assert.doesNotMatch(stats.notes.join(' '), /No catalog/);
});

test('missing cash leaves payout and profit pending without synthesizing zero proceeds', () => {
  const { scan } = page({ rows: ['Apple x10'], cash: 'No items in trade', catalog: [apple] });
  const { stats } = scan();
  assert.equal(stats.tradeStatus, 'pending');
  assert.equal(stats.tradeDifference, null);
  assert.equal(stats.tradeSaleProfit, null);
});

test('a counterparty offering items as well as money has no inferred per-unit cash quote', () => {
  const { scan } = page({ rows: ['Apple x10'], catalog: [apple], received: ['Pear x2'] });
  const { stats } = scan();
  assert.equal(stats.tradeExitAudit.items.some(item => item.currentQuote?.source === 'live trade cash'), false);
});

test('partial pricing never replaces a previously recorded profit with a projection', () => {
  const { scan, state } = page({ rows: ['Apple x10', 'Pear x1'], catalog: [apple] });
  state.ledger.sales = [{ fingerprint: 'trade:2001', id: 'saved', realizedProfit: 170, fullCoverage: true }];
  const { stats } = scan();
  assert.equal(stats.tradeSaleRecorded, true);
  assert.equal(stats.tradeSaleProfit, 170);
  assert.equal(stats.tradeDifference, null);
});

test('returning goods plus money cannot produce a cash-only sale on completion', () => {
  const { scan, state } = page({ rows: ['Apple x10'], catalog: [apple], received: ['Pear x2'], completed: true });
  const before = JSON.stringify(state.ledger);
  const { stats } = scan();
  assert.equal(stats.tradeTraderCash, 10000);
  assert.equal(stats.tradeDifference, null);
  assert.equal(stats.tradeSaleProfit, null);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('missing owner cash stays unknown even if an offer is visible', () => {
  const { scan } = page({ rows: ['Apple x10'], catalog: [apple], ownCash: '' });
  const { stats } = scan();
  assert.equal(stats.tradeNetCash, null);
  assert.equal(stats.tradeDifference, null);
  assert.equal(stats.tradeSaleProfit, null);
  assert.equal(stats.tradeExitAudit.items.some(i => i.currentQuote?.source === 'live trade cash'), false);
});

test('no money on either side cannot manufacture a winning live quote', () => {
  const { scan } = page({ rows: ['Apple x10'], catalog: [apple], cash: 'No money in trade' });
  const { stats, text } = scan();
  assert.equal(stats.tradeTraderCash, 0);
  assert.equal(stats.tradeExitAudit.sellHereCount, 0);
  assert.equal(stats.tradeExitAudit.items[0].currentQuote, null);
  assert.doesNotMatch(text, /Current route wins|✓ SELL HERE/);
});

test('a grouped name ending in a cheaper catalog name cannot be priced as that item', () => {
  const { scan } = page({ rows: ['Green Apple x10 Pear x7'], catalog: [apple, pear] });
  const { stats } = scan();
  assert.equal(stats.tradeUnmatchedItems, 1);
  assert.equal(stats.tradeMatchedItems, 1);
  assert.equal(stats.tradeDifference, null);
});

test('repeated incomplete scans can recover when missing prices arrive', () => {
  const { scan, state } = page({ rows: ['Apple x10', 'Pear x1'], catalog: [apple], cash: '$1,188 in trade' });
  assert.equal(scan().stats.tradeStatus, 'incomplete');
  assert.equal(scan().stats.tradeDifference, null);
  state.catalog.itemsByName.pear = state.catalog.itemsById[pear.id] = pear;
  const { stats, text } = scan();
  assert.equal(stats.tradeTargetTotal, 1188);
  assert.equal(stats.tradeDifference, 0);
  assert.equal(stats.tradeStatus, 'good');
  assert.match(text, /2 of 2 priced/);
  assert.doesNotMatch(text, /Market subtotal|Price all items/);
});

const finalMessage = 'Trade was accepted and is now complete!';
const missingMessage = 'No trade was found. It may have expired, in which case the goods will be returned to you within 15 minutes.';

function noticePage(message, hash = '#/step=view&ID=2001') {
  const fixture = page();
  fixture.location.hash = hash;
  const area = new Element(message);
  area.querySelectorAll = selector => selector.includes('.info-msg') ? [new Element(message)] : [];
  fixture.document.querySelector = selector => selector === '.content-wrapper' ? area : null;
  fixture.document.querySelectorAll = () => [];
  fixture.document.body.innerText = message;
  return fixture;
}

function pricedEditor(cash = '$990 in trade', clock) {
  const fixture = tradePanel({ catalog: [apple], clock });
  fixture.offer(fixture.left, ['No money in trade', 'Apple x10', 'No properties in trade']);
  fixture.offer(fixture.right, [cash, 'No items in trade', 'No properties in trade']);
  return fixture;
}

test('missing trade, empty index and unreadable page give distinct guidance', () => {
  for (const [message, hash, expected] of [
    [missingMessage, undefined, /Trade unavailable\. It may have expired/],
    ['You have no current trades.', '', /No active trades/],
    ['Loading…', undefined, /Trade sides were not recognized/],
  ]) {
    const { scan, state, storage } = noticePage(message, hash);
    const before = JSON.stringify(state.ledger);
    for (let i = 0; i < 2; i++) {
      const { text, stats } = scan();
      assert.match(text, expected);
      assert.equal(stats.tradeCompleted, false);
      if (message !== 'Loading…') assert.doesNotMatch(text, /Trade expired|not recognized|Preview|Record completed sale/);
    }
    assert.equal(storage.has(pendingKey), false);
    assert.equal(JSON.stringify(state.ledger), before);
  }
});

test('one deadline survives rescans, wakes the existing scanner and never claims expiry', () => {
  let now = Date.now();
  const tasks = new Map();
  const fixture = pricedEditor(undefined, {
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, delay) { tasks.set(fn, now + delay); return fn; },
    clearTimeout(fn) { tasks.delete(fn); },
  });
  const { scan, ui, state, location, imm } = fixture;
  const before = JSON.stringify(state.ledger);
  const deadline = now + 358 * 60000;
  ui.notices = [new Element('This trade expires in 5 hours and 58 minutes.')];
  const open = scan().stats;
  assert.equal(open.tradeStage, 'two-sided');
  now = deadline - 60000;
  assert.match(scan().text, /Trade open/);
  assert.equal(tasks.size, 1);
  const [[wake, due]] = tasks;
  assert.equal(due, deadline);
  now = due;
  tasks.delete(wake);
  wake();
  assert.equal(state.lastScan.tradeStage, 'stale');
  assert.equal(tasks.size, 0);
  const { stats, text } = scan();
  assert.match(text, /Trade status may be out of date/);
  assert.doesNotMatch(text, /Trade expired|Trade open|Preview|Record completed sale|Current route wins|under target/);
  assert.equal(stats.tradeExitAudit, null);
  assert.equal(stats.tradeSaleProfit, null);
  assert.throws(() => imm.recordTradeSale(open), /completion/i);
  assert.equal(JSON.stringify(state.ledger), before);
  location.hash = '#/step=view&ID=2002';
  ui.controls[0].getAttribute = () => 'trade.php#step=add&ID=2002';
  assert.equal(scan().stats.tradeStage, 'two-sided');
});

test('initiation uses the editor ID, and a tab returning late does not reload or restart the clock', () => {
  let now = Date.now();
  const { scan, ui, location } = tradePanel({ clock: { Date: class extends Date { static now() { return now; } } } });
  location.hash = '#/step=initiateTrade&inserter=123';
  const url = location.href;
  ui.notices = [new Element('This trade expires in 6 hours and 0 minutes')];
  assert.match(scan().text, /Neither party/);
  now += 7 * 3600000;
  assert.match(scan().text, /out of date/);
  assert.equal(location.href, url);
});

test('an unrelated message, a missing notice from another trade or an ambiguous countdown cannot close a live editor', () => {
  const { scan, ui, document, state } = pricedEditor();
  document.body.innerText = 'Chat\n' + finalMessage;
  ui.notices = [new Element(missingMessage), new Element('This trade expires in 0 minutes.'), new Element('This trade expires in 1 hour.')];
  assert.equal(scan().stats.tradeStage, 'two-sided');
  assert.equal(state.ledger.sales.length, 0);
  ui.notices = [new Element(finalMessage)];
  assert.equal(scan().stats.tradeCompleted, false);
  assert.equal(state.ledger.sales.length, 0);
});

test('one-sided and fully priced open offers cannot be booked through the sale writer', () => {
  for (const cash of ['No money in trade', '$990 in trade']) {
    const { scan, imm, state, storage } = pricedEditor(cash);
    const before = JSON.stringify(state.ledger);
    const { stats, text } = scan();
    for (const method of ['manual-completed-trade', 'manual-partial-trade', 'auto-completed-trade', 'manual-missed-sale-recovery']) {
      assert.throws(() => imm.recordTradeSale(stats, method), /completion/i);
    }
    assert.doesNotMatch(text, /Actual sale profit|Record completed sale/);
    assert.equal(stats.tradeCompleted, false);
    assert.equal(storage.has(pendingKey), false);
    assert.equal(JSON.stringify(state.ledger), before);
    if (cash.startsWith('$')) {
      assert.match(text, /Estimated sale profit \+\$240/);
      assert.equal(stats.tradeDifference, 0);
    } else {
      assert.equal(stats.tradeStatus, 'pending');
      assert.equal(stats.tradeSaleProfit, null);
      assert.equal(stats.tradeDifference, null);
      assert.doesNotMatch(text, /under target/);
    }
  }
});

test('an unconfirmed log and page-wide completion text are never proof of sale', () => {
  const { scan, state, imm, document } = page({ step: 'logview', rows: ['Apple x10'], catalog: [apple] });
  const before = JSON.stringify(state.ledger);
  document.body.innerText = 'Another trade\n' + finalMessage;
  const { stats, text } = scan();
  assert.equal(stats.tradeCompleted, false);
  assert.doesNotMatch(text, /Record completed sale|Actual sale profit/);
  assert.throws(() => imm.recordTradeSale(stats), /completion/i);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('a fresh scoped completion for the same trade records once and preserves realized profit', () => {
  const { scan, ui, state } = pricedEditor();
  scan();
  ui.controls = [];
  ui.notices = [new Element(finalMessage)];
  const first = scan();
  assert.equal(first.stats.tradeCompleted, true);
  assert.equal(first.stats.tradeSaleRecorded, true);
  assert.match(scan().text, /Actual sale profit \+\$240/);
  assert.equal(state.ledger.sales.length, 1);
  assert.equal(state.ledger.lots[0].remainingQuantity, 0);
});

test('a changed ID or vanished completion is rechecked at the point of recording', () => {
  for (const changedId of [false, true]) {
    const { imm, ui, state, location } = pricedEditor();
    ui.controls = [];
    ui.notices = [new Element(finalMessage)];
    const stats = imm.emptyScanStats();
    stats.pageType = 'trade';
    imm.scanTrade(stats);
    assert.equal(stats.tradeCompleted, true);
    if (changedId) location.hash = '#/step=view&ID=2002';
    else ui.notices = [new Element(missingMessage)];
    assert.throws(() => imm.recordTradeSale(stats), /completion/i);
    assert.equal(imm.maybeAutoRecordCompletedTrade(stats), null);
    assert.equal(state.ledger.lots[0].remainingQuantity, 10);
    assert.equal(state.ledger.sales.length, 0);
  }
});

test('even final wording cannot turn a zero or negative net payment into a sale', () => {
  for (const ownCash of ['No money in trade', '$20 in trade']) {
    const { scan, state } = page({ completed: true, rows: ['Apple x10'], catalog: [apple], ownCash, cash: 'No money in trade' });
    assert.doesNotMatch(scan().text, /Record completed sale|Actual sale profit/);
    assert.equal(state.ledger.lots[0].remainingQuantity, 10);
    assert.equal(state.ledger.sales.length, 0);
  }
});

test('a cash offer left on screen during an ID change cannot supply a current verdict', () => {
  const { location, scan, ui } = pricedEditor();
  assert.match(scan().text, /Current route wins/);
  location.hash = '#/step=view&ID=2002';
  assert.doesNotMatch(scan().text, /Current route wins|99% protected|Trade open/);
  ui.controls[0].getAttribute = () => 'trade.php#step=add&ID=2002';
  assert.match(scan().text, /Current route wins/);
});

test('a pending snapshot requires one matching trade ID even with a final notice', () => {
  const source = pricedEditor();
  const pending = source.imm.savePendingTradeSaleFromStats(source.scan().stats);
  assert.equal(pending.tradeId, '2001');
  for (const hash of ['#/step=accept2', '#/step=accept2&ID=2002', '#/step=accept2&ID=2001&ID=2002']) {
    const { scan, state, storage } = noticePage(finalMessage, hash);
    storage.set(pendingKey, JSON.stringify(pending));
    scan();
    assert.equal(state.ledger.lots[0].remainingQuantity, 10);
    assert.equal(state.ledger.sales.length, 0);
    assert.equal(storage.get(pendingKey), JSON.stringify(pending));
  }
});

test('an incomplete lot match cannot consume the covered portion of a live sale', () => {
  const { scan, state, imm } = page({ completed: true, rows: ['Apple x11'], cash: '$1,089 in trade', catalog: [apple] });
  const { text, stats } = scan();
  assert.equal(stats.tradeCompleted, true);
  assert.doesNotMatch(text, /Record completed sale/);
  assert.throws(() => imm.recordTradeSale(stats, 'manual-partial-trade'), /missing purchase lots/i);
  assert.equal(state.ledger.sales.length, 0);
  assert.equal(state.ledger.lots[0].remainingQuantity, 10);
});

test('independently reviewed missed-sale recovery still records once without a live editor', () => {
  const { imm, state } = noticePage(missingMessage);
  const recovered = {
    ...imm.emptyScanStats(), pageType: 'trade', tradeId: 'recovery-123456789',
    tradeItems: [{ itemId: 101, name: 'Apple', quantity: 10, targetEach: 99, targetTotal: 990 }],
    tradeCounterparty: 'Buyer', tradeMatchedItems: 1, tradeNetCash: 990, tradeMyCash: 0, tradeTraderCash: 990,
  };
  const method = 'manual-missed-sale-recovery';
  const sale = imm.recordTradeSale(recovered, method);
  assert.equal(sale.captureMethod, method);
  assert.equal(imm.recordTradeSale(recovered, method).id, sale.id);
  assert.equal(state.ledger.sales.length, 1);
  assert.equal(state.ledger.lots[0].remainingQuantity, 0);
});

function nativeLink(href, label = '') {
  const node = new Element(label);
  node.href = new URL(href, 'https://www.torn.com/').href;
  node.getAttribute = key => key === 'href' ? href : null;
  return node;
}

function currentList(hash = '') {
  const fixture = noticePage('', hash);
  const view = nativeLink('trade.php#step=view&ID=2001');
  const ui = { rows: [view] };
  fixture.document.querySelectorAll = selector =>
    selector.includes('ul.trades-cont.current') && selector.includes('step=view') ? ui.rows : [];
  return { ...fixture, ui };
}

test('current trades are a navigation list, even when Torn repeats a row or lists two IDs', () => {
  const { ui, scan, state, storage } = currentList();
  const before = JSON.stringify(state.ledger);
  for (const extra of [[], [nativeLink('trade.php#/step=view&ID=2001')], [nativeLink('trade.php#step=view&ID=2002')]]) {
    ui.rows = [ui.rows[0], ...extra];
    const { stats, text } = scan();
    assert.match(text, /Open a trade to inspect its offers/);
    assert.doesNotMatch(text, /Trade sides|Preview|Trade manifest|Record completed sale|Trade open|No active trades/);
    assert.equal(stats.tradeId, null);
    assert.equal(stats.tradeExitAudit, null);
    assert.equal(stats.tradeCompleted, false);
    assert.equal(storage.has(pendingKey), false);
    assert.equal(JSON.stringify(state.ledger), before);
  }
});

test('missing, hidden, unrelated or malformed links cannot hide a genuine diagnostic', () => {
  const { ui, scan, location } = currentList();
  const hidden = nativeLink('trade.php#step=view&ID=123');
  hidden.getBoundingClientRect = () => ({ width: 0, height: 0 });
  for (const row of [hidden, nativeLink('trade.php#step=logview&ID=123'), nativeLink('trade.php#step=view&ID=bad'),
    nativeLink('trade.php#step=view&ID=111&ID=222'), nativeLink('https://example.org/trade.php#step=view&ID=1')]) {
    ui.rows = [row];
    assert.match(scan().text, /Trade sides were not recognized/);
  }
  ui.rows = [nativeLink('trade.php#step=view&ID=2001')];
  location.hash = '#step=view&ID=2001';
  assert.match(scan().text, /Trade sides were not recognized/);
  location.hash = '';
  assert.match(scan().text, /Open a trade to inspect its offers/);
});

test('ordinary offer scans do not persist an unconfirmed snapshot or silently consume a withdrawn offer', () => {
  const editor = pricedEditor();
  const before = JSON.stringify(editor.state.ledger);
  assert.equal(editor.scan().stats.tradeNetCash, 990);
  assert.equal(editor.storage.has(pendingKey), false);
  editor.offer(editor.right, ['No money in trade', 'No items in trade', 'No properties in trade']);
  editor.scan();
  assert.equal(editor.storage.has(pendingKey), false);
  assert.equal(JSON.stringify(editor.state.ledger), before);
});

function armedEditor() {
  let now = Date.now();
  const memory = new Map();
  class Checkbox extends Element {}
  class Document { createTreeWalker() { return { nextNode: () => false }; } }
  const sessionStorage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key),
  };
  const f = tradePanel({ catalog: [apple], clock: {
    sessionStorage, Document, HTMLInputElement: Checkbox, NodeFilter: { SHOW_TEXT: 4 },
    Date: class extends Date { static now() { return now; } },
    MutationObserver: class { observe() {} disconnect() {} },
  } });
  Object.setPrototypeOf(f.document, Document.prototype);
  const { imm, state, ui, left, right, location, document } = f;
  state.traders = ['Alpha', 'Bravo'].map((name, i) => ({
    id: 'book-' + i, name, normalizedName: imm.normalizeName(name), userId: 101 + i,
    tradeUrl: 'https://www.torn.com/trade.php#step=start&userID=' + (101 + i),
    pricePageItems: [{ itemId: apple.id, itemName: apple.name, unitPrice: 90 + i }],
  }));
  const partner = new Element('Alpha');
  const notice = new Element('Trade has been initiated with Alpha. They have received an event. Please add items, money or properties to your trade.');
  const profile = nativeLink('profiles.php?XID=101', 'Alpha');
  notice.querySelectorAll = selector => selector.includes('profiles.php') ? [profile] : [];
  ui.notices = [notice];
  left.appendChild(ui.controls[0]);
  right.querySelector = selector => selector === '.title-black' ? partner : null;
  location.hash = '#/step=initiateTrade&inserter=444';
  const picker = (id, stats = {}) => {
    location.hash = '#step=add' + (id ? '&ID=' + id : '');
    document.body.innerText = 'Which items would you like to add to trade? Add to Trade';
    return imm.pricedTradeVerification({ tradeStage: 'item-picker', tradePickerId: id, ...stats });
  };
  function arm(i = 0) { assert.equal(imm.startPricedTrade(state.traders[i]), true); }
  return { ...f, arm, picker, notice, partner, profile, Checkbox, advance: ms => { now += ms; } };
}

test('a matching name never overrides a conflicting player ID, including in Exit Audit', () => {
  const { arm, imm, location } = armedEditor();
  arm();
  location.hash = '#step=view&ID=2001';
  const conflict = { tradeId: '2001', tradeCounterpartyId: 102, tradeCounterparty: 'Alpha' };
  assert.equal(imm.pricedTradeVerification({ ...conflict, tradeCounterpartyId: 101 }).status, 'verified');
  assert.equal(imm.pricedTradeVerification(conflict).status, 'mismatch');
  assert.equal(imm.currentTradeTrader(conflict), null);
  assert.equal(imm.currentTradeTrader({ ...conflict, tradeCounterparty: 'Bravo' }).userId, 102);
  assert.equal(imm.currentTradeTrader({ tradeCounterparty: 'Alpha' }), null);
});

test('a saved name and an unrelated profile elsewhere on the page cannot prove the live ID', () => {
  const { arm, document, imm, right, profile, location } = armedEditor();
  arm();
  const query = document.querySelectorAll;
  document.querySelectorAll = selector => selector.includes('profiles.php') ? [profile] : query(selector);
  const observed = imm.tradeSideIdentity({ heading: 'Alpha', element: right });
  assert.equal(observed.userId, null);
  location.hash = '#step=view&ID=2001';
  assert.equal(imm.pricedTradeVerification({ tradeId: '2001', tradeCounterparty: 'Alpha' }).status, 'waiting');
});

test('fresh manual arming by itself cannot verify any anonymous picker', () => {
  const { arm, picker } = armedEditor();
  arm();
  for (const id of ['2001', '2002', '', '2001&ID=2002']) assert.notEqual(picker(id).status, 'verified');
});

test('a verified empty initiation carries only to the same picker, without giving the ledger an ID', () => {
  const { arm, scan, picker, storage, state, imm, advance } = armedEditor();
  const before = JSON.stringify(state.ledger);
  arm();
  const { stats } = scan();
  assert.equal(stats.tradeStage, 'open-empty');
  assert.equal(stats.tradeId, null);
  assert.equal(stats.tradeCounterpartyId, null);
  assert.equal(imm.loadPricedTradeSession().verifiedTradeId, '2001');
  assert.equal(picker('2001').status, 'verified');
  assert.notEqual(picker('2002').status, 'verified');
  assert.notEqual(picker('2002', { tradeId: '2001', tradeCounterpartyId: 101, tradeCounterparty: 'Alpha' }).status, 'verified');
  assert.notEqual(picker('2001', { tradeCounterpartyId: 102, tradeCounterparty: 'Alpha' }).status, 'verified');
  assert.notEqual(picker('').status, 'verified');
  assert.notEqual(picker('2001&ID=2002').status, 'verified');
  advance(16 * 60000);
  assert.notEqual(picker('2001').status, 'verified');
  assert.equal(storage.has(pendingKey), false);
  assert.equal(JSON.stringify(state.ledger), before);
});

test('contradictory or unscoped initiation evidence never binds the selected trader', () => {
  for (const change of [
    f => { f.ui.notices = []; },
    f => { f.notice.innerText = 'Alpha says hello'; },
    f => { f.notice.innerText = 'Trade has been initiated with Bravo.'; },
    f => { f.notice.querySelectorAll = () => [nativeLink('profiles.php?XID=101&XID=102', 'Alpha')]; },
    f => { f.notice.querySelectorAll = () => [nativeLink('profiles.php?XID=102', 'Alpha')]; },
    f => { f.notice.querySelectorAll = () => [nativeLink('https://example.org/profiles.php?XID=101', 'Alpha')]; },
    f => { f.partner.innerText = 'Bravo'; },
    f => { f.ui.controls.push(nativeLink('trade.php#step=add&ID=2002')); },
    f => { f.location.hash = '#step=view&ID=999'; },
  ]) {
    const f = armedEditor();
    f.arm();
    change(f);
    f.scan();
    assert.notEqual(f.picker('2001').status, 'verified');
  }
});

test('rearming, deleting the saved trader or reassigning its ID cannot reuse a prior picker', () => {
  for (const change of [
    f => { f.arm(1); },
    f => { f.state.traders = [{ ...f.state.traders[0], id: 'different' }]; },
    f => { f.state.traders[0].userId = 102; },
    f => { f.state.traders.push({ ...f.state.traders[0], id: 'duplicate' }); },
  ]) {
    const f = armedEditor();
    f.arm();
    f.scan();
    assert.equal(f.picker('2001').status, 'verified');
    change(f);
    assert.notEqual(f.picker('2001').status, 'verified');
  }
});

test('picker scans render prices only for the bound trade, even across immediate changes of ID', () => {
  const f = armedEditor();
  f.arm();
  f.scan();
  f.document.querySelectorAll = () => [];
  const panel = () => f.document.getElementById('tsimm-priced-trade-panel');
  f.picker('2001');
  const { stats, text } = f.scan();
  assert.equal(stats.tradeStage, 'item-picker');
  assert.equal(stats.tradeId, null);
  assert.equal(stats.tradeExitAudit, null);
  assert.doesNotMatch(text, /Trade sides|Record completed sale|Trade manifest/);
  assert.equal(panel().className, 'verified');
  assert.match(panel().innerHTML, /verified trade ID/);
  assert.equal(f.state.scanDueAt, f.imm.loadPricedTradeSession().verifiedUntil);
  f.picker('2002');
  assert.notEqual(f.imm.pricedTradeVerification(stats).status, 'verified');
  const switched = f.scan().stats;
  assert.equal(panel().className, 'mismatch');
  assert.doesNotMatch(panel().innerHTML, /verified trade ID|wrong counterparty/);
  f.picker('2001');
  assert.notEqual(f.imm.pricedTradeVerification(switched).status, 'verified');
  f.advance(15 * 60000);
  f.scan();
  assert.equal(panel().className, 'waiting');
  assert.equal(f.storage.has(pendingKey), false);
});

test('a scoped View profile can verify the editor, but a new conflict or terminal notice ends picker access', () => {
  for (const outcome of ['conflict', 'Trade has expired.', 'Trade was accepted and is now complete!']) {
    const f = armedEditor();
    f.location.hash = '#step=view&ID=2001';
    f.partner.querySelectorAll = selector => selector.includes('profiles.php') ? [f.profile] : [];
    f.ui.notices = [];
    f.arm();
    f.scan();
    assert.equal(f.picker('2001').status, 'verified');
    f.location.hash = '#step=view&ID=2001';
    if (outcome === 'conflict') f.profile.href = 'https://www.torn.com/profiles.php?XID=102';
    else {
      f.ui.controls = [];
      f.ui.notices = [new Element(outcome)];
    }
    f.scan();
    assert.notEqual(f.picker('2001').status, 'verified');
    assert.equal(f.state.ledger.lots[0].remainingQuantity, 10);
  }
});

test('the editor deadline limits the picker even if the trade page is replaced', () => {
  const f = armedEditor();
  f.ui.notices.push(new Element('This trade expires in 1 minute.'));
  f.arm();
  f.scan();
  assert.equal(f.picker('2001').status, 'verified');
  f.state.tradeDeadline = null;
  f.advance(60000);
  assert.notEqual(f.picker('2001').status, 'verified');
});

test('the item badge and MAX disappear on switching trades without changing the native checkbox', () => {
  const f = armedEditor();
  f.arm();
  f.scan();
  const row = new Element('Apple');
  row.isConnected = true;
  const input = new f.Checkbox();
  Object.assign(input, { type: 'checkbox', checked: false, isConnected: true, matches: () => false });
  input.insertAdjacentElement = (_, button) => row.appendChild(button);
  row.appendChild(input);
  const generated = () => row.children.filter(node => node.dataset.tsimmGenerated);
  const single = 'input[type="checkbox"],input[type="radio"]';
  row.querySelectorAll = selector => selector === single || selector.startsWith('button,a,') ? [input] : [];
  f.document.querySelectorAll = selector => {
    if (selector === single) return [input];
    if (selector === '.tsimm-priced-trade-row' && row.dataset.tsimmPricedTradeToken) return [row];
    if (selector.startsWith('.tsimm-priced-trade-badge,')) return generated();
    return [];
  };
  f.document.createElement = () => {
    const node = new Element();
    node.setAttribute = () => {};
    node.remove = () => { row.children = row.children.filter(child => child !== node); };
    return node;
  };
  f.picker('2001');
  for (let i = 0; i < 2; i++) {
    f.scan();
    const [badge, max] = generated();
    assert.equal(generated().length, 2);
    assert.match(badge.innerHTML, /\$90/);
    assert.match(badge.innerHTML, /Alpha/);
    assert.equal(max.textContent, 'MAX');
    assert.equal(input.checked, false);
  }
  f.picker('2002');
  f.scan();
  assert.equal(generated().length, 0);
  assert.equal(input.checked, false);
  assert.equal(f.state.ledger.lots[0].remainingQuantity, 10);
});
