const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { before, test } = require('node:test');

const storage = new Map();
const elementsById = new Map();
const listenerRegistrations = [];
global.localStorage = {
  getItem(key) { return storage.get(key) ?? null; },
  setItem(key, value) { storage.set(key, String(value)); },
  removeItem(key) { storage.delete(key); },
};

function makeElement() {
  const classes = new Set();
  return {
    id: '',
    style: {},
    dataset: {},
    innerHTML: '',
    textContent: '',
    classList: {
      toggle(name, force) {
        if (force === undefined ? !classes.has(name) : force) classes.add(name);
        else classes.delete(name);
      },
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    appendChild(element) {
      element.isConnected = true;
      if (element.id) elementsById.set(element.id, element);
    },
    remove() {
      this.isConnected = false;
      if (this.id) elementsById.delete(this.id);
    },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
}

global.document = {
  readyState: 'complete',
  body: makeElement(),
  head: makeElement(),
  documentElement: { clientWidth: 400, clientHeight: 800 },
  createElement() { return makeElement(); },
  getElementById(id) { return elementsById.get(id) || null; },
  addEventListener(type, listener, options) {
    listenerRegistrations.push(['document', type, listener, options]);
  },
  querySelector() { return null; },
  querySelectorAll() { return []; },
};
global.window = {
  innerWidth: 400,
  innerHeight: 800,
  addEventListener(type, listener, options) {
    listenerRegistrations.push(['window', type, listener, options]);
  },
  removeEventListener() {},
  getComputedStyle() {
    return {
      paddingTop: '0px',
      paddingRight: '0px',
      paddingBottom: '0px',
      paddingLeft: '0px',
    };
  },
  visualViewport: {
    offsetLeft: 0,
    offsetTop: 0,
    width: 400,
    height: 800,
    scale: 1,
    addEventListener(type, listener, options) {
      listenerRegistrations.push(['visualViewport', type, listener, options]);
    },
  },
};
global.location = {
  href: 'https://www.torn.com/index.php',
  hostname: 'www.torn.com',
  hash: '',
};
global.MutationObserver = class { observe() {} disconnect() {} };
globalThis.__TS_IMM_TEST_MODE__ = true;

let imm;
before(() => {
  const scriptPath = process.env.TSIMM_TEST_SCRIPT || path.join(__dirname, '..', 'TornScripture-Item-Market-Margin.user.js');
  vm.runInThisContext(fs.readFileSync(scriptPath, 'utf8'), { filename: scriptPath });
  imm = globalThis.__TS_IMM_TEST_EXPORTS__;
  assert.ok(imm, 'IMM test exports must be available');
});

function makeLauncher() {
  const scale = 1;
  const origin = { left: 0, top: 0 };
  const panel = {
    isConnected: true,
    offsetWidth: 52,
    offsetHeight: 52,
    captureCalls: 0,
    style: { left: '340px', top: '300px' },
    classList: { contains(name) { return name === 'tsimm-collapsed'; } },
    getBoundingClientRect() {
      return {
        left: origin.left + (Number.parseFloat(this.style.left) || 0) * scale,
        top: origin.top + (Number.parseFloat(this.style.top) || 0) * scale,
        width: 52 * scale,
        height: 52 * scale,
      };
    },
    setPointerCapture() { this.captureCalls += 1; },
    hasPointerCapture() { return false; },
  };
  const button = {
    isConnected: true,
    setPointerCapture() {},
    hasPointerCapture() { return false; },
    closest(selector) {
      if (selector === '[data-tsimm-launcher]') return this;
      if (selector === '#tornscripture-imm-panel') return panel;
      return null;
    },
  };
  return { panel, button };
}

function makeScaledLauncher(scale = 0.65, origin = { left: 12, top: 18 }) {
  const { panel, button } = makeLauncher();
  panel.scale = scale;
  panel.origin = origin;
  panel.offsetWidth = 52;
  panel.offsetHeight = 52;
  panel.getBoundingClientRect = function getBoundingClientRect() {
    return {
      left: origin.left + (Number.parseFloat(this.style.left) || 0) * scale,
      top: origin.top + (Number.parseFloat(this.style.top) || 0) * scale,
      width: 52 * scale,
      height: 52 * scale,
    };
  };
  return { panel, button };
}

function pointerEvent(button, pointerId, x, y, extra = {}) {
  return {
    target: button,
    pointerId,
    button: 0,
    clientX: x,
    clientY: y,
    preventDefault() { this.defaultPrevented = true; },
    ...extra,
  };
}

test('saved launcher positions normalize, clamp to safe areas, and fail closed on unavailable storage', () => {
  const safeViewport = {
    width: 360,
    height: 640,
    safeArea: { top: 24, right: 12, bottom: 30, left: 10 },
  };
  assert.deepEqual(
    imm.normalizeLauncherPosition({ schemaVersion: 1, side: 'left', top: 900 }),
    { schemaVersion: 1, side: 'left', top: 900 },
  );
  assert.equal(imm.normalizeLauncherPosition({ schemaVersion: 1, side: 'center', top: 10 }), null);
  assert.equal(imm.normalizeLauncherPosition({ schemaVersion: 1, side: 'right', top: Infinity }), null);
  assert.deepEqual(
    imm.clampLauncherPosition({ schemaVersion: 1, side: 'left', top: 900 }, safeViewport),
    { schemaVersion: 1, side: 'left', top: 550 },
  );
  assert.deepEqual(
    imm.defaultLauncherPosition(safeViewport),
    { schemaVersion: 1, side: 'right', top: 248 },
  );

  const blockedStorage = {
    getItem() { throw new Error('storage disabled'); },
    setItem() { throw new Error('storage disabled'); },
  };
  assert.equal(imm.loadLauncherPosition(blockedStorage), null);
  assert.equal(
    imm.saveLauncherPosition({ schemaVersion: 1, side: 'right', top: 100 }, blockedStorage),
    false,
  );
});

test('mouse drag snaps to the left edge, persists position, and suppresses the generated click', () => {
  const { panel, button } = makeLauncher();
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  imm.state.launcherPointerGesture = null;
  imm.state.launcherSuppressClick = false;

  imm.handleLauncherPointerDown(pointerEvent(button, 1, 365, 320, { pointerType: 'mouse' }));
  imm.handleLauncherPointerMove(pointerEvent(button, 1, 50, 410, { pointerType: 'mouse' }));
  assert.equal(panel.style.left, '25px');
  assert.equal(panel.style.top, '390px');
  imm.handleLauncherPointerUp(pointerEvent(button, 1, 50, 410, { pointerType: 'mouse' }));

  assert.equal(imm.state.launcherPosition.side, 'left');
  assert.equal(imm.state.launcherPosition.top, 390);
  assert.equal(panel.style.left, '8px');
  assert.equal(imm.loadLauncherPosition().side, 'left');
  const ghostClick = {
    target: button,
    detail: 1,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
  assert.equal(imm.suppressDraggedLauncherClick(ghostClick), true);
  assert.equal(ghostClick.defaultPrevented, true);
  assert.equal(ghostClick.stopped, true);
});

test('touch drag snaps right while a stationary tap or keyboard activation remains a toggle click', () => {
  const { panel, button } = makeLauncher();
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'left', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  imm.state.launcherPointerGesture = null;
  imm.state.launcherSuppressClick = false;
  panel.style.left = '8px';
  panel.style.top = '300px';

  imm.handleLauncherPointerDown(pointerEvent(button, 2, 20, 320, { pointerType: 'touch' }));
  assert.equal(panel.captureCalls, 0, 'a stationary tap must not retarget pointerup to the panel');
  imm.handleLauncherPointerMove(pointerEvent(button, 2, 26, 322, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPointerGesture.moved, false, 'motion under the threshold is not a drag');
  imm.handleLauncherPointerUp(pointerEvent(button, 2, 26, 322, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherSuppressClick, false, 'stationary tap remains a native button click');

  imm.handleLauncherPointerDown(pointerEvent(button, 3, 20, 320, { pointerType: 'touch' }));
  imm.handleLauncherPointerMove(pointerEvent(button, 3, 380, 500, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPointerGesture.moved, true);
  imm.handleLauncherPointerUp(pointerEvent(button, 3, 380, 500, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPosition.side, 'right');
  assert.equal(panel.style.left, '340px');

  imm.state.launcherSuppressClick = true;
  const keyboardClick = {
    target: button,
    detail: 0,
    preventDefault() {},
    stopImmediatePropagation() {},
  };
  assert.equal(imm.suppressDraggedLauncherClick(keyboardClick), false);
  assert.equal(imm.state.launcherSuppressClick, false);
});

test('pointer cancellation clears transient drag state without persisting a partial move', () => {
  const { panel, button } = makeLauncher();
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  imm.state.launcherPointerGesture = null;
  imm.state.launcherSuppressClick = false;
  storage.delete('tornscripture-imm-launcher-position-v1');

  imm.handleLauncherPointerDown(pointerEvent(button, 4, 365, 320));
  imm.handleLauncherPointerMove(pointerEvent(button, 4, 50, 410));
  imm.handleLauncherPointerCancel(pointerEvent(button, 4, 50, 410));

  assert.equal(imm.state.launcherPointerGesture, null);
  assert.equal(imm.state.launcherSuppressClick, false);
  assert.equal(panel.style.left, '340px');
  assert.equal(storage.has('tornscripture-imm-launcher-position-v1'), false);
});

test('mouse and touch movement track 1:1 through a scaled containing block before edge snap', () => {
  const { panel, button } = makeScaledLauncher(0.65);
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const initial = panel.getBoundingClientRect();

  imm.handleLauncherPointerDown(pointerEvent(button, 11, initial.left + 12, initial.top + 20, { pointerType: 'mouse' }));
  imm.handleLauncherPointerMove(pointerEvent(button, 11, initial.left + 112, initial.top + 85, { pointerType: 'mouse' }));
  const afterMouseMove = panel.getBoundingClientRect();
  assert.equal(afterMouseMove.left - initial.left, 100);
  assert.equal(afterMouseMove.top - initial.top, 65);
  imm.handleLauncherPointerUp(pointerEvent(button, 11, initial.left + 112, initial.top + 85, { pointerType: 'mouse' }));
  assert.equal(imm.state.launcherPosition.side, 'right');
  const rightSnap = panel.getBoundingClientRect();
  assert.ok(Math.abs((rightSnap.left + rightSnap.width) - (400 - 8)) < 1e-8);

  const touchStart = panel.getBoundingClientRect();
  imm.handleLauncherPointerDown(pointerEvent(button, 12, touchStart.left + 14, touchStart.top + 14, { pointerType: 'touch' }));
  imm.handleLauncherPointerMove(pointerEvent(button, 12, touchStart.left - 166, touchStart.top + 94, { pointerType: 'touch' }));
  const afterTouchMove = panel.getBoundingClientRect();
  assert.ok(Math.abs((afterTouchMove.left - touchStart.left) - (-180)) < 1e-8);
  assert.ok(Math.abs((afterTouchMove.top - touchStart.top) - 80) < 1e-8);
  imm.handleLauncherPointerUp(pointerEvent(button, 12, touchStart.left - 166, touchStart.top + 94, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPosition.side, 'left');
  assert.equal(panel.getBoundingClientRect().left, 8);
});

test('rendered size keeps enlarged launchers inside viewport and safe-area bounds', () => {
  const { panel } = makeScaledLauncher(1.4, { left: 16, top: 22 });
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 900 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 20, left: 0 };

  imm.applyLauncherPosition(panel, {
    left: 0,
    top: 0,
    width: 400,
    height: 800,
    safeArea: imm.state.launcherSafeAreaInsets,
  });

  const rect = panel.getBoundingClientRect();
  assert.ok(Math.abs((rect.left + rect.width) - (400 - 8)) < 1e-8);
  assert.ok(rect.top >= 8);
  assert.ok(rect.top + rect.height <= 800 - 20 - 8);
});

test('mid-drag panel re-render retains capture owner and keeps tracking the live finger', () => {
  const { panel, button } = makeLauncher();
  panel.id = 'tornscripture-imm-panel';
  panel.style.left = '200px';
  panel.offsetWidth = 52;
  panel.offsetHeight = 52;
  panel.innerHTML = '';
  panel.querySelector = () => null;
  panel.classList.toggle = () => {};
  elementsById.set(panel.id, panel);
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const initial = panel.getBoundingClientRect();
  imm.handleLauncherPointerDown(pointerEvent(button, 13, initial.left + 18, initial.top + 18, { pointerType: 'touch' }));

  assert.equal(imm.state.launcherPointerGesture.captureTarget, null, 'capture is deferred until the drag threshold');
  button.isConnected = false;
  imm.renderPanel();
  imm.handleLauncherPointerMove(pointerEvent(panel, 13, initial.left + 80, initial.top + 62, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPointerGesture.captureTarget, panel);
  imm.handleLauncherPointerCancel({
    type: 'lostpointercapture',
    target: button,
    pointerId: 13,
  });
  assert.ok(imm.state.launcherPointerGesture, 'loss from the old touch target is an expected capture transfer');
  const moved = panel.getBoundingClientRect();
  assert.equal(moved.left - initial.left, 62);
  assert.equal(moved.top - initial.top, 44);
  imm.handleLauncherPointerUp(pointerEvent(panel, 13, initial.left + 80, initial.top + 62, { pointerType: 'touch' }));
  assert.equal(imm.state.launcherPointerGesture, null);
  assert.equal(imm.state.launcherSuppressClick, true);

  const rerenderGhostClick = {
    target: panel,
    detail: 1,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.stopped = true; },
  };
  assert.equal(imm.suppressDraggedLauncherClick(rerenderGhostClick), true);
  assert.equal(rerenderGhostClick.defaultPrevented, true);
});

test('lost pointer capture on the active panel cancels the drag', () => {
  const { panel, button } = makeLauncher();
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  imm.state.launcherPointerGesture = null;

  imm.handleLauncherPointerDown(pointerEvent(button, 14, 365, 320));
  imm.handleLauncherPointerMove(pointerEvent(button, 14, 50, 410));
  assert.equal(imm.state.launcherPointerGesture.captureTarget, panel);
  imm.handleLauncherPointerCancel({
    type: 'lostpointercapture',
    target: panel,
    pointerId: 14,
  });
  assert.equal(imm.state.launcherPointerGesture, null);
  assert.equal(panel.style.left, '340px');
});

test('collapsed rendering remains one accessible launcher and expansion clears its position override', () => {
  imm.state.settings.collapsed = true;
  imm.state.launcherPosition = { schemaVersion: 1, side: 'right', top: 300 };
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  imm.renderPanel();
  const panel = document.getElementById('tornscripture-imm-panel');
  assert.ok(panel);
  assert.equal(panel.style.left, '340px');
  assert.match(panel.innerHTML, /data-tsimm-launcher/);
  assert.match(panel.innerHTML, /aria-label="Open GOBLIN GOD IMM panel"/);
  assert.match(panel.innerHTML, /aria-expanded="false"/);

  imm.renderPanel();
  assert.equal(document.getElementById('tornscripture-imm-panel'), panel);
  assert.equal((panel.innerHTML.match(/data-tsimm-launcher/g) || []).length, 1);

  imm.state.settings.collapsed = false;
  imm.renderPanel();
  assert.equal(panel.style.left, '');
  assert.equal(panel.style.top, '');
  assert.match(panel.innerHTML, /aria-label="Collapse GOBLIN GOD IMM panel"/);
  assert.match(panel.innerHTML, /aria-expanded="true"/);
});

test('repeated launcher binding registers each delegated listener only once', () => {
  const before = listenerRegistrations.length;
  imm.state.launcherInteractionsBound = false;
  imm.bindLauncherInteractions();
  const first = listenerRegistrations.slice(before);
  imm.bindLauncherInteractions();
  const repeated = listenerRegistrations.slice(before);

  assert.equal(first.length, 10);
  assert.equal(repeated.length, first.length);
  assert.equal(first.filter(([owner, type]) => owner === 'document' && type.startsWith('pointer')).length, 4);
  assert.equal(first.filter(([owner, type]) => owner === 'document' && type === 'lostpointercapture').length, 1);
  assert.equal(first.filter(([owner, type]) => owner === 'window' && type === 'resize').length, 1);
  assert.equal(first.filter(([owner]) => owner === 'visualViewport').length, 2);
});

test('viewport bounds follow the visual viewport offsets and scale', () => {
  const previous = window.visualViewport;
  window.visualViewport = {
    offsetLeft: 80,
    offsetTop: 35,
    width: 240,
    height: 360,
    scale: 1.7,
  };
  const viewport = imm.launcherViewport();
  assert.deepEqual(
    imm.clampLauncherPosition({ schemaVersion: 1, side: 'right', top: 900 }, viewport),
    { schemaVersion: 1, side: 'right', top: 335 },
  );
  window.visualViewport = previous;
});

function makeExpanded(scale = 1, origin = { left: 0, top: 0 }) {
  const { panel } = makeScaledLauncher(scale, origin);
  panel.id = 'tornscripture-imm-panel';
  panel.offsetWidth = 292;
  panel.offsetHeight = 420;
  panel.collapsed = false;
  panel.classList.contains = (name) => name === 'tsimm-collapsed' && panel.collapsed;
  panel.getBoundingClientRect = function getBoundingClientRect() {
    const width = this.collapsed ? 52 : this.offsetWidth;
    const height = this.collapsed ? 52 : this.offsetHeight;
    return {
      left: origin.left + (this.style.left === '' ? 80 : Number.parseFloat(this.style.left) || 0) * scale,
      top: origin.top + (this.style.top === '' ? 240 : Number.parseFloat(this.style.top) || 0) * scale,
      width: width * scale, height: height * scale,
    };
  };
  panel.style = { left: '', top: '', right: '', bottom: '' };
  panel.querySelector = () => null;
  panel.classList.toggle = () => {};
  panel.innerHTML = '';
  panel.hasPointerCapture = () => true;
  panel.releasePointerCapture = () => { panel.released = true; };
  const surface = {
    closest(selector) {
      if (selector === '[data-tsimm-panel-drag]') return this;
      if (selector === '#tornscripture-imm-panel') return panel;
      return null;
    },
  };
  elementsById.set(panel.id, panel);
  imm.state.settings.collapsed = false;
  imm.state.launcherPointerGesture = null;
  imm.state.panelPosition = null;
  imm.state.launcherSafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  window.visualViewport.width = 400;
  window.visualViewport.height = 800;
  window.visualViewport.offsetLeft = 0;
  window.visualViewport.offsetTop = 0;
  return { panel, surface };
}

test('expanded header drag persists separately, reloads, and survives collapse and expansion', () => {
  const { panel, surface } = makeExpanded();
  const launcherBefore = JSON.stringify(imm.state.launcherPosition);
  const launcherStored = storage.get('tornscripture-imm-launcher-position-v1');
  imm.handleLauncherPointerDown(pointerEvent(surface, 30, 100, 260, { pointerType: 'touch' }));
  assert.equal(panel.style.left, '', 'default appearance is retained before a drag');
  imm.handleLauncherPointerMove(pointerEvent(surface, 30, 50, 330));
  assert.equal(panel.style.left, '30px');
  assert.equal(panel.style.top, '310px');
  imm.handleLauncherPointerUp(pointerEvent(panel, 30, 50, 330));
  assert.deepEqual(imm.loadPanelPosition(), { schemaVersion: 1, left: 30, top: 310 });
  assert.equal(JSON.stringify(imm.state.launcherPosition), launcherBefore);
  assert.equal(storage.get('tornscripture-imm-launcher-position-v1'), launcherStored);
  assert.equal(panel.released, true);

  imm.state.panelPosition = imm.loadPanelPosition();
  panel.collapsed = true;
  imm.state.settings.collapsed = true;
  imm.applyLauncherPosition(panel);
  assert.deepEqual(imm.loadPanelPosition(), { schemaVersion: 1, left: 30, top: 310 });
  panel.collapsed = false;
  imm.state.settings.collapsed = false;
  imm.applyLauncherPosition(panel);
  assert.equal(panel.style.left, '30px');
  assert.equal(panel.style.top, '310px');
});

test('expanded drag tracks mouse and touch through scaled origins without edge snap', () => {
  for (const pointerType of ['mouse', 'touch']) {
    const { panel, surface } = makeExpanded(0.65, { left: 12, top: 18 });
    const before = panel.getBoundingClientRect();
    imm.handleLauncherPointerDown(pointerEvent(surface, 31, before.left + 10, before.top + 10, { pointerType }));
    imm.handleLauncherPointerMove(pointerEvent(surface, 31, before.left + 50, before.top + 70, { pointerType }));
    const moved = panel.getBoundingClientRect();
    assert.ok(Math.abs(moved.left - before.left - 40) < 1e-8);
    assert.ok(Math.abs(moved.top - before.top - 60) < 1e-8);
    imm.handleLauncherPointerUp(pointerEvent(panel, 31, before.left + 50, before.top + 70));
    assert.ok(Math.abs(panel.getBoundingClientRect().left - moved.left) <= 1);
  }
});

test('expanded position reset only removes its own preference and restores CSS defaults', () => {
  const { panel } = makeExpanded();
  imm.state.panelPosition = { schemaVersion: 1, left: 30, top: 100 };
  imm.savePanelPosition(imm.state.panelPosition);
  imm.applyLauncherPosition(panel);
  const before = new Map(storage);
  const launcherBefore = JSON.stringify(imm.state.launcherPosition);
  const reset = { closest(selector) { return selector === '#tornscripture-imm-panel' ? panel : null; } };
  const click = {
    target: { closest(selector) { return selector === '[data-tsimm-panel-reset]' ? reset : null; } },
    preventDefault() {}, stopImmediatePropagation() {},
  };
  assert.equal(imm.suppressDraggedLauncherClick(click), true);
  assert.equal(imm.state.panelPosition, null);
  assert.equal(panel.style.left, '');
  assert.equal(panel.style.bottom, '');
  before.delete('tornscripture-imm-panel-position-v1');
  assert.deepEqual(storage, before);
  assert.equal(JSON.stringify(imm.state.launcherPosition), launcherBefore);
  imm.renderPanel();
  assert.match(panel.innerHTML, /type="button" data-tsimm-panel-reset>Reset panel position/);
  assert.match(panel.innerHTML, /data-tsimm-panel-drag/);
});

test('expanded position rejects malformed preferences and tolerates unavailable storage', () => {
  const valid = { schemaVersion: 1, left: 20, top: 30 };
  for (const invalid of [null, [], {}, { ...valid, schemaVersion: 2 }, { ...valid, left: '20' },
    { ...valid, top: -1 }, { ...valid, top: Infinity }, { ...valid, left: NaN }, { ...valid, left: 100001 }]) {
    assert.equal(imm.normalizePanelPosition(invalid), null);
  }
  const blocked = { getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } };
  assert.equal(imm.loadPanelPosition(blocked), null);
  assert.equal(imm.savePanelPosition(valid, blocked), false);
  assert.equal(imm.loadPanelPosition({ getItem() { return '{broken'; } }), null);
  const { panel } = makeExpanded();
  imm.state.panelPosition = { ...valid, left: Infinity };
  imm.applyLauncherPosition(panel);
  assert.equal(panel.style.left, '');
});

test('expanded panel clamps on rerender, rotation and visual viewport movement, including oversized content', () => {
  const { panel } = makeExpanded();
  imm.state.panelPosition = { schemaVersion: 1, left: 900, top: 900 };
  imm.renderPanel();
  assert.equal(panel.style.left, '100px');
  assert.equal(panel.style.top, '372px');
  window.visualViewport.width = 360;
  window.visualViewport.height = 300;
  window.visualViewport.offsetLeft = 20;
  window.visualViewport.offsetTop = 30;
  window.getComputedStyle = () => ({ paddingTop: '24px', paddingRight: '12px', paddingBottom: '30px', paddingLeft: '10px' });
  imm.handleLauncherViewportChange();
  assert.deepEqual(imm.state.panelPosition, { schemaVersion: 1, left: 68, top: 62 });
  assert.deepEqual(imm.loadPanelPosition(), imm.state.panelPosition);
  panel.offsetWidth = 600;
  imm.applyLauncherPosition(panel);
  assert.equal(panel.style.left, '38px', 'oversized header retains a safe drag surface');
  assert.equal(panel.style.top, '62px');
  window.getComputedStyle = () => ({ paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px' });
});

test('expanded pointer cancel, capture loss, detached panel and collapse clean up without committing a move', () => {
  for (const reason of ['pointercancel', 'lostpointercapture', 'detached', 'collapsed']) {
    const { panel, surface } = makeExpanded();
    imm.state.panelPosition = { schemaVersion: 1, left: 80, top: 240 };
    imm.applyLauncherPosition(panel);
    imm.handleLauncherPointerDown(pointerEvent(surface, 32, 100, 260));
    imm.handleLauncherPointerMove(pointerEvent(surface, 32, 50, 330));
    assert.ok(imm.state.launcherPointerGesture);
    if (reason === 'detached') {
      panel.isConnected = false;
      imm.handleLauncherPointerMove(pointerEvent(panel, 32, 60, 340));
    } else if (reason === 'collapsed') {
      imm.state.settings.collapsed = true;
      panel.collapsed = true;
      imm.applyLauncherPosition(panel);
    } else {
      imm.handleLauncherPointerCancel({ type: reason, target: panel, pointerId: 32 });
      assert.equal(panel.style.left, '80px');
    }
    assert.equal(imm.state.launcherPointerGesture, null);
    assert.deepEqual(imm.state.panelPosition, { schemaVersion: 1, left: 80, top: 240 });
    assert.equal(panel.released, true);
  }
});

test('expanded drag excludes controls and scrolling, uses a threshold, and suppresses only the generated click', () => {
  const { panel, surface } = makeExpanded();
  for (const type of ['button', 'input', 'select', 'textarea', 'a', 'summary', 'contenteditable', 'body']) {
    const target = { closest(selector) {
      if (selector === 'button,input,select,textarea,a,summary,[contenteditable]' && type !== 'body') return this;
      if (selector === '[data-tsimm-panel-drag]' && type !== 'body') return surface;
      return null;
    } };
    imm.handleLauncherPointerDown(pointerEvent(target, 34, 100, 260));
    assert.equal(imm.state.launcherPointerGesture, null, type);
  }
  imm.handleLauncherPointerDown(pointerEvent(surface, 34, 100, 260, { isPrimary: false }));
  assert.equal(imm.state.launcherPointerGesture, null);
  imm.handleLauncherPointerDown(pointerEvent(surface, 34, 100, 260));
  const small = pointerEvent(surface, 34, 103, 263);
  imm.handleLauncherPointerMove(small);
  assert.equal(small.defaultPrevented, undefined);
  imm.handleLauncherPointerUp(small);
  assert.equal(imm.state.panelPosition, null);
  imm.handleLauncherPointerDown(pointerEvent(surface, 35, 100, 260));
  imm.handleLauncherPointerMove(pointerEvent(surface, 35, 50, 330));
  imm.renderPanel();
  assert.ok(imm.state.launcherPointerGesture, 'stable panel owns capture during header replacement');
  imm.handleLauncherPointerUp(pointerEvent(panel, 35, 50, 330));
  const ghost = { target: panel, detail: 1, preventDefault() {}, stopImmediatePropagation() {} };
  assert.equal(imm.suppressDraggedLauncherClick(ghost), true);
  assert.equal(imm.suppressDraggedLauncherClick(ghost), false);
  const keyboard = { ...ghost, detail: 0 };
  imm.state.launcherSuppressClick = true;
  assert.equal(imm.suppressDraggedLauncherClick(keyboard), false);
});

test('Trader Book keeps closed Tools, dossier, detached host and stale generation gates', () => {
  const generation = 51;
  const tools = { isConnected: true, open: false };
  let dossier = null;
  let mode = 'tsimm-trader-book-compact';
  const shell = { classList: { contains(value) { return value === mode; } }, contains(value) { return value === tools; } };
  const list = {};
  const overlay = {
    isConnected: true, dataset: { tsimmTraderGeneration: String(generation) },
    querySelector(selector) {
      if (selector === '.tsimm-trader-dossier-shell') return dossier;
      if (selector === '.tsimm-trader-book-shell') return shell;
      if (selector === '.tsimm-trader-list') return list;
      if (selector === '[data-tsimm-trader-decoration-host]') return host;
      return null;
    },
  };
  const host = {
    isConnected: true, dataset: { tsimmTraderGeneration: String(generation) },
    closest(selector) {
      if (selector === '#tornscripture-imm-traders') return overlay;
      if (selector === 'details.tsimm-trader-tools') return tools;
      return null;
    },
  };
  assert.equal(imm.traderBookDecorationHost(overlay, generation), null);
  tools.open = true;
  assert.equal(imm.traderBookDecorationHost(overlay, generation), host);
  assert.equal(imm.traderBookDecorationHost(overlay, generation - 1), null);
  dossier = {};
  assert.equal(imm.traderBookDecorationHost(overlay, generation), null);
  dossier = null;
  host.isConnected = false;
  assert.equal(imm.traderBookDecorationHost(overlay, generation), null);
  host.isConnected = true;
  tools.open = false;
  mode = 'tsimm-trader-book-detailed';
  assert.equal(imm.traderBookDecorationHost(overlay, generation), host);
  overlay.isConnected = false;
  assert.equal(imm.traderBookDecorationHost(overlay, generation), null);
});
