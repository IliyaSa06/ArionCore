/* Card model for the editor.
   An editor "doc" is a small, language-neutral document (items on a board + a few form fields).
   compile(doc) turns it into the card format that data.js / draw.js already understand, so the
   blueprint, exploded view, compare page and the assistants work for user cards without special cases.
   Also here: sanitising untrusted files, validation, starter templates and fromCard() (copy a card). */
(function (A) {
'use strict';

var BH = 380;                       /* board height in board units (fixed, like the built-in cards) */
var W_MIN = 420, W_MAX = 1100;
var Z = { gpu: 0, mem: 1, mount: 2, vrm: 3, pwm: 4, bios: 5, fan: 6, aux: 7, pcie: 8, io: 9 };
var PORT_H = { DP: 26, mDP: 22, HDMI: 24, DVI: 58, VGA: 44, 'USB-C': 20 };
var PORT_TYPES = Object.keys(PORT_H);
var MEM_TYPES = ['GDDR5', 'GDDR5X', 'GDDR6', 'GDDR6X', 'GDDR7', 'HBM2', 'HBM3'];
var VENDORS = ['NVIDIA', 'AMD', 'Intel', 'Other'];
var PCIE_GT = { '2.0': 5, '3.0': 8, '4.0': 16, '5.0': 32 };
var ID_RE = /^[a-z0-9][a-z0-9-]{5,47}$/;
var SINGLE = { gpu: 1, pcie: 1, pwm: 1, bios: 1, fan: 1 };   /* at most one of each on a card */
var DEF = {
  mem: { w: 48, h: 42 }, vrm: { w: 38, h: 32 }, pwm: { w: 22, h: 22, label: 'PWM' },
  aux: { w: 72, h: 47, pins: 8, watts: 150 }, bios: { w: 20, h: 18, label: 'SPI' }, fan: { w: 43, h: 21, label: 'FAN' }
};
var seq = 0;

function rid(p) { return p + (Math.random().toString(36) + '000000').slice(2, 7) + (++seq).toString(36); }
function cardId() { return 'c-' + (Math.random().toString(36) + '00000000').slice(2, 10); }
function r1(n) { return Math.round(n * 10) / 10; }
function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
function num(v, lo, hi, d) { v = typeof v === 'string' ? parseFloat(v) : v; return typeof v === 'number' && isFinite(v) ? clamp(v, lo, hi) : d; }
function str(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, '').trim().slice(0, max); }
function clone(d) { var c = JSON.parse(JSON.stringify(Object.assign({}, d, { bg: null }))); c.bg = Object.assign({}, d.bg); return c; }
function mk(g, o) { return Object.assign({ id: rid('i'), g: g }, DEF[g] || {}, o || {}); }

/* ---------- geometry helpers (shared by the editor) ---------- */
function boxOf(it) {
  switch (it.g) {
    case 'mount': return { x: it.x - 9, y: it.y - 9, w: 18, h: 18 };
    case 'io': return { x: -30, y: it.y, w: 24, h: it.h };
    case 'pcie': return { x: it.x, y: BH - 16, w: it.w, h: 16 };
    default: return { x: it.x, y: it.y, w: it.w, h: it.h };
  }
}
function setBox(it, b) {
  switch (it.g) {
    case 'mount': it.x = b.x + 9; it.y = b.y + 9; break;
    case 'io': it.y = b.y; it.h = b.h; break;
    case 'pcie': it.x = b.x; it.w = b.w; break;
    case 'gpu': it.x = b.x; it.y = b.y; it.w = b.w; it.h = b.w; break;
    default: it.x = b.x; it.y = b.y; it.w = b.w; it.h = b.h;
  }
}
function zOf(it) { return (Z[it.g] || 0) * 10 + (it.g === 'mem' && it.k === 'ghost' ? 0 : 1); }
function union(bs) {
  if (!bs.length) return null;
  var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  bs.forEach(function (b) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function overlapArea(a, b) {
  var w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/* ---------- documents ---------- */
function newMeta() {
  return { vendor: 'NVIDIA', name: '', short: '', chip: '', arch: '', node: '', die: '', shaders: '', tmu: '', clock: '', tdp: 150,
    memType: 'GDDR6', memChipGB: 2, memGbps: 14, memBus: 0, pcieGen: '4.0', pcieLanes: 16, len: '', coolerText: '', boardModel: '' };
}
function baseDoc() {
  return {
    format: 'arioncore-card', version: 1, id: cardId(), created: Date.now(), updated: Date.now(),
    meta: newMeta(), board: { w: 720 }, items: [], specs: {}, notes: {}, conf: {}, opt: { vrmStage: true, vrmCap: true },
    cooler: { type: 'axial', fans: 2, fins: 'v', heatpipes: true, backplate: false },
    bg: { src: null, w: 0, h: 0, x: 0, y: 0, s: 1, op: 0.5, show: true, lock: false }
  };
}
function core(d) {
  d.items.push(mk('gpu', { x: 235, y: 125, w: 130, h: 130, dw: 58, dh: 58, label: '', area: '' }));
  d.items.push(mk('pcie', { x: 150, w: 290 }));
  [[205, 95], [395, 95], [205, 285], [395, 285]].forEach(function (p) { d.items.push(mk('mount', { x: p[0], y: p[1] })); });
}
function ports(d, list) {
  var y = 24;
  list.forEach(function (t) { var h = PORT_H[t]; d.items.push(mk('io', { type: t, y: y, h: h })); y += h + 14; });
}
function newDoc(kind) {
  var d = baseDoc(); core(d);
  if (kind === 'starter') {
    [125, 175, 225].forEach(function (y) { d.items.push(mk('mem', { k: 'chip', x: 168, y: y, w: 48, h: 40 })); d.items.push(mk('mem', { k: 'chip', x: 384, y: y, w: 48, h: 40 })); });
    [100, 150, 200, 250].forEach(function (y) { d.items.push(mk('vrm', { x: 506, y: y, w: 38, h: 36 })); });
    d.items.push(mk('pwm', { x: 612, y: 110 }));
    d.items.push(mk('aux', { x: 600, y: -3 }));
    d.items.push(mk('bios', { x: 612, y: 300 }));
    d.items.push(mk('fan', { x: 540, y: 330 }));
    ports(d, ['DP', 'DP', 'DP', 'HDMI']);
    d.meta.tdp = 150; d.meta.memChipGB = 2;
  }
  return d;
}

/* ---------- compile: doc -> card ---------- */
function lines(text, auto) {
  var u = String(text || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 8).map(function (s) { return s.slice(0, 120); });
  return u.length ? u : auto;
}
function busPerChip(t) { return /^HBM/.test(t) ? 1024 : 32; }
function shaderLabel(v) { return v === 'NVIDIA' ? 'CUDA' : v === 'AMD' ? 'SHADERS' : v === 'Intel' ? 'XE CORES' : 'CORES'; }
function pcieRate(gen, lanes) { var gt = PCIE_GT[gen] || 16, per = gt * (gt >= 8 ? 128 / 130 : 0.8) / 8; return { gt: gt, gbs: Math.round(per * lanes * 100) / 100 }; }
function route(a, b, vertical) {
  if (Math.abs(a[0] - b[0]) < 1 || Math.abs(a[1] - b[1]) < 1) return [a, b];
  if (vertical) { var my = (a[1] + b[1]) / 2; return [a, [a[0], my], [b[0], my], b]; }
  var mx = (a[0] + b[0]) / 2; return [a, [mx, a[1]], [mx, b[1]], b];
}
function nearestOnBox(p, bb) {                       /* nearest point on the boundary of bb, plus whether it is a top/bottom edge */
  if (p[1] < bb.y) return { pt: [clamp(p[0], bb.x, bb.x + bb.w), bb.y], v: true };
  if (p[1] > bb.y + bb.h) return { pt: [clamp(p[0], bb.x, bb.x + bb.w), bb.y + bb.h], v: true };
  return p[0] < bb.x + bb.w / 2 ? { pt: [bb.x, p[1]], v: false } : { pt: [bb.x + bb.w, p[1]], v: false };
}

function compile(doc) {
  var m = doc.meta, W = doc.board.w, items = doc.items;
  var by = function (g, k) { return items.filter(function (i) { return i.g === g && (!k || i.k === k); }); };
  var gi = by('gpu')[0], pi = by('pcie')[0];
  var chips = by('mem', 'chip'), ghosts = by('mem', 'ghost'), phases = by('vrm'), auxs = by('aux');
  var pwm = by('pwm')[0], bios = by('bios')[0], fan = by('fan')[0], mounts = by('mount'), prts = by('io');
  var cf = doc.conf || {}, sp = doc.specs || {};
  var conf = {}; A.ORDER.forEach(function (g) { conf[g] = cf[g] === 'est' ? 'est' : 'photo'; });

  /* ---- numbers derived from the form ---- */
  var n = chips.length, bus = m.memBus > 0 ? m.memBus : n * busPerChip(m.memType);
  var gb = n * (m.memChipGB || 0), bw = bus && m.memGbps ? Math.round(bus / 8 * m.memGbps) : 0;
  var pr = pcieRate(m.pcieGen, m.pcieLanes);
  var auxW = auxs.reduce(function (s, a) { return s + (a.watts || 0); }, 0);
  var tot = 75 + auxW, tdp = m.tdp || 0;
  var cnt = {}, order = []; auxs.forEach(function (a) { if (!cnt[a.pins]) order.push(a.pins); cnt[a.pins] = (cnt[a.pins] || 0) + 1; });
  var auxName = auxs.length ? order.map(function (p) { return (cnt[p] > 1 ? cnt[p] + '× ' : '') + p + '-pin'; }).join(' + ') : 'none';
  var name = m.name || 'Untitled card', short = m.short || name;
  var dash = function (s) { return s ? String(s) : '—'; };

  /* ---- GPU ---- */
  var g = gi || { x: 235, y: 125, w: 130, h: 130, dw: 58, dh: 58 };
  var gpuPart = { cx: r1(g.x + g.w / 2), cy: r1(g.y + g.h / 2), pkg: r1(g.w), dw: r1(g.dw || 58), dh: r1(g.dh || 58), die: r1(g.dw || 58), label: g.label || m.chip || 'GPU', area: g.area || m.die || '' };
  gpuPart.specs = lines(sp.gpu, [[m.chip, m.arch].filter(Boolean).join(' · '), m.node, m.die, [m.shaders && m.shaders + ' ' + shaderLabel(m.vendor), m.tmu && m.tmu + ' TMU / ROP'].filter(Boolean).join(' · '), m.clock].filter(Boolean));
  if (!gpuPart.specs.length) gpuPart.specs = ['No details entered yet'];

  /* ---- memory ---- */
  var memSpecs = [];
  if (n) {
    memSpecs.push(n + '× ' + m.memType + ', ' + busPerChip(m.memType) + '-bit per chip');
    memSpecs.push(bus + '-bit bus');
    if (m.memGbps) memSpecs.push(m.memGbps + ' Gbps → ' + bw + ' GB/s');
    if (m.memChipGB) memSpecs.push(gb + ' GB (' + m.memChipGB + ' GB per chip)');
  } else memSpecs.push('No memory chips placed');
  if (ghosts.length) memSpecs.push('The board has ' + ghosts.length + ' empty footprint' + (ghosts.length > 1 ? 's' : ''));
  var memPart = { w: chips[0] ? r1(chips[0].w) : DEF.mem.w, h: chips[0] ? r1(chips[0].h) : DEF.mem.h,
    chips: chips.map(function (c) { return [r1(c.x), r1(c.y), r1(c.w), r1(c.h)]; }),
    ghosts: ghosts.map(function (c) { return [r1(c.x), r1(c.y), r1(c.w), r1(c.h)]; }), specs: lines(sp.mem, memSpecs) };

  /* ---- VRM (free placement: every phase is its own item) ---- */
  var vo = doc.opt || {}, vrmPart;
  if (phases.length) {
    var bbs = phases.map(function (p) { var sw = vo.vrmStage ? Math.max(8, Math.round(p.w * 0.45)) + 5 : 0, cw = vo.vrmCap ? 21 : 0; return { x: p.x - sw, y: p.y, w: p.w + sw + cw, h: p.h }; });
    var u = union(bbs);
    vrmPart = { dir: 'free', x: r1(u.x), y: r1(u.y), stage: !!vo.vrmStage, cap: !!vo.vrmCap, phases: phases.length,
      items: phases.map(function (p) { return { x: r1(p.x), y: r1(p.y), w: r1(p.w), h: r1(p.h) }; }), bbox: [r1(u.x), r1(u.y), r1(u.x + u.w), r1(u.y + u.h)],
      specs: lines(sp.vrm, [phases.length + ' power phase' + (phases.length > 1 ? 's' : ''), 'Each phase: one choke with its power stage', 'Core rail around 1 V under load']) };
  } else vrmPart = { dir: 'free', off: true, x: 0, y: 0, stage: false, cap: false, phases: 0, items: [], bbox: [0, 0, 0, 0], specs: ['Not present on this card'] };

  var rectPart = function (it, label, specs, dflt) {
    return it ? { x: r1(it.x), y: r1(it.y), w: r1(it.w), h: r1(it.h), label: it.label || label, specs: lines(sp[dflt], specs) } :
      { off: true, x: 0, y: 0, w: 0, h: 0, label: label, specs: ['Not present on this card'] };
  };
  var pwmPart = rectPart(pwm, 'PWM', ['Multi-phase controller'], 'pwm');
  var biosPart = rectPart(bios, 'SPI', ['SPI flash · vBIOS'], 'bios');
  var fanPart = rectPart(fan, 'FAN', ['4-pin PWM fan connector'], 'fan');

  /* ---- aux connectors (first one is the main part, the rest are drawn with it) ---- */
  var auxPart;
  if (auxs.length) {
    var a0 = auxs[0];
    auxPart = { x: r1(a0.x), y: r1(a0.y), w: r1(a0.w), h: r1(a0.h), pins: a0.pins, label: a0.pins + '-PIN · ' + a0.watts + ' W',
      more: auxs.slice(1).map(function (a) { return { x: r1(a.x), y: r1(a.y), w: r1(a.w), h: r1(a.h), pins: a.pins }; }),
      specs: lines(sp.aux, auxs.map(function (a) { return a.pins + '-pin PCIe · ' + a.watts + ' W'; }).concat(['+ 75 W slot = ' + tot + ' W budget', tdp ? 'TDP ' + tdp + ' W' : ''].filter(Boolean))) };
  } else auxPart = { off: true, x: 0, y: 0, w: 0, h: 0, pins: 0, label: '', specs: ['No connector: slot power only (75 W)'] };

  var pc = pi || { x: 150, w: 290 };
  var pcieSpecs = ['PCIe ' + m.pcieGen + ' ×' + m.pcieLanes + ' · ' + pr.gt + ' GT/s per lane', '≈' + pr.gbs + ' GB/s per direction'];
  var pciePart = { x: r1(pc.x), y: BH - 16, w: r1(Math.max(130, pc.w)), label: 'PCIe ' + m.pcieGen + ' ×' + m.pcieLanes, specs: lines(sp.pcie, pcieSpecs) };
  var portTxt = {}; prts.forEach(function (p) { portTxt[p.type] = (portTxt[p.type] || 0) + 1; });
  var ioSpecs = Object.keys(portTxt).length ? [Object.keys(portTxt).map(function (t) { return portTxt[t] + '× ' + t; }).join(' · ')] : ['No video outputs placed'];
  var mountPart = { pts: mounts.map(function (p) { return [r1(p.x), r1(p.y)]; }), specs: lines(sp.mount, [mounts.length + ' hole' + (mounts.length === 1 ? '' : 's') + ' around the GPU package', 'Spring-loaded cooler screws']) };

  var parts = { gpu: gpuPart, mem: memPart, vrm: vrmPart, pwm: pwmPart, aux: auxPart, pcie: pciePart, bios: biosPart, fan: fanPart, io: { specs: lines(sp.io, ioSpecs) }, mount: mountPart };

  /* ---- badge positions (numbered circles) ---- */
  var gb0 = boxOf({ g: 'gpu', x: g.x, y: g.y, w: g.w, h: g.w });
  var bbox = {
    gpu: gb0, mem: union(chips.concat(ghosts).map(boxOf)), vrm: vrmPart.off ? null : { x: vrmPart.bbox[0], y: vrmPart.bbox[1], w: vrmPart.bbox[2] - vrmPart.bbox[0], h: vrmPart.bbox[3] - vrmPart.bbox[1] },
    pwm: pwm && boxOf(pwm), aux: union(auxs.map(boxOf)), pcie: boxOf({ g: 'pcie', x: pc.x, w: pciePart.w }), bios: bios && boxOf(bios), fan: fan && boxOf(fan), mount: union(mounts.map(boxOf))
  };
  var taken = [], tags = {};
  A.ORDER.forEach(function (id) {
    if (id === 'io') { tags.io = [-17, -16]; return; }
    var bb = bbox[id]; if (!bb) return;
    var x = bb.x - 10, y = bb.y - 10, k = 0;
    while (k++ < 14 && taken.some(function (t) { return Math.abs(t[0] - x) < 24 && Math.abs(t[1] - y) < 24; })) { y += 24; if (y > BH) { y = -10; x += 24; } }
    x = clamp(x, -17, W + 30); taken.push([x, y]); tags[id] = [r1(x), r1(y)];
  });

  /* ---- flows (drawn over the board when the user toggles them) ---- */
  var power = [], gc = [gpuPart.cx, gpuPart.cy];
  var vb = bbox.vrm;
  if (vb) {
    var srcs = auxs.length ? auxs.map(function (a) { return [a.x + a.w / 2, a.y + a.h]; }) : [[clamp(gc[0], pc.x + 12, pc.x + pciePart.w - 12), BH]];
    srcs.forEach(function (s) { var t = nearestOnBox(s, vb); power.push(route(s, t.pt.map(r1), t.v)); });
    var vc = [vb.x + vb.w / 2, vb.y + vb.h / 2], tall = vb.h >= vb.w;
    var ctr = phases.map(function (p) { return [p.x + p.w / 2, p.y + p.h / 2]; }).sort(function (a, b) { return tall ? a[1] - b[1] : a[0] - b[0]; });
    if (ctr.length > 1) power.push(ctr);
    var dx = vc[0] - gc[0], dy = vc[1] - gc[1], hh = gpuPart.pkg / 2, ex, ey;
    if (Math.abs(dx) >= Math.abs(dy)) { ex = gc[0] + (dx >= 0 ? hh : -hh); ey = clamp(vc[1], gc[1] - hh + 8, gc[1] + hh - 8); power.push(route(vc, [ex, ey], false)); }
    else { ex = clamp(vc[0], gc[0] - hh + 8, gc[0] + hh - 8); ey = gc[1] + (dy >= 0 ? hh : -hh); power.push(route(vc, [ex, ey], true)); }
  }
  var flows = { power: power.map(function (p) { return p.map(function (q) { return [r1(q[0]), r1(q[1])]; }); }), pcie: [] };
  var px = clamp(gc[0], pc.x + 12, pc.x + pciePart.w - 12), py = gc[1] + gpuPart.pkg / 2;
  if (py < BH - 20) flows.pcie.push([[r1(px), BH], [r1(px), r1(py)]]);

  /* ---- cooler / airflow / exploded layers ---- */
  var co = doc.cooler || {}, blower = co.type === 'blower', nf = clamp(co.fans || 2, 1, 3), nt = doc.notes || {};
  var air;
  if (blower) air = { type: 'blower', fans: [{ cx: W - 90, cy: 190, r: 70 }], arrows: [120, 190, 260].map(function (y) { return [[W - 170, y], [10, y]]; }) };
  else {
    var rr = Math.min(120, Math.floor(W / nf / 2 - 8)), fs = [];
    for (var i = 0; i < nf; i++) fs.push({ cx: nf === 1 ? r1(gc[0]) : r1(W * (i + 0.5) / nf), cy: 190, r: rr });
    air = { type: 'axial', fans: fs, arrows: [] };
  }
  var hs = co.fins === 'u' ? 'u' : 'v', hp = !!co.heatpipes;
  var layers = [
    blower ? { id: 'shroud', kind: 'shroud-blower', t: 14, fa: 'شراود و فن بلوور', en: 'SHROUD + BLOWER FAN', tag: 'EXHAUSTS VIA I/O BRACKET', specs: lines(nt.shroud, ['Radial (blower) fan', 'Air leaves through the I/O bracket']), role: 'فن بلوور هوا را از بالای کارت می‌کشد و از طریق براکت به بیرون کیس می‌دهد.' }
      : { id: 'shroud', kind: 'shroud-axial', fans: nf, t: 14, fa: 'شراود و فن‌ها', en: 'SHROUD + ' + nf + '× AXIAL FAN', tag: 'PWM-CONTROLLED', specs: lines(nt.shroud, [nf + '× axial fan', 'PWM control with tach feedback']), role: 'فن‌های محوری هوا را روی فین‌ها می‌رانند و شراود مسیر هوا را هدایت می‌کند.' },
    { id: 'heatsink', kind: 'heatsink', fins: hs, heatpipes: hp, t: 26, fa: 'هیت‌سینک', en: 'HEATSINK', tag: hp ? 'AL FINS + CU HEATPIPES' : 'AL FIN STACK', specs: lines(nt.heatsink, ['Aluminium fin stack', hp ? 'Copper heatpipes spread the heat' : 'No heatpipes']), role: 'پره‌های آلومینیومی گرمای هسته را به جریان هوا می‌دهند.' },
    { id: 'base', kind: 'base', t: 6, fa: 'صفحه‌ی تماس و TIM', en: 'BASE PLATE + TIM', tag: 'PASTE + THERMAL PADS', specs: lines(nt.base, ['Thermal paste on the die', 'Thermal pads on VRM and VRAM']), role: 'خمیر حرارتی روی دای و پد حرارتی روی VRM و حافظه، گرما را به کولر منتقل می‌کنند.' },
    { id: 'pcb', kind: 'pcb', t: 12, fa: 'برد (PCB)', en: 'PCB ASSEMBLY', tag: 'GPU · ' + n + '× ' + m.memType + ' · VRM', specs: lines(nt.pcb, ['Multilayer FR-4 board', 'GPU, ' + n + '× ' + m.memType + ', VRM, connectors']), role: 'برد چندلایه با همه‌ی قطعات: GPU، حافظه، VRM و کانکتورها.' }
  ];
  if (co.backplate) layers.push({ id: 'backplate', kind: 'backplate', t: 8, fa: 'بک‌پلیت', en: 'BACKPLATE', tag: 'OPTIONAL · MODEL-DEPENDENT', specs: lines(nt.backplate, ['Stiffener and extra heat spreader']), role: 'برد را محکم نگه می‌دارد و روی بعضی مدل‌ها گرما را هم پخش می‌کند.' });

  var card = {
    id: doc.id, custom: true, vendor: m.vendor, short: short, name: name,
    chipline: [m.chip, m.arch].filter(Boolean).join(' · ') || m.vendor,
    board: { w: W, h: BH, len: m.len || '', wid: '' },
    boardModel: m.boardModel || name,
    qualityTxt: { fa: ['مشخصات: واردشده توسط سازنده', 'چیدمان: طراحی‌شده در ادیتور'], en: ['Specs: entered by the author', 'Layout: drawn in the editor'] },
    stats: [[m.shaders || '—', shaderLabel(m.vendor)], [bw ? String(bw) : '—', 'GB/s'], [tdp ? tdp + ' W' : '—', 'TDP'], [gb ? gb + ' GB' : '—', m.memType]],
    power: { slot: 75, aux: auxW, tdp: tdp, auxName: auxName },
    cmp: { chip: dash([m.chip, m.arch].filter(Boolean).join(' · ')), node: dash(m.node), die: dash(m.die), shaders: dash(m.shaders && m.shaders + ' ' + shaderLabel(m.vendor)), tmu: dash(m.tmu), clock: dash(m.clock),
      mem: gb ? gb + ' GB ' + m.memType + ' × ' + n + ' chips' : '—', bus: bus ? bus + '-bit' : '—', bw: bw ? bw + ' GB/s' : '—', tdp: tdp ? tdp + ' W' : '—',
      power: auxs.length ? auxName : 'None', len: dash(m.len), cooler: m.coolerText || (blower ? 'Blower' : nf + '× axial') },
    parts: parts, tags: tags, flows: flows, air: air, layers: layers, conf: conf,
    ports: prts.map(function (p) { return [p.type, r1(p.y), r1(p.h)]; })
  };
  return card;
}

/* ---------- validation: returns [{ level, code, ids, args }]. The editor turns codes into sentences. ---------- */
function validate(doc, card) {
  var out = [], it = doc.items, m = doc.meta, W = doc.board.w;
  function add(level, code, ids, args) { out.push({ level: level, code: code, ids: ids || [], args: args || {} }); }
  card = card || compile(doc);
  if (!m.name) add('error', 'noname');
  if (!m.chip) add('warn', 'nochip');
  if (!m.tdp) add('warn', 'notdp');
  var boxes = it.filter(function (i) { return i.g !== 'io'; }).map(function (i) { return { i: i, b: boxOf(i) }; });
  boxes.forEach(function (o) {
    var b = o.b, ox = Math.max(0, -b.x) + Math.max(0, b.x + b.w - W), oy = Math.max(0, -b.y) + Math.max(0, b.y + b.h - BH);
    var tol = o.i.g === 'aux' ? Math.max(14, b.h) : o.i.g === 'pcie' ? 2 : 10;
    if (ox > tol || (oy > tol && o.i.g !== 'aux')) add('warn', 'outside', [o.i.id], { g: o.i.g });
  });
  var seen = {};
  for (var a = 0; a < boxes.length; a++) for (var c = a + 1; c < boxes.length; c++) {
    var A1 = boxes[a], B1 = boxes[c];
    if (A1.i.g === 'pcie' || B1.i.g === 'pcie') continue;
    var ar = overlapArea(A1.b, B1.b), mn = Math.min(A1.b.w * A1.b.h, B1.b.w * B1.b.h);
    if (ar > mn * 0.12 && ar > 8) { var key = A1.i.g + B1.i.g; add('warn', 'overlap', [A1.i.id, B1.i.id], { a: A1.i.g, b: B1.i.g }); seen[key] = 1; if (out.length > 40) break; }
  }
  var nchips = it.filter(function (i) { return i.g === 'mem' && i.k === 'chip'; }).length;
  if (!nchips) add('warn', 'nomem');
  else { var bus = card.cmp.bus.replace(/\D/g, '') | 0; if (bus && [32, 64, 96, 128, 192, 256, 320, 384, 448, 512, 1024, 2048, 4096].indexOf(bus) < 0) add('info', 'oddbus', [], { bus: bus }); }
  if (!it.some(function (i) { return i.g === 'vrm'; })) add('info', 'novrm');
  var tot = card.power.slot + card.power.aux;
  if (m.tdp && m.tdp > tot) add('warn', 'budget', it.filter(function (i) { return i.g === 'aux'; }).map(function (i) { return i.id; }), { tdp: m.tdp, tot: tot });
  var mc = it.filter(function (i) { return i.g === 'mount'; }).length;
  if (mc && mc !== 4) add('info', 'mounts', [], { n: mc });
  if (!mc) add('info', 'nomounts');
  if (!it.some(function (i) { return i.g === 'io'; })) add('info', 'noports');
  var gpu = it.filter(function (i) { return i.g === 'gpu'; })[0];
  if (gpu && gpu.dw > gpu.w) add('warn', 'bigdie', [gpu.id]);
  if (!out.length) add('ok', 'allgood');
  return out;
}

/* ---------- import / export ---------- */
function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== 'arioncore-card') throw new Error('format');
  if (typeof raw.version === 'number' && raw.version > 1) throw new Error('version');
  var d = baseDoc(), rm = raw.meta || {}, m = d.meta;
  d.id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : d.id;
  d.created = num(raw.created, 0, 4e12, Date.now()); d.updated = num(raw.updated, 0, 4e12, Date.now());
  ['name', 'short', 'chip', 'arch', 'node', 'die', 'shaders', 'tmu', 'clock', 'len', 'coolerText', 'boardModel'].forEach(function (k) { m[k] = str(rm[k], 80); });
  m.vendor = VENDORS.indexOf(rm.vendor) >= 0 ? rm.vendor : 'Other';
  m.memType = MEM_TYPES.indexOf(rm.memType) >= 0 ? rm.memType : 'GDDR6';
  m.pcieGen = PCIE_GT[rm.pcieGen] ? rm.pcieGen : '4.0';
  m.pcieLanes = [1, 4, 8, 16].indexOf(+rm.pcieLanes) >= 0 ? +rm.pcieLanes : 16;
  m.tdp = num(rm.tdp, 0, 1500, 0); m.memChipGB = num(rm.memChipGB, 0, 64, 2); m.memGbps = num(rm.memGbps, 0, 100, 0); m.memBus = num(rm.memBus, 0, 8192, 0);
  d.board.w = Math.round(num(raw.board && raw.board.w, W_MIN, W_MAX, 720));
  var co = raw.cooler || {};
  d.cooler = { type: co.type === 'blower' ? 'blower' : 'axial', fans: Math.round(num(co.fans, 1, 3, 2)), fins: co.fins === 'u' ? 'u' : 'v', heatpipes: !!co.heatpipes, backplate: !!co.backplate };
  d.opt = { vrmStage: !(raw.opt && raw.opt.vrmStage === false), vrmCap: !(raw.opt && raw.opt.vrmCap === false) };
  A.ORDER.forEach(function (g) {
    if (raw.conf && raw.conf[g] === 'est') d.conf[g] = 'est';
    if (raw.specs && raw.specs[g]) d.specs[g] = String(raw.specs[g]).replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, '').slice(0, 1200);
  });
  ['shroud', 'heatsink', 'base', 'pcb', 'backplate'].forEach(function (k) { if (raw.notes && raw.notes[k]) d.notes[k] = String(raw.notes[k]).replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, '').slice(0, 1200); });
  var ids = {}, cnt = {};
  (Array.isArray(raw.items) ? raw.items : []).slice(0, 220).forEach(function (r) {
    if (!r || typeof r !== 'object' || !(r.g in Z)) return;
    if (SINGLE[r.g] && cnt[r.g]) return;
    var it = { id: typeof r.id === 'string' && /^[A-Za-z0-9_-]{3,24}$/.test(r.id) && !ids[r.id] ? r.id : rid('i'), g: r.g };
    ids[it.id] = 1; cnt[r.g] = (cnt[r.g] || 0) + 1;
    it.x = num(r.x, -300, 2200, 0); it.y = num(r.y, -300, 2200, 0);
    if (r.g !== 'mount') { it.w = num(r.w, 4, 600, (DEF[r.g] || {}).w || 40); it.h = num(r.h, 4, 600, (DEF[r.g] || {}).h || 40); }
    if (r.g === 'gpu') { it.h = it.w; it.dw = num(r.dw, 4, 400, 58); it.dh = num(r.dh, 4, 400, 58); it.label = str(r.label, 24); it.area = str(r.area, 24); }
    if (r.g === 'mem') it.k = r.k === 'ghost' ? 'ghost' : 'chip';
    if (r.g === 'aux') { it.pins = [2, 4, 6, 8, 10, 12, 16].indexOf(+r.pins) >= 0 ? +r.pins : 8; it.watts = Math.round(num(r.watts, 0, 1500, 150)); }
    if (r.g === 'pwm' || r.g === 'bios' || r.g === 'fan') it.label = str(r.label, 12) || DEF[r.g].label;
    if (r.g === 'io') { it.type = PORT_H[r.type] ? r.type : 'DP'; it.h = num(r.h, 8, 120, PORT_H[it.type]); delete it.w; delete it.x; }
    if (r.g === 'pcie') { it.w = Math.max(130, it.w); delete it.h; delete it.y; }
    if (r.g === 'mount') { delete it.w; delete it.h; }
    if (r.locked) it.locked = true;
    d.items.push(it);
  });
  if (!cnt.gpu) d.items.push(mk('gpu', { x: 235, y: 125, w: 130, h: 130, dw: 58, dh: 58, label: '', area: '' }));
  if (!cnt.pcie) d.items.push(mk('pcie', { x: 150, w: 290 }));
  var bg = raw.bg;
  if (bg && typeof bg.src === 'string' && bg.src.length < 9e6 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(bg.src)) {
    d.bg = { src: bg.src, w: num(bg.w, 1, 8000, 100), h: num(bg.h, 1, 8000, 100), x: num(bg.x, -3000, 3000, 0), y: num(bg.y, -3000, 3000, 0), s: num(bg.s, 0.02, 20, 1), op: num(bg.op, 0.05, 1, 0.5), show: bg.show !== false, lock: !!bg.lock };
  }
  return d;
}
function serialize(doc, withPhoto) {
  var d = clone(doc); d.updated = Date.now();
  if (!withPhoto) d.bg = baseDoc().bg;
  return JSON.stringify(d);
}

