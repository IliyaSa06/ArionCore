'use strict';
/* Tests for the card editor model: compile, copy-from-card, sanitising, validation, round trips.
   The renderer files are plain browser scripts, so they are loaded into a shared global with a window shim. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
['data.js', 'geom.js', 'cardmodel.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'), ctx, { filename: f }));
const A = ctx.A, M = A.model;
let n = 0;
function t(name, fn) { try { fn(); n++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n' + (e.stack || e)); process.exitCode = 1; } }
const json = (o) => JSON.parse(JSON.stringify(o));

t('starter doc compiles into a card the renderer can use', () => {
  const d = M.newDoc('starter'); d.meta.name = 'Test GPU'; d.meta.chip = 'TG100'; d.meta.shaders = '2048';
  const c = M.compile(d);
  assert.strictEqual(c.parts.mem.chips.length, 6);
  assert.strictEqual(c.parts.vrm.phases, 4);
  assert.strictEqual(c.parts.vrm.dir, 'free');
  assert.strictEqual(c.cmp.bus, '192-bit');
  assert.strictEqual(c.power.aux, 150);
  A.ORDER.forEach((id) => { assert.ok(c.parts[id], 'part ' + id); assert.ok(Array.isArray(c.parts[id].specs) && c.parts[id].specs.length, 'specs ' + id); });
  A.CMP_ROWS.forEach((r) => assert.ok(typeof c.cmp[r[0]] === 'string', 'cmp ' + r[0]));
  assert.ok(c.flows.power.length >= 2 && c.flows.pcie.length === 1);
  assert.ok(c.layers.length === 4 && c.layers[0].fans === 2);
});

t('bandwidth, memory size and PCIe are derived from the form', () => {
  const d = M.newDoc('starter'); d.meta.memType = 'GDDR6'; d.meta.memChipGB = 2; d.meta.memGbps = 15; d.meta.pcieGen = '4.0';
  const c = M.compile(d);
  assert.strictEqual(c.stats[1][0], '360');
  assert.strictEqual(c.stats[3][0], '12 GB');
  assert.ok(c.parts.pcie.specs[1].indexOf('31.5') >= 0, c.parts.pcie.specs[1]);
});

t('removing optional parts switches them off instead of breaking the card', () => {
  const d = M.newDoc('starter');
  d.items = d.items.filter((i) => ['aux', 'vrm', 'pwm', 'bios', 'fan'].indexOf(i.g) < 0);
  const c = M.compile(d);
  ['aux', 'vrm', 'pwm', 'bios', 'fan'].forEach((id) => assert.strictEqual(c.parts[id].off, true, id));
  assert.strictEqual(c.power.aux, 0);
  assert.strictEqual(c.power.auxName, 'none');
  assert.ok(!c.tags.aux && !c.tags.vrm);
  assert.deepStrictEqual(json(c.flows.power), []);
});

t('several aux connectors add up and are named', () => {
  const d = M.newDoc('starter');
  d.items.push(M.mk('aux', { x: 520, y: -3, pins: 6, watts: 75 }));
  const c = M.compile(d);
  assert.strictEqual(c.power.aux, 225);
  assert.strictEqual(c.power.auxName, '8-pin + 6-pin');
  assert.strictEqual(c.parts.aux.more.length, 1);
});

t('every built-in card can be copied into a doc and compiled again', () => {
  A.CARD_ORDER.forEach((id) => {
    const src = A.CARDS[id], d = M.fromCard(src), c = M.compile(d);
    assert.strictEqual(c.parts.mem.chips.length, src.parts.mem.chips.length, id + ' chips');
    assert.strictEqual(c.parts.mount.pts.length, src.parts.mount.pts.length, id + ' mounts');
    assert.strictEqual(c.power.tdp, src.power.tdp, id + ' tdp');
    assert.strictEqual(c.power.aux, src.power.aux, id + ' aux');
    assert.ok(Math.abs(c.parts.gpu.cx - src.parts.gpu.cx) < 0.2, id + ' gpu');
    assert.notStrictEqual(d.id, id);
    const r = M.validate(d, c);
    assert.ok(!r.some((x) => x.level === 'error' && x.code !== 'noname'), id + ' errors ' + JSON.stringify(r));
  });
});

t('serialize -> sanitize round trip keeps the layout', () => {
  const d = M.newDoc('starter'); d.meta.name = 'Round trip'; d.items[0].x = 240.5;
  const back = M.sanitize(JSON.parse(M.serialize(d)));
  assert.strictEqual(back.meta.name, 'Round trip');
  assert.strictEqual(back.items.length, d.items.length);
  assert.deepStrictEqual(json(M.compile(back).parts.mem.chips), json(M.compile(d).parts.mem.chips));
  assert.strictEqual(back.items.find((i) => i.g === 'gpu').x, 240.5);
});

t('sanitize rejects foreign files and cleans hostile input', () => {
  assert.throws(() => M.sanitize({ hello: 1 }));
  assert.throws(() => M.sanitize(null));
  assert.throws(() => M.sanitize({ format: 'arioncore-card', version: 99 }));
  const d = json(M.newDoc('starter'));
  d.meta.name = '<img src=x onerror=alert(1)>Evil'; d.meta.vendor = 'Hacker'; d.meta.tdp = 'abc';
  d.items.push({ g: 'weird', x: 1 }, { g: 'gpu', x: 1, y: 1, w: 50 }, { g: 'mem', k: 'chip', x: 1e12, y: -1e12, w: 1e9, h: 'x' });
  d.bg = { src: 'javascript:alert(1)' };
  d.items.forEach((i) => { if (i.g === 'aux') i.pins = 7; });
  const s = M.sanitize(d);
  assert.ok(s.meta.name.indexOf('<') < 0 && s.meta.name.indexOf('>') < 0);
  assert.strictEqual(s.meta.vendor, 'Other');
  assert.strictEqual(s.meta.tdp, 0);
  assert.strictEqual(s.items.filter((i) => i.g === 'gpu').length, 1, 'single GPU');
  assert.ok(!s.items.some((i) => i.g === 'weird'));
  assert.strictEqual(s.bg.src, null);
  const big = s.items.filter((i) => i.g === 'mem').pop();
  assert.ok(Math.abs(big.x) <= 2200 && big.w <= 600);
  assert.strictEqual(s.items.find((i) => i.g === 'aux').pins, 8);
});

t('sanitize keeps a real data-URL photo and drops a fake one', () => {
  const d = json(M.newDoc('empty')); d.bg = { src: 'data:image/png;base64,iVBORw0KGgo=', w: 10, h: 10 };
  assert.ok(M.sanitize(d).bg.src);
  d.bg.src = 'data:text/html;base64,PHNjcmlwdD4=';
  assert.strictEqual(M.sanitize(d).bg.src, null);
  const withPhoto = M.sanitize(d); withPhoto.bg.src = 'data:image/png;base64,iVBORw0KGgo=';
  assert.strictEqual(JSON.parse(M.serialize(withPhoto)).bg.src, null, 'photo not exported by default');
  assert.ok(JSON.parse(M.serialize(withPhoto, true)).bg.src);
});

t('validation finds the common mistakes', () => {
  const d = M.newDoc('starter'); d.meta.tdp = 400;
  let codes = M.validate(d).map((x) => x.code);
  assert.ok(codes.indexOf('noname') >= 0 && codes.indexOf('budget') >= 0 && codes.indexOf('nochip') >= 0, codes.join());
  d.items.push(M.mk('mem', { k: 'chip', x: 240, y: 130, w: 48, h: 40 }));
  codes = M.validate(d).map((x) => x.code);
  assert.ok(codes.indexOf('overlap') >= 0, 'chip over the GPU: ' + codes.join());
  d.items.push(M.mk('mem', { k: 'chip', x: 5000, y: 10, w: 48, h: 40 }));
  assert.ok(M.validate(d).some((x) => x.code === 'outside'));
  const ok = M.newDoc('starter'); ok.meta.name = 'x'; ok.meta.chip = 'x'; ok.meta.tdp = 150;
  assert.deepStrictEqual(json(M.validate(ok).map((x) => x.code)), ['allgood']);
});

t('labels are escaped by the renderer pipeline inputs (no markup survives sanitising)', () => {
  const d = M.newDoc('starter'); d.meta.name = 'A<b>B'; const s = M.sanitize(JSON.parse(M.serialize(d)));
  assert.strictEqual(s.meta.name, 'AbB');
});

t('geometry helpers', () => {
  const m = { g: 'mount', x: 50, y: 60 }; assert.deepStrictEqual(json(M.boxOf(m)), { x: 41, y: 51, w: 18, h: 18 });
  const g = { g: 'gpu', x: 0, y: 0, w: 100, h: 100 }; M.setBox(g, { x: 5, y: 6, w: 80, h: 50 }); assert.strictEqual(g.h, 80);
  assert.strictEqual(M.boxOf({ g: 'pcie', x: 10, w: 200 }).y, M.BH - 16);
});

console.log('\n' + n + ' passed' + (process.exitCode ? ', with failures' : ''));