/* ---------- copy a compiled card (built-in or custom) into an editable doc ---------- */
function fromCard(c) {
  var d = baseDoc(), P = c.parts, g = P.gpu, m = d.meta, cm = c.cmp || {};
  d.board.w = clamp(Math.round(c.board.w), W_MIN, W_MAX);
  var chip = String(cm.chip || '').split('·');
  m.vendor = VENDORS.indexOf(c.vendor) >= 0 ? c.vendor : 'Other';
  m.name = str(c.name, 80); m.short = str(c.short, 80); m.chip = str(chip[0], 80); m.arch = str(chip.slice(1).join('·'), 80);
  m.node = str(cm.node, 80); m.die = str(cm.die, 80); m.shaders = str(String(cm.shaders || '').split(' ')[0], 80); m.tmu = str(cm.tmu, 80); m.clock = str(cm.clock, 80);
  m.tdp = c.power.tdp || 0; m.len = str(cm.len, 80); m.coolerText = str(cm.cooler, 80); m.boardModel = str(c.boardModel || '', 80);
  var mm = /(\d+)\s*GB\s+([A-Za-z0-9]+)\s*×\s*(\d+)/.exec(cm.mem || '');
  if (mm) { if (MEM_TYPES.indexOf(mm[2]) >= 0) m.memType = mm[2]; m.memChipGB = +mm[1] / +mm[3]; }
  var gbps = /(\d+(?:\.\d+)?)\s*Gbps/.exec((P.mem.specs || []).join(' ')); if (gbps) m.memGbps = +gbps[1];
  var pg = /PCIe (\d\.\d)/.exec((P.pcie.specs || []).join(' ')); if (pg && PCIE_GT[pg[1]]) m.pcieGen = pg[1];
  d.items = [];
  d.items.push(mk('gpu', { x: g.cx - g.pkg / 2, y: g.cy - g.pkg / 2, w: g.pkg, h: g.pkg, dw: g.dw || g.die, dh: g.dh || g.die, label: str(g.label, 24), area: str(g.area, 24) }));
  P.mem.chips.forEach(function (ch) { d.items.push(mk('mem', { k: 'chip', x: ch[0], y: ch[1], w: ch[2] || P.mem.w, h: ch[3] || P.mem.h })); });
  (P.mem.ghosts || []).forEach(function (ch) { d.items.push(mk('mem', { k: 'ghost', x: ch[0], y: ch[1], w: ch[2], h: ch[3] })); });
  var v = P.vrm;
  if (v.off) { /* none */ }
  else if (v.dir === 'free') v.items.forEach(function (r) { d.items.push(mk('vrm', r)); });
  else if (v.dir === 'v') v.rows.forEach(function (r) { d.items.push(mk('vrm', { x: v.x + v.ch.dx, y: r.y, w: r.w, h: r.h })); });
  else for (var i = 0; i < v.phases; i++) d.items.push(mk('vrm', { x: v.x + i * v.pitch, y: v.y, w: 38, h: 38 }));
  d.opt = { vrmStage: v.dir === 'free' ? !!v.stage : !!(v.st || v.dir !== 'v'), vrmCap: v.dir === 'free' ? !!v.cap : !!(v.cap || v.dir !== 'v') };
  [['pwm', 'PWM'], ['bios', 'SPI'], ['fan', 'FAN']].forEach(function (k) { var p = P[k[0]]; if (p && !p.off) d.items.push(mk(k[0], { x: p.x, y: p.y, w: p.w, h: p.h, label: str(String(p.label || k[1]).replace('?', ''), 12) })); });
  var ap = P.aux;
  if (ap && !ap.off && c.power.aux > 0) {
    var cnt = 1 + (ap.more ? ap.more.length : 0), each = Math.round(c.power.aux / cnt);
    d.items.push(mk('aux', { x: ap.x, y: ap.y, w: ap.w, h: ap.h, pins: ap.pins || 8, watts: each }));
    (ap.more || []).forEach(function (q) { d.items.push(mk('aux', { x: q.x, y: q.y, w: q.w, h: q.h, pins: q.pins || 8, watts: each })); });
  }
  d.items.push(mk('pcie', { x: P.pcie.x, w: P.pcie.w }));
  var y = 24; (c.ports || A.IO_PORTS).forEach(function (pt) {
    var t = PORT_H[pt[0]] ? pt[0] : 'DP';
    if (pt.length === 3) d.items.push(mk('io', { type: t, y: pt[1], h: pt[2] })); else { d.items.push(mk('io', { type: t, y: y, h: pt[1] })); y += pt[1] + 14; }
  });
  P.mount.pts.forEach(function (p) { d.items.push(mk('mount', { x: p[0], y: p[1] })); });
  A.ORDER.forEach(function (id) { if (P[id].specs && P[id].specs.length && !(P[id].off)) d.specs[id] = P[id].specs.join('\n'); if (c.conf && c.conf[id] === 'est') d.conf[id] = 'est'; });
  d.cooler.type = c.air && c.air.type === 'blower' ? 'blower' : 'axial';
  d.cooler.fans = clamp((c.air && c.air.fans ? c.air.fans.length : 2) || 2, 1, 3);
  c.layers.forEach(function (l) { if (l.id === 'heatsink') { d.cooler.fins = l.fins === 'u' ? 'u' : 'v'; d.cooler.heatpipes = !!l.heatpipes; } if (l.id === 'backplate') d.cooler.backplate = true; });
  return sanitize(JSON.parse(JSON.stringify(d)));
}

A.model = {
  BH: BH, W_MIN: W_MIN, W_MAX: W_MAX, Z: Z, PORT_H: PORT_H, PORT_TYPES: PORT_TYPES, MEM_TYPES: MEM_TYPES, VENDORS: VENDORS, PCIE_GT: PCIE_GT, SINGLE: SINGLE, DEF: DEF, ID_RE: ID_RE,
  mk: mk, rid: rid, newId: cardId, newDoc: newDoc, fromCard: fromCard, compile: compile, validate: validate, sanitize: sanitize, serialize: serialize, clone: clone,
  boxOf: boxOf, setBox: setBox, zOf: zOf, union: union, shaderLabel: shaderLabel, r1: r1, clamp: clamp
};
})(window.A = window.A || {});
