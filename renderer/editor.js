/* Card editor: draw a graphics card board on a canvas and turn it into a card for the atlas.
   Layout: tool column (palette + outline) | canvas | inspector tabs. The canvas shows the REAL blueprint renderer
   (draw.js) with an interactive overlay on top, so what you edit is exactly what the atlas will show.
   Document model, compile step, validation and import/export live in cardmodel.js. */
(function (A) {
'use strict';
var L = A.L, M = A.model, D = A.draw, esc = A.esc, ui = A.ui;
var OX = 100, OY = 80;                       /* board origin inside the renderTop() svg */
var BH = M.BH;
var page = document.getElementById('page');
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var S = null;                                /* the open editing session */
var clip = [];                               /* copied items (kept across cards) */
var GRIDS = [1, 2, 5, 10, 20];
var HELP_KEY = 'arioncore.editor.help';

/* ---------- small helpers ---------- */
function r1(n) { return Math.round(n * 10) / 10; }
function fmt(n) { return String(r1(n)); }
function lockX(it) { return it.g === 'io'; }
function lockY(it) { return it.g === 'pcie'; }
function minSize(it) { return it.g === 'gpu' ? 40 : it.g === 'pcie' ? 130 : it.g === 'io' ? 10 : it.g === 'aux' ? 28 : 6; }
function byId(id) { return S.doc.items.filter(function (i) { return i.id === id; })[0]; }
function selItems() { return S.sel.map(byId).filter(Boolean); }
function sn(v) { return S.snap ? Math.round(v / S.grid) * S.grid : r1(v); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* no storage */ } }
function gname(it) {
  if (it.g === 'mem' && it.k === 'ghost') return L('جای خالی حافظه', 'Empty footprint');
  if (it.g === 'io') return L('پورت ', 'Port ') + it.type;
  return A.gName(it.g);
}
function itemName(it) {
  var same = S.doc.items.filter(function (o) { return o.g === it.g && o.k === it.k; });
  return gname(it) + (same.length > 1 ? ' ' + (same.indexOf(it) + 1) : '');
}

/* ---------- icons ---------- */
var IC = {
  undo: 'M3 7h7a4 4 0 0 1 0 8H6M3 7l3-3M3 7l3 3', redo: 'M13 7H6a4 4 0 0 0 0 8h4M13 7l-3-3M13 7l-3 3',
  fit: 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4', grid: 'M2 2h12v12H2zM2 6h12M2 10h12M6 2v12M10 2v12',
  snap: 'M4 2v6a4 4 0 0 0 8 0V2M4 5h3M9 5h3', flow: 'M2 12c3-8 5 4 12-6M11 4h3v3',
  help: 'M8 14.5A6.5 6.5 0 1 0 8 1.5a6.5 6.5 0 0 0 0 13zM6.2 6.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.8.7-.8 1.4M8 11.6v.1',
  exp: 'M8 2v8M5 7l3 3 3-3M3 13h10', back: 'M10 3L5 8l5 5', plus: 'M8 3v10M3 8h10', minus: 'M3 8h10',
  sel: 'M3 2l9 5-4 1-1 4z', hand: 'M8 2v12M2 8h12M8 2L6 4M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2',
  img: 'M2 3h12v10H2zM2 11l4-4 3 3 2-2 3 3', lpan: 'M2 2h12v12H2zM6 2v12', rpan: 'M2 2h12v12H2zM10 2v12',
  dup: 'M5 5h8v8H5zM3 11V3h8', trash: 'M3 4h10M6 4V2h4v2M5 4l.6 9h4.8L11 4', rot: 'M13 8a5 5 0 1 1-1.5-3.5M13 2v3h-3',
  lock: 'M4 7h8v6H4zM6 7V5a2 2 0 0 1 4 0v2', open: 'M9 3h4v4M13 3L7 9M11 9v4H3V5h4',
  al: 'M2 2v12M5 4h8M5 9h5', ac: 'M8 2v12M3 4h10M5 9h6', ar: 'M14 2v12M3 4h8M6 9h5', at: 'M2 2h12M4 5v8M9 5v5', am: 'M2 8h12M4 3v10M9 5v6', ab: 'M2 14h12M4 3v8M9 6v5',
  dh: 'M2 2v12M14 2v12M6 5h4v6H6z', dv: 'M2 2h12M2 14h12M5 6h6v4H5z', warn: 'M8 2L1.5 13.5h13zM8 6.5v3.5M8 12v.1', ok: 'M3 8.5l3.2 3L13 4.5', info: 'M8 14.5A6.5 6.5 0 1 0 8 1.5a6.5 6.5 0 0 0 0 13zM8 7v4M8 4.8v.1'
};
function ico(n, cls) { return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="' + IC[n] + '" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
function palIcon(id) {
  var s = 'fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"', b = '<svg class="pi" viewBox="0 0 28 20" width="28" height="20" aria-hidden="true">';
  var m = {
    chip: '<rect x="5" y="3" width="18" height="14" ' + s + '/><circle cx="8.5" cy="6.5" r="1" ' + s + '/>',
    ghost: '<rect x="5" y="3" width="18" height="14" ' + s + ' stroke-dasharray="3 2"/>',
    vrm: '<rect x="6" y="3" width="16" height="14" ' + s + '/><circle cx="14" cy="10" r="4" ' + s + '/>',
    pwm: '<rect x="8" y="4" width="12" height="12" ' + s + '/><path d="M5 7h3M5 10h3M5 13h3M20 7h3M20 10h3M20 13h3" ' + s + '/>',
    aux: '<rect x="3" y="3" width="22" height="14" ' + s + '/><path d="M7 7h3M12 7h3M17 7h3M7 13h3M12 13h3M17 13h3" ' + s + '/>',
    bios: '<rect x="8" y="5" width="12" height="10" ' + s + '/><circle cx="10.5" cy="7.5" r=".8" ' + s + '/>',
    fan: '<rect x="4" y="6" width="20" height="8" ' + s + '/><path d="M8 6v8M12 6v8M16 6v8M20 6v8" ' + s + '/>',
    mount: '<circle cx="14" cy="10" r="5" ' + s + '/><path d="M9 10h10M14 5v10" ' + s + '/>',
    port: '<rect x="5" y="5" width="18" height="10" ' + s + '/><path d="M8 9h12" ' + s + '/>'
  };
  return b + (m[id.indexOf('port:') === 0 ? 'port' : id] || m.chip) + '</svg>';
}

/* ---------- history, autosave ---------- */
function snapshot() { return M.clone(S.doc); }
function jsonOf(d) { return JSON.stringify(Object.assign({}, d, { bg: Object.assign({}, d.bg, { src: d.bg.src ? 1 : 0 }), updated: 0 })); }
function pushHist() {
  var j = jsonOf(S.doc); if (S.hist[S.hp] && S.hist[S.hp].j === j) return false;
  S.hist = S.hist.slice(0, S.hp + 1); S.hist.push({ j: j, d: snapshot() });
  if (S.hist.length > 120) S.hist.shift();
  S.hp = S.hist.length - 1; return true;
}
function restore(h) {
  S.doc = M.clone(h.d);
  S.sel = S.sel.filter(function (id) { return !!byId(id); });
  markDirty(); refreshAll();
}
function undo() { if (S.hp > 0) { S.hp--; restore(S.hist[S.hp]); } }
function redo() { if (S.hp < S.hist.length - 1) { S.hp++; restore(S.hist[S.hp]); } }
function markDirty() {
  S.saved = false; S.doc.updated = Date.now(); drawSaveState();
  clearTimeout(S.saveT); S.saveT = setTimeout(save, 700);
  clearTimeout(S.valT); S.valT = setTimeout(function () { revalidate(); }, 250);
}
async function save() {
  if (!S) return;
  clearTimeout(S.saveT);
  var doc = S.doc, ok = false;
  try { ok = await A.store.save(doc); A.registerDoc(doc); } catch (_) { ok = false; }
  if (S && S.doc === doc) { S.saved = ok; S.saveFail = !ok; drawSaveState(); }
}
/* commit: record an undo step (if something changed) and refresh. opts.pane rebuilds the inspector too. */
function commit(opts) {
  opts = opts || {};
  if (pushHist()) markDirty();
  if (opts.pane) refreshAll(); else { requestDraw(); syncFields(); drawLeft(); updateTop(); drawStatus(); }
}
function live() { markDirty(); requestDraw(); syncFields(); drawStatus(); }

/* ---------- selection ---------- */
function setSel(ids) {
  var same = ids.length === S.sel.length && ids.every(function (v, i) { return v === S.sel[i]; });
  S.sel = ids; if (same) { requestDraw(); return; }
  if (ids.length && S.tab !== 'props' && S.tab !== 'check') S.tab = 'props';
  drawRight(); drawLeft(); requestDraw(); drawStatus();
}
function toggleSel(id) { var i = S.sel.indexOf(id); setSel(i >= 0 ? S.sel.filter(function (x) { return x !== id; }) : S.sel.concat([id])); }

/* ---------- document operations ---------- */
function viewCenter() { var r = viewEl.getBoundingClientRect(); return toBoard({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); }
function place(it, at) {
  var d = S.doc, b = M.boxOf(it), same = d.items.filter(function (o) { return o !== it && o.g === it.g && o.k === it.k; });
  var x, y;
  if (at) { x = at.x - b.w / 2; y = at.y - b.h / 2; }
  else if (it.g === 'io') { var last = same.length ? Math.max.apply(null, same.map(function (o) { return o.y + o.h; })) : 10; it.y = Math.min(BH - it.h, sn(last + 14)); return; }
  else if (it.g === 'mount') {
    var gpu = d.items.filter(function (o) { return o.g === 'gpu'; })[0], c = [gpu.x + gpu.w / 2, gpu.y + gpu.h / 2], q = same.length % 4, o = gpu.w / 2 + 34;
    it.x = sn(c[0] + (q % 2 ? o : -o)); it.y = sn(c[1] + (q < 2 ? -o : o)); return;
  } else if (same.length) {
    var l = same[same.length - 1], lb = M.boxOf(l);
    if (it.g === 'mem' || it.g === 'vrm') { it.w = l.w; it.h = l.h; b = M.boxOf(it); }
    if (it.g === 'aux') { x = lb.x - b.w - 10; y = lb.y; }
    else { x = lb.x; y = lb.y + lb.h + 8; if (y + b.h > BH - 4) { x = lb.x + lb.w + 8; y = same[0].y; } }
  } else { var vc = viewCenter(); x = vc.x - b.w / 2; y = vc.y - b.h / 2; if (it.g === 'aux') y = -3; }
  it.x = sn(x); it.y = sn(y);
}
function addItem(kind, at) {
  var it;
  if (kind === 'chip' || kind === 'ghost') it = M.mk('mem', { k: kind });
  else if (kind.indexOf('port:') === 0) { var t = kind.slice(5); it = M.mk('io', { type: t, h: M.PORT_H[t] }); }
  else {
    if (M.SINGLE[kind] && S.doc.items.some(function (o) { return o.g === kind; })) { var ex = S.doc.items.filter(function (o) { return o.g === kind; })[0]; setSel([ex.id]); ui.toast(L('«' + A.gName(kind) + '» روی کارت فقط یکی است؛ همان انتخاب شد.', 'A card has only one “' + A.gName(kind) + '”; selected the existing one.')); return; }
    it = M.mk(kind);
  }
  place(it, at); S.doc.items.push(it); S.sel = [it.id];
  commit({ pane: true });
}
function removeItems(ids) {
  var keep = [], blocked = false;
  S.doc.items = S.doc.items.filter(function (it) { if (ids.indexOf(it.id) < 0) return true; if (it.g === 'gpu' || it.g === 'pcie') { blocked = true; return true; } return false; });
  if (blocked) ui.toast(L('هسته‌ی GPU و لبه‌ی PCIe را نمی‌شود حذف کرد.', 'The GPU and the PCIe edge cannot be deleted.'));
  S.sel = S.sel.filter(function (id) { return !!byId(id); });
  commit({ pane: true });
}
function cloneItems(list, dx, dy) {
  var out = [];
  list.forEach(function (it) {
    if (M.SINGLE[it.g] && (it.g === 'gpu' || it.g === 'pcie' || S.doc.items.some(function (o) { return o.g === it.g; }))) return;
    var c = JSON.parse(JSON.stringify(it)); c.id = M.rid('i'); delete c.locked;
    if (it.g === 'io') c.y = Math.min(BH - c.h, it.y + it.h + 14); else if (it.g === 'pcie') return; else { c.x = r1(it.x + dx); c.y = r1(it.y + dy); }
    out.push(c);
  });
  return out;
}
function duplicate() {
  var its = selItems(); if (!its.length) return;
  var off = S.snap ? Math.max(S.grid, 10) : 10, cl = cloneItems(its, off, off);
  if (!cl.length) { ui.toast(L('این قطعه را نمی‌شود تکثیر کرد.', 'This part cannot be duplicated.')); return; }
  S.doc.items = S.doc.items.concat(cl); S.sel = cl.map(function (c) { return c.id; }); commit({ pane: true });
}
function copy() { var its = selItems(); if (its.length) { clip = its.map(function (i) { return JSON.parse(JSON.stringify(i)); }); ui.toast(L('کپی شد.', 'Copied.')); } }
function paste() {
  if (!clip.length) return;
  S.pasteN = (S.pasteN || 0) + 1; var off = 14 * S.pasteN, cl = cloneItems(clip, off, off);
  if (!cl.length) { ui.toast(L('چیزی برای چسباندن نیست (هر کارت فقط یک PWM، BIOS و هدر فن دارد).', 'Nothing to paste (a card has one PWM, BIOS and fan header).')); return; }
  S.doc.items = S.doc.items.concat(cl); S.sel = cl.map(function (c) { return c.id; }); commit({ pane: true });
}
function rotate() {
  var n = 0;
  selItems().forEach(function (it) {
    if (it.locked || ['mem', 'vrm', 'pwm', 'aux', 'bios', 'fan'].indexOf(it.g) < 0) return;
    var cx = it.x + it.w / 2, cy = it.y + it.h / 2, w = it.w; it.w = it.h; it.h = w; it.x = r1(cx - it.w / 2); it.y = r1(cy - it.h / 2); n++;
  });
  if (n) commit({ pane: true });
}
function nudge(dx, dy) {
  var n = 0; selItems().forEach(function (it) { if (it.locked) return; if (!lockX(it)) it.x = r1(it.x + dx); if (!lockY(it)) it.y = r1(it.y + dy); n++; });
  if (n) { commit(); }
}
function toggleLock() {
  var its = selItems(); if (!its.length) return; var to = !its.every(function (i) { return i.locked; });
  its.forEach(function (i) { if (to) i.locked = true; else delete i.locked; }); commit({ pane: true });
}
function align(mode) {
  var its = selItems().filter(function (i) { return !i.locked; }); if (its.length < 2) return;
  var bs = its.map(M.boxOf), u = M.union(bs);
  its.forEach(function (it, i) {
    var b = Object.assign({}, bs[i]);
    if (mode === 'l') b.x = u.x; else if (mode === 'cx') b.x = u.x + u.w / 2 - b.w / 2; else if (mode === 'r') b.x = u.x + u.w - b.w;
    else if (mode === 't') b.y = u.y; else if (mode === 'cy') b.y = u.y + u.h / 2 - b.h / 2; else if (mode === 'b') b.y = u.y + u.h - b.h;
    if ('l cx r'.indexOf(mode) >= 0 && lockX(it)) return; if ('t cy b'.indexOf(mode) >= 0 && lockY(it)) return;
    b.x = r1(b.x); b.y = r1(b.y); M.setBox(it, b);
  });
  commit();
}
function distribute(axis) {
  var its = selItems().filter(function (i) { return !i.locked && !(axis === 'x' ? lockX(i) : lockY(i)); }); if (its.length < 3) { ui.toast(L('برای توزیع، دست‌کم ۳ قطعه انتخاب کن.', 'Select at least 3 parts to distribute.')); return; }
  var k = axis === 'x' ? ['x', 'w'] : ['y', 'h'], rows = its.map(function (i) { return { it: i, b: M.boxOf(i) }; }).sort(function (a, b) { return a.b[k[0]] - b.b[k[0]]; });
  var first = rows[0].b[k[0]], last = rows[rows.length - 1].b[k[0]] + rows[rows.length - 1].b[k[1]], sum = rows.reduce(function (s, r) { return s + r.b[k[1]]; }, 0), gap = (last - first - sum) / (rows.length - 1), pos = first;
  rows.forEach(function (r) { var b = Object.assign({}, r.b); b[k[0]] = r1(pos); M.setBox(r.it, b); pos += b[k[1]] + gap; });
  commit();
}
function arrayCopy(n, dx, dy) {
  var its = selItems(); n = Math.max(1, Math.min(30, n | 0)); var out = [];
  if (!its.length) return;
  for (var i = 1; i <= n; i++) out = out.concat(cloneItems(its, dx * i, dy * i));
  if (!out.length) { ui.toast(L('این قطعه را نمی‌شود ردیف کرد.', 'This part cannot be arrayed.')); return; }
  S.doc.items = S.doc.items.concat(out); S.sel = S.sel.concat(out.map(function (c) { return c.id; })); commit({ pane: true });
}

/* ---------- canvas: view, coordinates ---------- */
var viewEl, svgEl, prevEl;
function toWorld(ev) {
  var r = viewEl.getBoundingClientRect(), v = S.view;
  return { x: v.cx + (ev.clientX - r.left - r.width / 2) / v.k, y: v.cy + (ev.clientY - r.top - r.height / 2) / v.k };
}
function toBoard(ev) { var w = toWorld(ev); return { x: w.x - OX, y: w.y - OY }; }
function applyView() {
  var r = viewEl.getBoundingClientRect(), v = S.view; if (!v || !r.width) return;
  var w = r.width / v.k, h = r.height / v.k;
  svgEl.setAttribute('viewBox', [v.cx - w / 2, v.cy - h / 2, w, h].map(function (n) { return n.toFixed(2); }).join(' '));
}
function fitView() {
  var r = viewEl.getBoundingClientRect(); if (!r.width) return;
  var W = S.doc.board.w, x0 = OX - 80, x1 = OX + W + 70, y0 = OY - 50, y1 = OY + BH + 60;
  S.view = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k: M.clamp(Math.min(r.width / (x1 - x0), r.height / (y1 - y0)), 0.2, 6) };
  applyView(); requestDraw(); drawStatus();
}
function zoomAt(cx, cy, f) {
  var v = S.view, before = toWorld({ clientX: cx, clientY: cy }); v.k = M.clamp(v.k * f, 0.2, 10);
  var after = toWorld({ clientX: cx, clientY: cy }); v.cx += before.x - after.x; v.cy += before.y - after.y;
  applyView(); requestDraw(); drawStatus();
}
function zoomCenter(f) { var r = viewEl.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, f); }

/* ---------- canvas: drawing ---------- */
var raf = 0;
function requestDraw() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (S && viewEl && viewEl.isConnected) drawCanvas(); }); }
function ordered() { return S.doc.items.slice().sort(function (a, b) { return M.zOf(a) - M.zOf(b); }); }
function drawCanvas() {
  if (S.mode !== 'edit' || !S.view) return;
  var card = S.card = M.compile(S.doc), k = S.view.k, bg = S.doc.bg, h = '';
  var gs = S.grid; while (gs * k < 7) gs *= 5;
  h += '<defs><pattern id="edg1" x="' + OX + '" y="' + OY + '" width="' + gs + '" height="' + gs + '" patternUnits="userSpaceOnUse"><path d="M' + gs + ' 0H0V' + gs + '" fill="none" stroke="rgba(143,211,255,.10)" stroke-width="' + (1 / k).toFixed(3) + '"/></pattern>' +
    '<pattern id="edg2" x="' + OX + '" y="' + OY + '" width="' + gs * 5 + '" height="' + gs * 5 + '" patternUnits="userSpaceOnUse"><path d="M' + gs * 5 + ' 0H0V' + gs * 5 + '" fill="none" stroke="rgba(143,211,255,.22)" stroke-width="' + (1 / k).toFixed(3) + '"/></pattern></defs>';
  if (S.showGrid) h += '<rect x="-3000" y="-3000" width="7000" height="7000" fill="url(#edg1)"/><rect x="-3000" y="-3000" width="7000" height="7000" fill="url(#edg2)"/>';
  if (bg.src && bg.show) h += '<g transform="translate(' + OX + ',' + OY + ')"><image href="' + bg.src + '" x="' + bg.x + '" y="' + bg.y + '" width="' + r1(bg.w * bg.s) + '" height="' + r1(bg.h * bg.s) + '" opacity="' + bg.op + '" preserveAspectRatio="none"/></g>';
  h += D.renderTop(card, { mini: true });
  h += overlay(card, k);
  svgEl.setAttribute('class', 'top-svg ed-svg' + (S.showFlows ? ' f-power f-data' : '') + (S.tool === 'pan' ? ' t-pan' : ''));
  svgEl.innerHTML = h;
}
function handlePts(it, b) {
  var all = { nw: [b.x, b.y], n: [b.x + b.w / 2, b.y], ne: [b.x + b.w, b.y], e: [b.x + b.w, b.y + b.h / 2], se: [b.x + b.w, b.y + b.h], s: [b.x + b.w / 2, b.y + b.h], sw: [b.x, b.y + b.h], w: [b.x, b.y + b.h / 2] };
  var keep = it.g === 'gpu' ? ['nw', 'ne', 'se', 'sw'] : it.g === 'pcie' ? ['w', 'e'] : it.g === 'io' ? ['n', 's'] : it.g === 'mount' ? [] : Object.keys(all);
  var o = {}; keep.forEach(function (n) { o[n] = all[n]; }); return o;
}
function overlay(card, k) {
  var W = S.doc.board.w, h = '<g transform="translate(' + OX + ',' + OY + ')" class="ed-ov">', px = 1 / k;
  ordered().forEach(function (it) {
    var b = M.boxOf(it), sel = S.sel.indexOf(it.id) >= 0;
    h += '<rect class="ed-hit' + (sel ? ' sel' : '') + (it.locked ? ' lk' : '') + '" data-id="' + it.id + '" x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '"><title>' + esc(itemName(it)) + (it.locked ? ' 🔒' : '') + '</title></rect>';
    if (it.locked) h += '<g transform="translate(' + (b.x + b.w - 7 * px) + ',' + (b.y + 7 * px) + ') scale(' + px + ')" class="ed-lk"><rect x="-4" y="-1" width="8" height="6" rx="1"/><path d="M-2.5 -1V-3a2.5 2.5 0 0 1 5 0V-1" fill="none"/></g>';
  });
  var its = selItems();
  if (its.length) {
    var u = M.union(its.map(M.boxOf));
    if (its.length > 1) h += '<rect class="ed-ub" x="' + u.x + '" y="' + u.y + '" width="' + u.w + '" height="' + u.h + '"/>';
    var lab = its.length === 1 ? fmt(u.w) + ' × ' + fmt(u.h) : its.length + ' ' + L('مورد', 'items');
    if (its[0].g === 'mount' && its.length === 1) lab = 'x ' + fmt(its[0].x) + '  y ' + fmt(its[0].y);
    h += '<text class="ed-dim" x="' + (u.x + u.w / 2) + '" y="' + (u.y + u.h + 15 * px) + '" font-size="' + 11 * px + '" text-anchor="middle">' + lab + '</text>';
    if (its.length === 1 && !its[0].locked) {
      var hp = handlePts(its[0], u), hs = 8 * px;
      Object.keys(hp).forEach(function (n) { h += '<rect class="ed-h" data-h="' + n + '" x="' + (hp[n][0] - hs / 2) + '" y="' + (hp[n][1] - hs / 2) + '" width="' + hs + '" height="' + hs + '"/>'; });
    }
  }
  h += '<rect class="ed-bw" x="' + (W - 3 * px) + '" y="' + (BH / 2 - 18 * px) + '" width="' + 6 * px + '" height="' + 36 * px + '" rx="' + 2 * px + '"><title>' + esc(L('کشیدن برای تغییر طول برد', 'Drag to change the board length')) + '</title></rect>';
  (S.guides || []).forEach(function (g) {
    h += g.v != null ? '<line class="ed-gd" x1="' + g.v + '" y1="-30" x2="' + g.v + '" y2="' + (BH + 30) + '"/>' : '<line class="ed-gd" x1="-30" y1="' + g.h + '" x2="' + (W + 30) + '" y2="' + g.h + '"/>';
  });
  if (S.drag && S.drag.t === 'marq') {
    var a = S.drag.p0, c = S.drag.p1; h += '<rect class="ed-mq" x="' + Math.min(a.x, c.x) + '" y="' + Math.min(a.y, c.y) + '" width="' + Math.abs(c.x - a.x) + '" height="' + Math.abs(c.y - a.y) + '"/>';
  }
  if (S.tool === 'image' && S.doc.bg.src) { var bg = S.doc.bg; h += '<rect class="ed-imgbox" x="' + bg.x + '" y="' + bg.y + '" width="' + bg.w * bg.s + '" height="' + bg.h * bg.s + '"/>'; }
  return h + '</g>';
}

/* ---------- canvas: hit testing, snapping ---------- */
function hitItem(p) {
  var tol = 3 / S.view.k, list = ordered();
  for (var i = list.length - 1; i >= 0; i--) {
    var b = M.boxOf(list[i]);
    if (p.x >= b.x - tol && p.x <= b.x + b.w + tol && p.y >= b.y - tol && p.y <= b.y + b.h + tol) return list[i];
  }
  return null;
}
function hitHandle(p) {
  if (S.sel.length !== 1) return null; var it = byId(S.sel[0]); if (!it || it.locked) return null;
  var b = M.boxOf(it), hp = handlePts(it, b), tol = 7 / S.view.k, best = null;
  Object.keys(hp).forEach(function (n) { if (Math.abs(p.x - hp[n][0]) <= tol && Math.abs(p.y - hp[n][1]) <= tol) best = n; });
  return best ? { it: it, h: best, box: b } : null;
}
function hitBW(p) { var W = S.doc.board.w, t = 8 / S.view.k; return Math.abs(p.x - W) <= t && Math.abs(p.y - BH / 2) <= 24 / S.view.k; }
function lines(exclude) {
  var xs = [0, S.doc.board.w / 2, S.doc.board.w], ys = [0, BH / 2, BH];
  S.doc.items.forEach(function (it) {
    if (exclude.indexOf(it) >= 0) return; var b = M.boxOf(it);
    if (it.g !== 'io') xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  });
  return { xs: xs, ys: ys };
}
function snapMove(d, dx, dy, free) {
  var u = M.union(d.orig.map(function (o) { return o.box; })), guides = [], thr = 6 / S.view.k, ln = d.lines || (d.lines = lines(d.orig.map(function (o) { return o.it; })));
  function axis(pos, size, cands, delta, isX) {
    var pts = [pos + delta, pos + delta + size / 2, pos + delta + size], best = null;
    if (!free) pts.forEach(function (pt) { cands.forEach(function (c) { var dd = c - pt; if (Math.abs(dd) <= thr && (!best || Math.abs(dd) < Math.abs(best.dd))) best = { dd: dd, c: c }; }); });
    if (best) { guides.push(isX ? { v: best.c } : { h: best.c }); return delta + best.dd; }
    return S.snap && !free ? Math.round((pos + delta) / S.grid) * S.grid - pos : delta;
  }
  var all = d.orig.every(function (o) { return lockX(o.it); }), allY = d.orig.every(function (o) { return lockY(o.it); });
  return { dx: all ? 0 : axis(u.x, u.w, ln.xs, dx, true), dy: allY ? 0 : axis(u.y, u.h, ln.ys, dy, false), guides: guides };
}
function clampBox(it, b) {
  if (it.g === 'io') b.y = M.clamp(b.y, 0, BH - b.h);
  if (it.g === 'pcie') b.x = M.clamp(b.x, 0, S.doc.board.w - b.w);
}

/* ---------- canvas: pointer interaction ---------- */
function onDown(e) {
  if (S.mode !== 'edit' || (e.button !== 0 && e.button !== 1)) return;
  hideCtx(); viewEl.focus({ preventScroll: true }); e.preventDefault();
  try { viewEl.setPointerCapture(e.pointerId); } catch (_) { /* synthetic */ }
  if (e.button === 1 || S.space || S.tool === 'pan') { S.drag = { t: 'pan', sx: e.clientX, sy: e.clientY, cx: S.view.cx, cy: S.view.cy }; viewEl.classList.add('grabbing'); return; }
  var p = toBoard(e), bg = S.doc.bg;
  if (S.tool === 'image' && bg.src && !bg.lock) { S.drag = { t: 'img', p0: p, x0: bg.x, y0: bg.y }; return; }
  var hh = hitHandle(p);
  if (hh) { S.drag = { t: 'resize', it: hh.it, h: hh.h, box: hh.box }; return; }
  if (hitBW(p)) { S.drag = { t: 'bw', w0: S.doc.board.w, p0: p }; return; }
  var it = hitItem(p);
  if (it) {
    if (e.shiftKey || e.ctrlKey || e.metaKey) { toggleSel(it.id); return; }
    if (S.sel.indexOf(it.id) < 0) setSel([it.id]);
    var mv = selItems().filter(function (i) { return !i.locked; });
    if (mv.length) S.drag = { t: 'move', p0: p, orig: mv.map(function (i) { return { it: i, box: M.boxOf(i) }; }), moved: false, cx: e.clientX, cy: e.clientY };
  } else {
    var base = e.shiftKey ? S.sel.slice() : []; if (!e.shiftKey) setSel([]);
    S.drag = { t: 'marq', p0: p, p1: p, base: base };
  }
}
function onMove(e) {
  if (S.mode !== 'edit') return;
  var p = toBoard(e); S.cursor = p; drawCursor();
  var d = S.drag;
  if (!d) { hoverCursor(p); return; }
  if (d.t === 'pan') { S.view.cx = d.cx - (e.clientX - d.sx) / S.view.k; S.view.cy = d.cy - (e.clientY - d.sy) / S.view.k; applyView(); requestDraw(); return; }
  if (d.t === 'move') {
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 3) return;
    d.moved = true; var r = snapMove(d, p.x - d.p0.x, p.y - d.p0.y, e.altKey);
    d.orig.forEach(function (o) { var b = Object.assign({}, o.box); if (!lockX(o.it)) b.x = r1(b.x + r.dx); if (!lockY(o.it)) b.y = r1(b.y + r.dy); clampBox(o.it, b); M.setBox(o.it, b); });
    S.guides = r.guides; live(); return;
  }
  if (d.t === 'resize') { doResize(d, p, e); live(); return; }
  if (d.t === 'bw') { S.doc.board.w = Math.round(M.clamp(d.w0 + (p.x - d.p0.x), M.W_MIN, M.W_MAX) / (S.snap ? S.grid : 1)) * (S.snap ? S.grid : 1); live(); return; }
  if (d.t === 'img') { var bg = S.doc.bg; bg.x = r1(d.x0 + p.x - d.p0.x); bg.y = r1(d.y0 + p.y - d.p0.y); live(); return; }
  if (d.t === 'marq') { d.p1 = p; requestDraw(); }
}
function doResize(d, p, e) {
  var it = d.it, ob = d.box, min = minSize(it), b = Object.assign({}, ob), x = sn(p.x), y = sn(p.y), h = d.h;
  if (it.g === 'gpu') {
    var cx = ob.x + ob.w / 2, cy = ob.y + ob.h / 2, s = Math.max(min, 2 * Math.max(Math.abs(p.x - cx), Math.abs(p.y - cy)));
    s = S.snap ? Math.max(min, Math.round(s / S.grid) * S.grid) : r1(s); b = { x: r1(cx - s / 2), y: r1(cy - s / 2), w: s, h: s };
  } else {
    if (h.indexOf('w') >= 0) { var rr = ob.x + ob.w; b.x = Math.min(x, rr - min); b.w = rr - b.x; }
    if (h.indexOf('e') >= 0) b.w = Math.max(min, x - ob.x);
    if (h.indexOf('n') >= 0) { var bt = ob.y + ob.h; b.y = Math.min(y, bt - min); b.h = bt - b.y; }
    if (h.indexOf('s') >= 0) b.h = Math.max(min, y - ob.y);
    if (e.shiftKey && h.length === 2) { var ratio = ob.w / ob.h; if (b.w / b.h > ratio) b.w = b.h * ratio; else b.h = b.w / ratio; if (h.indexOf('w') >= 0) b.x = ob.x + ob.w - b.w; if (h.indexOf('n') >= 0) b.y = ob.y + ob.h - b.h; }
  }
  ['x', 'y', 'w', 'h'].forEach(function (k) { b[k] = r1(b[k]); }); clampBox(it, b); M.setBox(it, b);
}
function onUp() {
  var d = S.drag; S.drag = null; if (viewEl) viewEl.classList.remove('grabbing');
  if (!d) return;
  if (d.t === 'move' && d.moved) commit();
  else if (d.t === 'resize' || d.t === 'bw' || d.t === 'img') commit();
  else if (d.t === 'marq') {
    var a = d.p0, c = d.p1, r = { x: Math.min(a.x, c.x), y: Math.min(a.y, c.y), w: Math.abs(c.x - a.x), h: Math.abs(c.y - a.y) };
    if (r.w > 2 / S.view.k || r.h > 2 / S.view.k) {
      var ids = S.doc.items.filter(function (it) { var b = M.boxOf(it); return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y; }).map(function (i) { return i.id; });
      setSel(d.base.concat(ids.filter(function (i) { return d.base.indexOf(i) < 0; })));
    }
  }
  S.guides = []; requestDraw();
}
var CURS = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
function hoverCursor(p) {
  var c = '';
  if (S.space || S.tool === 'pan') c = 'grab'; else if (S.tool === 'image' && S.doc.bg.src) c = 'move';
  else { var hh = hitHandle(p); if (hh) c = CURS[hh.h]; else if (hitBW(p)) c = 'ew-resize'; else { var it = hitItem(p); if (it) c = it.locked ? 'not-allowed' : 'move'; } }
  viewEl.style.cursor = c;
}
function onWheel(e) {
  e.preventDefault();
  if (S.mode !== 'edit') return;
  if (e.shiftKey && !e.ctrlKey) { S.view.cx += (e.deltaY || e.deltaX) / S.view.k; applyView(); requestDraw(); return; }
  zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016)));
}

/* ---------- context menu ---------- */
var ctxEl = null;
function hideCtx() { if (ctxEl) { ctxEl.remove(); ctxEl = null; } }
function onCtx(e) {
  e.preventDefault(); if (S.mode !== 'edit') return;
  var it = hitItem(toBoard(e)); if (it && S.sel.indexOf(it.id) < 0) setSel([it.id]); if (!it) setSel([]);
  var has = S.sel.length > 0, rows = [];
  if (has) {
    rows.push(['dup', L('تکثیر', 'Duplicate'), 'Ctrl+D'], ['copy', L('کپی', 'Copy'), 'Ctrl+C'], ['rot', L('چرخش ۹۰°', 'Rotate 90°'), 'R'], ['lock', selItems().every(function (i) { return i.locked; }) ? L('باز کردن قفل', 'Unlock') : L('قفل کردن', 'Lock'), 'L'], ['del', L('حذف', 'Delete'), 'Del']);
  } else rows.push(['paste', L('چسباندن', 'Paste'), 'Ctrl+V'], ['all', L('انتخاب همه', 'Select all'), 'Ctrl+A'], ['fit', L('جا دادن در نما', 'Fit view'), '0']);
  ctxEl = document.createElement('div'); ctxEl.className = 'ed-ctx'; ctxEl.setAttribute('role', 'menu');
  ctxEl.innerHTML = rows.map(function (r) { return '<button type="button" role="menuitem" data-a="' + r[0] + '"><span>' + r[1] + '</span><kbd>' + r[2] + '</kbd></button>'; }).join('');
  document.body.appendChild(ctxEl);
  var w = ctxEl.offsetWidth, h = ctxEl.offsetHeight; ctxEl.style.left = Math.min(e.clientX, innerWidth - w - 6) + 'px'; ctxEl.style.top = Math.min(e.clientY, innerHeight - h - 6) + 'px';
  ctxEl.onclick = function (ev) {
    var b = ev.target.closest('[data-a]'); if (!b) return; var a = b.getAttribute('data-a'); hideCtx();
    ({ dup: duplicate, copy: copy, rot: rotate, lock: toggleLock, del: function () { removeItems(S.sel.slice()); }, paste: paste, all: selectAll, fit: fitView })[a]();
  };
  ctxEl.querySelector('button').focus();
}
function selectAll() { setSel(S.doc.items.map(function (i) { return i.id; })); }

/* ---------- keyboard ---------- */
function typing(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
function onKey(e) {
  if (!S || A.state.page !== 'editor' || document.querySelector('.modal')) return;
  var k = e.key, ctrl = e.ctrlKey || e.metaKey, t = e.target;
  if (k === 'Escape') { if (ctxEl) { hideCtx(); return; } if (typing(t)) { t.blur(); return; } if (S.drag) { S.drag = null; } else if (S.sel.length) setSel([]); else if (S.tool !== 'select') setTool('select'); return; }
  if (ctrl && !typing(t)) {
    var l = k.toLowerCase();
    if (l === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (l === 'y') { e.preventDefault(); redo(); return; }
    if (l === 'd') { e.preventDefault(); duplicate(); return; }
    if (l === 'c') { copy(); return; }
    if (l === 'x') { copy(); removeItems(S.sel.slice()); return; }
    if (l === 'v') { paste(); return; }
    if (l === 'a') { e.preventDefault(); selectAll(); return; }
    if (l === 's') { e.preventDefault(); save().then(function () { ui.toast(S && S.saved ? L('ذخیره شد.', 'Saved.') : L('ذخیره نشد!', 'Could not save!'), S && S.saved ? '' : 'bad'); }); return; }
    if (k === '0') { e.preventDefault(); fitView(); return; }
    if (k === '=' || k === '+') { e.preventDefault(); zoomCenter(1.25); return; }
    if (k === '-') { e.preventDefault(); zoomCenter(0.8); return; }
    return;
  }
  if (typing(t)) return;
  if (k === ' ') { e.preventDefault(); if (!S.space) { S.space = true; viewEl.classList.add('spacing'); } return; }
  if (k === 'Delete' || k === 'Backspace') { if (S.sel.length) { e.preventDefault(); removeItems(S.sel.slice()); } return; }
  if (k.indexOf('Arrow') === 0 && S.sel.length && S.mode === 'edit') {
    e.preventDefault(); var st = (S.snap ? S.grid : 1) * (e.shiftKey ? 5 : 1);
    nudge(k === 'ArrowLeft' ? -st : k === 'ArrowRight' ? st : 0, k === 'ArrowUp' ? -st : k === 'ArrowDown' ? st : 0); return;
  }
  var lk = k.toLowerCase();
  if (lk === 'v') setTool('select'); else if (lk === 'h') setTool('pan'); else if (lk === 'i' && S.doc.bg.src) setTool('image');
  else if (lk === 'g') { S.showGrid = !S.showGrid; updateTop(); requestDraw(); } else if (lk === 's') { S.snap = !S.snap; updateTop(); drawStatus(); }
  else if (lk === 'f' || k === '0') fitView(); else if (k === '1') { S.view.k = 1; applyView(); requestDraw(); drawStatus(); }
  else if (lk === 'r') rotate(); else if (lk === 'l') toggleLock(); else if (k === '?' || k === 'F1') showHelp();
  else if (k === '+' || k === '=') zoomCenter(1.25); else if (k === '-') zoomCenter(0.8);
}
function onKeyUp(e) { if (e.key === ' ' && S) { S.space = false; if (viewEl) viewEl.classList.remove('spacing'); } }
function setTool(t) { S.tool = t; if (t !== 'select') hideCtx(); $$('[data-tool]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-tool') === t ? 'true' : 'false'); }); if (viewEl) { viewEl.style.cursor = t === 'pan' ? 'grab' : ''; } requestDraw(); }

/* ---------- reference photo ---------- */
function loadPhoto(file) {
  if (!file || !/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) { ui.toast(L('این فایل عکس نیست (PNG یا JPG بده).', 'That is not an image (use PNG or JPG).'), 'bad'); return; }
  var fr = new FileReader();
  fr.onload = function () {
    var img = new Image();
    img.onload = function () {
      var sc = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * sc)); c.height = Math.max(1, Math.round(img.naturalHeight * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var src = c.toDataURL('image/jpeg', 0.86);
      S.doc.bg = { src: src, w: c.width, h: c.height, x: 0, y: 0, s: BH / c.height, op: 0.5, show: true, lock: false };
      S.tab = 'photo'; setTool('image'); commit({ pane: true }); ui.toast(L('عکس اضافه شد. جابه‌جایش کن و با اسلایدر اندازه‌اش را با برد جور کن.', 'Photo added. Move it and match its size to the board with the sliders.'));
    };
    img.onerror = function () { ui.toast(L('عکس خوانده نشد.', 'Could not read the image.'), 'bad'); };
    img.src = fr.result;
  };
  fr.readAsDataURL(file);
}
function fitPhoto(mode) {
  var bg = S.doc.bg; if (!bg.src) return;
  var s = mode === 'w' ? S.doc.board.w / bg.w : BH / bg.h; bg.s = s;
  bg.x = r1((S.doc.board.w - bg.w * s) / 2); bg.y = r1((BH - bg.h * s) / 2); commit({ pane: true });
}

/* ---------- panels: top bar, status ---------- */
function topHtml() {
  var b = function (id, ic, tip, extra) { return '<button type="button" class="ed-ic" data-do="' + id + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '"' + (extra || '') + '>' + ico(ic) + '</button>'; };
  return '<button type="button" class="ed-ic ed-back" data-do="close" title="' + esc(L('بستن ادیتور و رفتن به کتابخانه', 'Close the editor and go to the library')) + '" aria-label="' + esc(L('بازگشت', 'Back')) + '">' + ico('back', 'ed-flip') + '</button>' +
    '<input class="ed-title" id="edTitle" data-k="m.name" maxlength="80" placeholder="' + esc(L('نام کارت…', 'Card name…')) + '" aria-label="' + esc(L('نام کارت', 'Card name')) + '" value="' + esc(S.doc.meta.name) + '">' +
    '<span class="ed-save" id="edSave" role="status"></span><span class="ed-sep"></span>' +
    b('undo', 'undo', L('واگرد (Ctrl+Z)', 'Undo (Ctrl+Z)')) + b('redo', 'redo', L('ازنو (Ctrl+Y)', 'Redo (Ctrl+Y)')) + '<span class="ed-sep"></span>' +
    '<div class="ed-seg" role="group" aria-label="' + esc(L('حالت', 'Mode')) + '"><button type="button" data-mode="edit">' + L('طراحی', 'Design') + '</button><button type="button" data-mode="bp">' + L('نقشه', 'Blueprint') + '</button><button type="button" data-mode="exp">' + L('انفجاری', 'Exploded') + '</button></div><span class="ed-sep"></span>' +
    '<div class="ed-zoom" id="edZoomBox">' + b('zoomout', 'minus', L('کوچک‌نمایی (-)', 'Zoom out (-)')) + '<button type="button" class="ed-zv" data-do="zoom100" id="edZoom" title="' + esc(L('۱۰۰٪ (کلید 1)', '100% (key 1)')) + '">100%</button>' + b('zoomin', 'plus', L('بزرگ‌نمایی (+)', 'Zoom in (+)')) + b('fit', 'fit', L('جا دادن کل برد (F)', 'Fit the board (F)')) + '</div>' +
    '<span class="ed-sep"></span><div class="ed-tg" id="edToggles">' + b('snap', 'snap', L('چسبیدن به شبکه و قطعات (S)', 'Snap to grid and parts (S)'), ' data-tg="snap"') + b('grid', 'grid', L('نمایش شبکه (G)', 'Show grid (G)'), ' data-tg="grid"') + b('flows', 'flow', L('نمایش مسیر برق و داده', 'Show power and data paths'), ' data-tg="flows"') +
    '<select id="edGrid" title="' + esc(L('اندازه‌ی شبکه', 'Grid size')) + '" aria-label="' + esc(L('اندازه‌ی شبکه', 'Grid size')) + '">' + GRIDS.map(function (g) { return '<option value="' + g + '">' + g + '</option>'; }).join('') + '</select></div>' +
    '<span class="ed-grow"></span>' + b('lpan', 'lpan', L('نمایش/پنهان‌کردن ابزارها', 'Toggle tools panel'), ' data-tg="left"') + b('rpan', 'rpan', L('نمایش/پنهان‌کردن پنل ویژگی‌ها', 'Toggle inspector'), ' data-tg="right"') + b('help', 'help', L('راهنما و میانبرها (?)', 'Help and shortcuts (?)')) + b('export', 'exp', L('خروجی فایل کارت (برای اشتراک‌گذاری)', 'Export a card file (to share)')) +
    '<button type="button" class="btn pri ed-open" data-do="atlas">' + ico('open') + '<span>' + L('نمایش در اطلس', 'View in atlas') + '</span></button>';
}
function updateTop() {
  if (!S || !viewEl) return;
  var u = $('[data-do="undo"]'), r = $('[data-do="redo"]'); if (u) u.disabled = S.hp <= 0; if (r) r.disabled = S.hp >= S.hist.length - 1;
  $$('[data-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === S.mode ? 'true' : 'false'); });
  var m = { snap: S.snap, grid: S.showGrid, flows: S.showFlows, left: S.left, right: S.right };
  $$('[data-tg]').forEach(function (b) { b.setAttribute('aria-pressed', m[b.getAttribute('data-tg')] ? 'true' : 'false'); });
  var g = $('#edGrid'); if (g) g.value = String(S.grid);
  var ed = S.mode === 'edit'; $('#edZoomBox').classList.toggle('off', !ed); $('#edToggles').classList.toggle('off', !ed);
  var ex = $('.ed'); if (ex) { ex.classList.toggle('no-left', !S.left); ex.classList.toggle('no-right', !S.right); }
  var z = $('#edZoom'); if (z && S.view) z.textContent = Math.round(S.view.k * 100) + '%';
}
function drawSaveState() {
  var el = $('#edSave'); if (!el) return;
  el.className = 'ed-save' + (S.saveFail ? ' bad' : S.saved ? ' ok' : '');
  el.textContent = S.saveFail ? L('ذخیره نشد', 'Not saved') : S.saved ? L('ذخیره شد ✓', 'Saved ✓') : L('در حال ذخیره…', 'Saving…');
}
function drawCursor() { var el = $('#edCur'); if (el && S.cursor) el.textContent = 'x ' + fmt(S.cursor.x) + '   y ' + fmt(S.cursor.y); }
function drawStatus() {
  var el = $('#edStatus'); if (!el || !S) return;
  var n = S.sel.length, its = selItems(), sel = n === 0 ? L('چیزی انتخاب نشده', 'Nothing selected') : n === 1 ? itemName(its[0]) : n + L(' مورد انتخاب شد', ' items selected');
  var iss = S.issues || [], bad = iss.filter(function (i) { return i.level === 'error' || i.level === 'warn'; }).length;
  el.innerHTML = '<span class="ed-cur" id="edCur" dir="ltr">' + (S.cursor ? 'x ' + fmt(S.cursor.x) + '   y ' + fmt(S.cursor.y) : '') + '</span><span class="ed-selt">' + esc(sel) + '</span><span class="ed-grow"></span>' +
    '<span class="ed-hint">' + esc(S.snap ? L('چسبیدن روشن (Alt = موقتاً خاموش)', 'Snap on (hold Alt to bypass)') : L('چسبیدن خاموش', 'Snap off')) + '</span>' +
    '<button type="button" class="ed-chk' + (bad ? ' bad' : '') + '" data-do="check" title="' + esc(L('بررسی کارت', 'Card check')) + '">' + ico(bad ? 'warn' : 'ok') + (bad ? bad + ' ' + L('هشدار', 'issues') : L('بدون هشدار', 'No issues')) + '</button>';
  var z = $('#edZoom'); if (z && S.view) z.textContent = Math.round(S.view.k * 100) + '%';
}
function revalidate() { if (!S) return; S.issues = M.validate(S.doc, S.card || M.compile(S.doc)); drawStatus(); var tb = $('[data-tab="check"]'); if (tb) tb.innerHTML = tabLabel('check'); if (S.tab === 'check') drawRight(); }

/* ---------- panels: left (palette + outline) ---------- */
var PAL = [
  ['chip', 'چیپ حافظه', 'Memory chip'], ['ghost', 'جای خالی حافظه', 'Empty footprint'], ['vrm', 'فاز VRM', 'VRM phase'], ['pwm', 'کنترلر PWM', 'PWM controller'],
  ['aux', 'کانکتور برق', 'Power connector'], ['bios', 'فلش BIOS', 'BIOS flash'], ['fan', 'هدر فن', 'Fan header'], ['mount', 'سوراخ نصب کولر', 'Cooler mount hole']
];
function count(id) {
  var it = S.doc.items;
  if (id === 'chip' || id === 'ghost') return it.filter(function (i) { return i.g === 'mem' && i.k === id; }).length;
  if (id.indexOf('port:') === 0) return it.filter(function (i) { return i.g === 'io' && i.type === id.slice(5); }).length;
  return it.filter(function (i) { return i.g === id; }).length;
}
function drawLeft() {
  var el = $('#edLeft'); if (!el || !S) return;
  var h = '<div class="ed-ph">' + L('افزودن قطعه', 'Add parts') + '</div><div class="ed-pal">';
  PAL.forEach(function (p) {
    var c = count(p[0]), single = M.SINGLE[p[0]] && c > 0;
    h += '<button type="button" class="ed-pbtn' + (single ? ' have' : '') + '" draggable="true" data-add="' + p[0] + '" title="' + esc(L('کلیک: افزودن · کشیدن روی برد: گذاشتن در همان نقطه', 'Click to add · drag onto the board to place')) + '">' + palIcon(p[0]) + '<span>' + L(p[1], p[2]) + '</span><b>' + (c || '') + '</b></button>';
  });
  h += '</div><div class="ed-ph sm">' + L('خروجی‌های تصویر', 'Video outputs') + '</div><div class="ed-ports">';
  M.PORT_TYPES.forEach(function (t) { var c = count('port:' + t); h += '<button type="button" class="ed-port" draggable="true" data-add="port:' + t + '">' + t + (c ? '<b>' + c + '</b>' : '') + '</button>'; });
  h += '</div><div class="ed-ph">' + L('فهرست قطعات', 'Outline') + '</div><div class="ed-out" role="listbox" aria-multiselectable="true">';
  ordered().slice().reverse().forEach(function (it) {
    var on = S.sel.indexOf(it.id) >= 0;
    h += '<div class="ed-orow' + (on ? ' on' : '') + '" role="option" aria-selected="' + on + '" data-sel="' + it.id + '"><span class="ed-oname">' + esc(itemName(it)) + '</span><button type="button" class="ed-olk' + (it.locked ? ' on' : '') + '" data-lock="' + it.id + '" aria-label="' + esc(L('قفل', 'Lock')) + '" title="' + esc(L('قفل', 'Lock')) + '">' + ico('lock') + '</button></div>';
  });
  el.innerHTML = h + '</div>';
}

/* ---------- panels: right (inspector) ---------- */
var TABS = [['props', 'ویژگی‌ها', 'Properties'], ['card', 'کارت', 'Card'], ['specs', 'مشخصات', 'Specs'], ['cool', 'خنک‌کننده', 'Cooler'], ['photo', 'عکس مرجع', 'Photo'], ['check', 'بررسی', 'Check']];
function tabLabel(id) {
  var t = TABS.filter(function (x) { return x[0] === id; })[0], n = 0;
  if (id === 'check' && S.issues) n = S.issues.filter(function (i) { return i.level === 'error' || i.level === 'warn'; }).length;
  return L(t[1], t[2]) + (n ? ' <b class="ed-badge">' + n + '</b>' : '');
}
function drawRight() {
  var el = $('#edRight'); if (!el || !S) return;
  var h = '<div class="ed-tabs" role="tablist">' + TABS.map(function (t) { return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (S.tab === t[0]) + '">' + tabLabel(t[0]) + '</button>'; }).join('') + '</div><div class="ed-pane" id="edPane" role="tabpanel">';
  var f = { props: paneProps, card: paneCard, specs: paneSpecs, cool: paneCool, photo: panePhoto, check: paneCheck }[S.tab];
  el.innerHTML = h + f() + '</div>';
  syncFields();
}
function row(label, inner, cls) { return '<label class="ed-f ' + (cls || '') + '"><span>' + label + '</span>' + inner + '</label>'; }
function nf(label, k, v, o) { o = o || {}; return row(label, '<input type="number" dir="ltr" data-k="' + k + '" value="' + esc(v) + '"' + (o.min != null ? ' min="' + o.min + '"' : '') + (o.max != null ? ' max="' + o.max + '"' : '') + ' step="' + (o.step || 'any') + '">', o.cls); }
function tf(label, k, v, o) { o = o || {}; return row(label, '<input type="text" data-k="' + k + '" value="' + esc(v) + '" maxlength="' + (o.max || 80) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.ltr ? ' dir="ltr"' : ' dir="auto"') + '>', o.cls); }
function sf(label, k, v, opts, o) { return row(label, '<select data-k="' + k + '">' + opts.map(function (x) { var val = Array.isArray(x) ? x[0] : x, tx = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(val) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(tx) + '</option>'; }).join('') + '</select>', (o && o.cls) || ''); }
function cf(label, k, v) { return '<label class="ed-ck"><input type="checkbox" data-k="' + k + '"' + (v ? ' checked' : '') + '><span>' + label + '</span></label>'; }
function sec(title, body, cls) { return '<section class="ed-sec ' + (cls || '') + '"><h4>' + title + '</h4>' + body + '</section>'; }
function ab(act, ic, label, tip) { return '<button type="button" class="ed-ab" data-act="' + act + '" title="' + esc(tip || label) + '" aria-label="' + esc(tip || label) + '">' + (ic ? ico(ic) : '') + (label ? '<span>' + label + '</span>' : '') + '</button>'; }

function paneProps() {
  var its = selItems(), d = S.doc, h = '';
  if (!its.length) {
    h += '<div class="ed-empty"><b>' + L('چیزی انتخاب نشده', 'Nothing selected') + '</b><p>' + L('روی یک قطعه‌ی برد کلیک کن تا ویژگی‌هایش اینجا بیاید، یا از ستون سمت راست قطعه‌ی تازه اضافه کن.', 'Click a part on the board to edit it here, or add a new part from the tool column.') + '</p></div>';
    h += sec(L('برد', 'Board'), nf(L('طول برد', 'Board length'), 'b.w', d.board.w, { min: M.W_MIN, max: M.W_MAX, step: 10 }) + '<p class="ed-note">' + L('ارتفاع برد ثابت است. لبه‌ی راست برد را هم می‌شود روی بوم کشید.', 'Board height is fixed. You can also drag the right edge of the board on the canvas.') + '</p>');
    h += sec(L('چیدمان کلی', 'Whole layout'), '<div class="ed-btns">' + ab('selall', '', L('انتخاب همه', 'Select all')) + ab('fit', 'fit', L('جا دادن در نما', 'Fit view')) + '</div>');
    h += sec(L('شروع سریع', 'Quick start'), '<ol class="ed-steps"><li>' + L('در تب «کارت» نام و مشخصات را بنویس.', 'Fill the name and specs in the Card tab.') + '</li><li>' + L('قطعه‌ها را روی برد بکش و اندازه‌شان را تنظیم کن (یا عکس برد را در تب «عکس مرجع» زیرش بگذار).', 'Drag parts into place and size them (or put a photo of the board underneath in the Photo tab).') + '</li><li>' + L('در تب «بررسی» هشدارها را ببین و با «نقشه» و «انفجاری» نتیجه را ببین.', 'Check the Check tab, then look at the result in Blueprint and Exploded.') + '</li></ol>');
    return h;
  }
  if (its.length > 1) {
    h += '<div class="ed-sel"><b>' + its.length + ' ' + L('مورد انتخاب شده', 'items selected') + '</b></div>';
    h += sec(L('تراز کردن', 'Align'), '<div class="ed-btns tight">' + ab('al-l', 'al', '', L('تراز چپ', 'Align left')) + ab('al-cx', 'ac', '', L('وسط افقی', 'Center horizontally')) + ab('al-r', 'ar', '', L('تراز راست', 'Align right')) + ab('al-t', 'at', '', L('تراز بالا', 'Align top')) + ab('al-cy', 'am', '', L('وسط عمودی', 'Center vertically')) + ab('al-b', 'ab', '', L('تراز پایین', 'Align bottom')) + ab('dist-x', 'dh', '', L('توزیع افقی', 'Distribute horizontally')) + ab('dist-y', 'dv', '', L('توزیع عمودی', 'Distribute vertically')) + '</div>');
    h += sec(L('عملیات', 'Actions'), '<div class="ed-btns">' + ab('dup', 'dup', L('تکثیر', 'Duplicate')) + ab('lock', 'lock', L('قفل/باز', 'Lock/unlock')) + ab('del', 'trash', L('حذف', 'Delete'), L('حذف (Del)', 'Delete (Del)')) + '</div>');
    return h + arraySec(its);
  }
  var it = its[0], g = it.g, b = M.boxOf(it), conf = d.conf[g] === 'est' ? 'est' : 'photo';
  h += '<div class="ed-sel"><span class="ed-num">' + (A.ORDER.indexOf(g) + 1) + '</span><div><b>' + esc(itemName(it)) + '</b><small>' + esc(A.GROUPS[g].en) + (it.locked ? ' · ' + L('قفل', 'locked') : '') + '</small></div></div>';
  var geo = '';
  if (g === 'mount') geo = nf('X', 'it.x', it.x, { step: 1 }) + nf('Y', 'it.y', it.y, { step: 1 });
  else if (g === 'io') geo = nf('Y', 'it.y', it.y, { step: 1 }) + nf(L('ارتفاع', 'Height'), 'it.h', it.h, { min: 10, max: 120, step: 1 });
  else if (g === 'pcie') geo = nf('X', 'it.x', it.x, { step: 1 }) + nf(L('عرض', 'Width'), 'it.w', it.w, { min: 130, max: 800, step: 1 });
  else if (g === 'gpu') geo = nf('X', 'it.x', it.x, { step: 1 }) + nf('Y', 'it.y', it.y, { step: 1 }) + nf(L('اندازه‌ی پکیج', 'Package size'), 'it.w', it.w, { min: 40, max: 400, step: 1, cls: 'wide' });
  else geo = nf('X', 'it.x', it.x, { step: 1 }) + nf('Y', 'it.y', it.y, { step: 1 }) + nf(L('عرض', 'Width'), 'it.w', it.w, { min: minSize(it), max: 400, step: 1 }) + nf(L('ارتفاع', 'Height'), 'it.h', it.h, { min: minSize(it), max: 400, step: 1 });
  h += sec(L('جایگاه و اندازه', 'Position and size'), '<div class="ed-grid2">' + geo + '</div>');
  var sp = '';
  if (g === 'gpu') sp = '<div class="ed-grid2">' + nf(L('عرض دای', 'Die width'), 'it.dw', it.dw, { min: 4, max: 300, step: 1 }) + nf(L('ارتفاع دای', 'Die height'), 'it.dh', it.dh, { min: 4, max: 300, step: 1 }) + '</div>' + tf(L('نوشته‌ی روی پکیج', 'Package label'), 'it.label', it.label || '', { max: 24, ltr: 1, ph: S.doc.meta.chip || 'GPU' }) + tf(L('مساحت دای (نوشته)', 'Die area text'), 'it.area', it.area || '', { max: 24, ltr: 1, ph: S.doc.meta.die || '≈200 mm²' });
  else if (g === 'mem') sp = sf(L('نوع', 'Type'), 'it.k', it.k, [['chip', L('چیپ حافظه', 'Memory chip')], ['ghost', L('جای خالی', 'Empty footprint')]]);
  else if (g === 'aux') sp = sf(L('نوع کانکتور', 'Connector'), 'it.preset', it.pins + ':' + it.watts, auxPresets(it)) + '<div class="ed-grid2">' + nf(L('تعداد پین', 'Pins'), 'it.pins', it.pins, { min: 2, max: 16, step: 2 }) + nf(L('توان (وات)', 'Power (W)'), 'it.watts', it.watts, { min: 0, max: 1500, step: 5 }) + '</div>';
  else if (g === 'pwm' || g === 'bios' || g === 'fan') sp = tf(L('برچسب روی برد', 'Label on the board'), 'it.label', it.label || '', { max: 12, ltr: 1 });
  else if (g === 'io') sp = sf(L('نوع پورت', 'Port type'), 'it.type', it.type, M.PORT_TYPES);
  else if (g === 'vrm') sp = cf(L('نمایش پاور استیج کنار هر فاز', 'Show a power stage beside each phase'), 'o.vrmStage', d.opt.vrmStage) + cf(L('نمایش خازن کنار هر فاز', 'Show a capacitor beside each phase'), 'o.vrmCap', d.opt.vrmCap) + '<p class="ed-note">' + L('هر فاز یک مستطیل جداست؛ برای ساخت سریع ردیف فاز از بخش «ردیف‌سازی» پایین استفاده کن.', 'Each phase is its own rectangle; use “Array” below to build a column of phases quickly.') + '</p>';
  if (sp) h += sec(L('تنظیمات قطعه', 'Part settings'), sp);
  if (g !== 'io') h += sec(L('دقت جایگاه', 'Position accuracy'), sf(L('وضعیت (برای همه‌ی ' + A.gName(g) + ')', 'Status (for all ' + A.gName(g) + ')'), 'conf', conf, [['photo', L('دقیق (خط پر)', 'Confirmed (solid)')], ['est', L('تخمینی (خط‌چین)', 'Estimated (dashed)')]]));
  h += sec(L('عملیات', 'Actions'), '<div class="ed-btns">' + ab('dup', 'dup', L('تکثیر', 'Duplicate')) + ab('rot', 'rot', L('چرخش', 'Rotate'), L('چرخش ۹۰° (R)', 'Rotate 90° (R)')) + ab('lock', 'lock', it.locked ? L('باز کردن قفل', 'Unlock') : L('قفل', 'Lock')) + (g === 'gpu' || g === 'pcie' ? '' : ab('del', 'trash', L('حذف', 'Delete'), L('حذف (Del)', 'Delete (Del)'))) + '</div>');
  return h + arraySec(its);
}
function auxPresets(it) {
  var list = [['6:75', '6-pin · 75 W'], ['8:150', '8-pin · 150 W'], ['16:600', '12VHPWR (16-pin) · 600 W']], key = it.pins + ':' + it.watts;
  if (!list.some(function (x) { return x[0] === key; })) list.push([key, L('سفارشی: ', 'Custom: ') + it.pins + '-pin · ' + it.watts + ' W']);
  return list;
}
function arraySec(its) {
  var u = M.union(its.map(M.boxOf)), v = its[0].g === 'vrm' || (u.h > u.w && its[0].g !== 'io') || its[0].g === 'io';
  var dx = v ? 0 : r1(u.w + 8), dy = v ? r1(u.h + 8) : 0;
  return sec(L('ردیف‌سازی', 'Array'), '<p class="ed-note">' + L('از انتخاب فعلی چند کپی با فاصله‌ی ثابت می‌سازد (مثلاً ردیف فازهای VRM یا چیپ‌های حافظه).', 'Makes several copies of the selection at a fixed spacing (e.g. a column of VRM phases or memory chips).') + '</p><div class="ed-grid3"><label class="ed-f"><span>' + L('تعداد', 'Count') + '</span><input type="number" id="arN" value="3" min="1" max="30" dir="ltr"></label><label class="ed-f"><span>ΔX</span><input type="number" id="arX" value="' + dx + '" dir="ltr"></label><label class="ed-f"><span>ΔY</span><input type="number" id="arY" value="' + dy + '" dir="ltr"></label></div><div class="ed-btns">' + ab('array', 'dup', L('ساخت کپی‌ها', 'Create copies')) + '</div>', 'ed-arr');
}
function paneCard() {
  var m = S.doc.meta, c = S.card || M.compile(S.doc), h = '';
  h += sec(L('معرفی', 'Identity'), sf(L('سازنده', 'Vendor'), 'm.vendor', m.vendor, M.VENDORS) + tf(L('نام کامل کارت', 'Full card name'), 'm.name', m.name, { ph: 'GeForce RTX 3060 12GB' }) + tf(L('نام کوتاه (روی دکمه‌ها)', 'Short name (on buttons)'), 'm.short', m.short, { max: 24, ph: 'RTX 3060' }) + tf(L('مدل برد (اختیاری)', 'Board model (optional)'), 'm.boardModel', m.boardModel, { ph: 'EVGA XC' }));
  h += sec(L('چیپ گرافیکی', 'GPU chip'), '<div class="ed-grid2">' + tf(L('نام چیپ', 'Chip'), 'm.chip', m.chip, { ltr: 1, ph: 'GA106-300' }) + tf(L('معماری', 'Architecture'), 'm.arch', m.arch, { ltr: 1, ph: 'Ampere' }) + tf(L('فرایند ساخت', 'Process'), 'm.node', m.node, { ltr: 1, ph: '8 nm Samsung' }) + tf(L('مساحت دای', 'Die'), 'm.die', m.die, { ltr: 1, ph: '≈276 mm² · 12 B' }) + tf(L('هسته‌ها (' + M.shaderLabel(m.vendor) + ')', 'Cores (' + M.shaderLabel(m.vendor) + ')'), 'm.shaders', m.shaders, { ltr: 1, ph: '3584' }) + tf('TMU / ROP', 'm.tmu', m.tmu, { ltr: 1, ph: '112 / 48' }) + '</div>' + tf(L('کلاک پایه / بوست', 'Base / boost clock'), 'm.clock', m.clock, { ltr: 1, ph: '1320 / 1777 MHz' }));
  h += sec(L('حافظه', 'Memory'), '<div class="ed-grid2">' + sf(L('نوع', 'Type'), 'm.memType', m.memType, M.MEM_TYPES) + nf(L('حجم هر چیپ (GB)', 'GB per chip'), 'm.memChipGB', m.memChipGB, { min: 0, max: 64, step: 0.5 }) + nf(L('سرعت (Gbps)', 'Speed (Gbps)'), 'm.memGbps', m.memGbps, { min: 0, max: 100, step: 0.5 }) + nf(L('باس (بیت) — خودکار=۰', 'Bus (bit) — auto = 0'), 'm.memBus', m.memBus, { min: 0, max: 8192, step: 32 }) + '</div>' + '<div class="ed-ro" id="roMem"></div>');
  h += sec(L('توان و اتصال', 'Power and link'), nf('TDP (W)', 'm.tdp', m.tdp, { min: 0, max: 1500, step: 5 }) + '<div class="ed-grid2">' + sf('PCIe', 'm.pcieGen', m.pcieGen, Object.keys(M.PCIE_GT)) + sf(L('تعداد لاین', 'Lanes'), 'm.pcieLanes', m.pcieLanes, [1, 4, 8, 16]) + '</div><div class="ed-ro" id="roPwr"></div>');
  h += sec(L('سایر', 'Other'), tf(L('طول کارت', 'Card length'), 'm.len', m.len, { ltr: 1, ph: '≈ 242 mm' }) + tf(L('توضیح خنک‌کننده', 'Cooler description'), 'm.coolerText', m.coolerText, { ltr: 1, ph: 'Dual axial' }));
  return h;
}
function paneSpecs() {
  var d = S.doc, auto = M.compile(Object.assign({}, d, { specs: {} })), h = '<p class="ed-note">' + L('متن هر قطعه که روی کارت اطلاعات نمایش داده می‌شود. هر خط یک مورد. خالی بگذار تا خودکار از مشخصات و چیدمان ساخته شود.', 'The text shown in the info panel for each part. One item per line. Leave empty to generate it automatically from the specs and layout.') + '</p>';
  A.ORDER.forEach(function (g) {
    var cur = d.specs[g] || '', a = auto.parts[g].specs.join('\n');
    h += '<details class="ed-sp"' + (S.specOpen === g ? ' open' : '') + ' data-g="' + g + '"><summary><span class="ed-num s">' + (A.ORDER.indexOf(g) + 1) + '</span>' + esc(A.gName(g)) + '<em>' + (cur.trim() ? L('دستی', 'custom') : L('خودکار', 'auto')) + '</em></summary><textarea rows="4" data-k="sp.' + g + '" dir="ltr" spellcheck="false" placeholder="' + esc(a) + '">' + esc(cur) + '</textarea>' + (cur.trim() ? '<button type="button" class="ed-link" data-act="specreset" data-g="' + g + '">' + L('بازگشت به خودکار', 'Reset to automatic') + '</button>' : '') + '</details>';
  });
  return h;
}
function paneCool() {
  var c = S.doc.cooler, n = S.doc.notes, h = '';
  h += sec(L('نوع خنک‌کننده', 'Cooler type'), '<div class="ed-radio" role="radiogroup">' + [['axial', L('فن محوری', 'Axial fans')], ['blower', L('بلوور', 'Blower')]].map(function (x) { return '<label class="' + (c.type === x[0] ? 'on' : '') + '"><input type="radio" name="ctype" data-k="c.type" value="' + x[0] + '"' + (c.type === x[0] ? ' checked' : '') + '>' + x[1] + '</label>'; }).join('') + '</div>' +
    (c.type === 'axial' ? '<div class="ed-radio" role="radiogroup" aria-label="' + esc(L('تعداد فن', 'Fan count')) + '">' + [1, 2, 3].map(function (x) { return '<label class="' + (c.fans === x ? 'on' : '') + '"><input type="radio" name="cfans" data-k="c.fans" value="' + x + '"' + (c.fans === x ? ' checked' : '') + '>' + x + ' ' + L('فن', 'fan' + (x > 1 ? 's' : '')) + '</label>'; }).join('') + '</div>' : '<p class="ed-note">' + L('بلوور هوا را از براکت بیرون می‌دهد.', 'A blower exhausts the air through the I/O bracket.') + '</p>'));
  h += sec(L('هیت‌سینک', 'Heatsink'), '<div class="ed-radio">' + [['v', L('پره‌ی عمودی', 'Vertical fins')], ['u', L('پره‌ی افقی', 'Horizontal fins')]].map(function (x) { return '<label class="' + (c.fins === x[0] ? 'on' : '') + '"><input type="radio" name="cfins" data-k="c.fins" value="' + x[0] + '"' + (c.fins === x[0] ? ' checked' : '') + '>' + x[1] + '</label>'; }).join('') + '</div>' + cf(L('هیت‌پایپ مسی', 'Copper heatpipes'), 'c.heatpipes', c.heatpipes) + cf(L('بک‌پلیت', 'Backplate'), 'c.backplate', c.backplate));
  h += '<div class="ed-btns pad"><button type="button" class="btn" data-mode="exp">' + L('دیدن در نمای انفجاری', 'See it in the exploded view') + '</button></div>';
  var lay = [['shroud', L('شراود و فن', 'Shroud and fan')], ['heatsink', L('هیت‌سینک', 'Heatsink')], ['base', L('صفحه‌ی تماس و TIM', 'Base plate and TIM')], ['pcb', 'PCB']].concat(c.backplate ? [['backplate', L('بک‌پلیت', 'Backplate')]] : []);
  h += '<details class="ed-sp"><summary>' + L('متن‌های لایه‌ها (اختیاری)', 'Layer texts (optional)') + '</summary>' + lay.map(function (l) { return '<label class="ed-f"><span>' + l[1] + '</span><textarea rows="2" data-k="n.' + l[0] + '" dir="ltr" spellcheck="false">' + esc(n[l[0]] || '') + '</textarea></label>'; }).join('') + '</details>';
  return h;
}
function panePhoto() {
  var bg = S.doc.bg, h = '<p class="ed-note">' + L('عکس بالای یک برد واقعی را زیر طرح بگذار و قطعات را روی آن بکش تا چیدمان دقیق شود. عکس فقط روی همین سیستم ذخیره می‌شود و در فایل خروجی کارت نمی‌آید.', 'Put a top-view photo of a real board under the layout and drag the parts onto it to get an accurate layout. The photo is kept on this computer only and is not included in exported card files.') + '</p>';
  h += '<div class="ed-btns"><label class="btn pri ed-file">' + ico('img') + '<span>' + (bg.src ? L('تعویض عکس…', 'Replace photo…') : L('انتخاب عکس…', 'Choose photo…')) + '</span><input type="file" id="edPhotoFile" accept="image/png,image/jpeg,image/webp" hidden></label></div>';
  if (!bg.src) return h + '<p class="ed-note">' + L('می‌توانی عکس را روی بوم هم رها کنی.', 'You can also drop an image on the canvas.') + '</p>';
  h += '<img class="ed-thumb" alt="" src="' + bg.src + '">';
  var fit = BH / bg.h;
  h += cf(L('نمایش عکس', 'Show photo'), 'bg.show', bg.show) + cf(L('قفل کردن عکس (جلوگیری از جابه‌جایی)', 'Lock the photo (prevent moving it)'), 'bg.lock', bg.lock);
  h += row(L('شفافیت', 'Opacity') + ' <output id="bgOpO">' + Math.round(bg.op * 100) + '%</output>', '<input type="range" min="5" max="100" step="1" value="' + Math.round(bg.op * 100) + '" data-k="bg.op">');
  h += row(L('اندازه', 'Scale') + ' <output id="bgSO">' + Math.round(bg.s / fit * 100) + '%</output>', '<input type="range" min="10" max="300" step="0.5" value="' + (bg.s / fit * 100) + '" data-k="bg.s">');
  h += '<div class="ed-grid2">' + nf('X', 'bg.x', bg.x, { step: 1 }) + nf('Y', 'bg.y', bg.y, { step: 1 }) + '</div>';
  h += '<div class="ed-btns">' + ab('photofit-h', '', L('هم‌قد برد', 'Fit board height')) + ab('photofit-w', '', L('هم‌عرض برد', 'Fit board width')) + ab('phototool', 'hand', S.tool === 'image' ? L('پایان جابه‌جایی', 'Done moving') : L('جابه‌جایی عکس (I)', 'Move photo (I)')) + ab('photodel', 'trash', L('حذف عکس', 'Remove photo')) + '</div>';
  return h + '<p class="ed-note">' + L('وقتی «جابه‌جایی عکس» روشن است، کشیدن روی بوم عکس را حرکت می‌دهد و قطعات انتخاب نمی‌شوند.', 'While “Move photo” is on, dragging on the canvas moves the photo and parts are not selected.') + '</p>';
}
function issueText(i) {
  var a = i.args, g = function (x) { return A.gName(x); };
  var m = {
    noname: [L('نام کارت را وارد کن (تب «کارت»).', 'Give the card a name (Card tab).')],
    nochip: [L('نام چیپ GPU خالی است؛ با پر کردنش مشخصات کامل‌تر می‌شود.', 'The GPU chip name is empty; filling it completes the specs.')],
    notdp: [L('TDP وارد نشده؛ بودجه‌ی توان بی‌معنی می‌شود.', 'TDP is missing, so the power budget is meaningless.')],
    outside: [L('«' + (a.g ? g(a.g) : '') + '» بیرون از برد است.', '“' + (a.g ? g(a.g) : '') + '” is outside the board.')],
    overlap: [L('«' + (a.a ? g(a.a) : '') + '» و «' + (a.b ? g(a.b) : '') + '» روی هم افتاده‌اند.', '“' + (a.a ? g(a.a) : '') + '” and “' + (a.b ? g(a.b) : '') + '” overlap.')],
    nomem: [L('هیچ چیپ حافظه‌ای نگذاشته‌ای.', 'No memory chips placed.')],
    oddbus: [L('باس ' + a.bus + ' بیت معمول نیست؛ تعداد چیپ‌ها را بررسی کن.', 'A ' + a.bus + '-bit bus is unusual; check the chip count.')],
    novrm: [L('VRM نگذاشته‌ای؛ مسیر برق روی نقشه نشان داده نمی‌شود.', 'No VRM placed; the power path will not be shown.')],
    budget: [L('TDP (' + a.tdp + ' وات) از بودجه‌ی توان (' + a.tot + ' وات) بیشتر است؛ کانکتور برق اضافه کن.', 'TDP (' + a.tdp + ' W) is above the power budget (' + a.tot + ' W); add a power connector.')],
    mounts: [L('معمولاً ۴ سوراخ نصب هست (الان ' + a.n + ').', 'Cards usually have 4 mount holes (now ' + a.n + ').')],
    nomounts: [L('سوراخ نصب کولر نگذاشته‌ای.', 'No cooler mount holes placed.')],
    noports: [L('خروجی تصویر نگذاشته‌ای.', 'No video outputs placed.')],
    bigdie: [L('دای از پکیج GPU بزرگ‌تر است.', 'The die is larger than the GPU package.')],
    allgood: [L('همه‌چیز مرتب است. کارت آماده‌ی دیدن در اطلس است.', 'Everything looks good. The card is ready to view in the atlas.')]
  };
  return m[i.code] ? m[i.code][0] : i.code;
}
function paneCheck() {
  var iss = S.issues || M.validate(S.doc, S.card || M.compile(S.doc)), h = '<div class="ed-iss">';
  iss.forEach(function (i, n) { h += '<div class="ed-is ' + i.level + '">' + ico(i.level === 'ok' ? 'ok' : i.level === 'info' ? 'info' : 'warn') + '<span>' + esc(issueText(i)) + '</span>' + (i.ids.length ? '<button type="button" class="ed-link" data-act="showissue" data-n="' + n + '">' + L('نشان بده', 'Show') + '</button>' : '') + '</div>'; });
  return h + '</div><div class="ed-btns pad"><button type="button" class="btn" data-mode="bp">' + L('دیدن نقشه', 'See the blueprint') + '</button></div>';
}

/* keep inspector inputs in sync while dragging on the canvas (never touch the field being typed in) */
function syncFields() {
  var pane = $('#edPane'); if (!pane || !S) return;
  var its = selItems(), it = its.length === 1 ? its[0] : null, foc = document.activeElement;
  $$('[data-k^="it."]', pane).forEach(function (el) { if (el === foc || !it) return; var k = el.getAttribute('data-k').slice(3); if (k === 'preset') el.value = it.pins + ':' + it.watts; else if (it[k] != null) el.value = it[k]; });
  $$('[data-k^="bg."]', pane).forEach(function (el) { if (el === foc) return; var k = el.getAttribute('data-k').slice(3), bg = S.doc.bg; if (k === 'x' || k === 'y') el.value = bg[k]; });
  $$('[data-k="b.w"]', pane).forEach(function (el) { if (el !== foc) el.value = S.doc.board.w; });
  var c = S.card || M.compile(S.doc), p = c.power;
  var a = $('#roMem'); if (a) a.innerHTML = '<span>' + L('چیپ‌ها', 'Chips') + ' <b>' + c.parts.mem.chips.length + '</b></span><span>' + L('باس', 'Bus') + ' <b>' + c.cmp.bus + '</b></span><span>' + L('حجم', 'Size') + ' <b>' + c.stats[3][0] + '</b></span><span>' + L('پهنای باند', 'Bandwidth') + ' <b>' + c.cmp.bw + '</b></span>';
  var b = $('#roPwr'); if (b) b.innerHTML = '<span>' + L('بودجه‌ی توان', 'Power budget') + ' <b>' + (p.slot + p.aux) + ' W</b></span><span>' + L('برق کمکی', 'Aux') + ' <b>' + c.cmp.power + '</b></span>';
}

/* ---------- panels: field editing ---------- */
function onField(e, final) {
  var el = e.target.closest('[data-k]'); if (!el || !S) return;
  var parts = el.getAttribute('data-k').split('.'), sc = parts[0], key = parts.slice(1).join('.');
  var v;
  if (el.type === 'checkbox') v = el.checked;
  else if (el.type === 'number' || el.type === 'range') { v = parseFloat(el.value); if (!isFinite(v)) { if (final) { syncFields(); drawRight(); } return; } if (el.min !== '') v = Math.max(+el.min, v); if (el.max !== '') v = Math.min(+el.max, v); }
  else v = el.value;
  if (el.type === 'radio' && !el.checked) return;
  var d = S.doc, redraw = false;
  switch (sc) {
    case 'm':
      if (['tdp', 'memChipGB', 'memGbps', 'memBus'].indexOf(key) >= 0) d.meta[key] = v; else if (key === 'pcieLanes') d.meta[key] = +v; else d.meta[key] = String(v).replace(/[<>]/g, '');
      if (key === 'name') { var t = $('#edTitle'); if (t && t !== el) t.value = v; } if (key === 'vendor') redraw = true; break;
    case 'b': d.board.w = Math.round(v); break;
    case 'o': d.opt[key] = !!v; break;
    case 'c': if (key === 'fans') d.cooler.fans = +v; else if (key === 'type' || key === 'fins') d.cooler[key] = v; else d.cooler[key] = !!v; redraw = el.type === 'radio' || key === 'backplate'; break;
    case 'sp': if (String(v).trim()) d.specs[key] = v; else delete d.specs[key]; break;
    case 'n': if (String(v).trim()) d.notes[key] = v; else delete d.notes[key]; break;
    case 'bg':
      if (key === 's') d.bg.s = v / 100 * (BH / d.bg.h); else if (key === 'op') d.bg.op = v / 100; else d.bg[key] = el.type === 'checkbox' ? !!v : v;
      var o1 = $('#bgOpO'), o2 = $('#bgSO'); if (o1) o1.textContent = Math.round(d.bg.op * 100) + '%'; if (o2) o2.textContent = Math.round(d.bg.s / (BH / d.bg.h) * 100) + '%'; break;
    case 'conf': selItems().forEach(function (it) { d.conf[it.g] = v === 'est' ? 'est' : 'photo'; }); break;
    case 'it':
      selItems().forEach(function (it) {
        if (key === 'preset') { var q = String(v).split(':'); it.pins = +q[0]; it.watts = +q[1]; redraw = true; return; }
        if (['label', 'area'].indexOf(key) >= 0) { it[key] = String(v).replace(/[<>]/g, '').slice(0, 24); return; }
        if (key === 'type') { it.type = v; it.h = M.PORT_H[v] || it.h; redraw = true; return; }
        if (key === 'k') { it.k = v; redraw = true; return; }
        if (typeof v !== 'number') return;
        it[key] = v; if (it.g === 'gpu' && key === 'w') it.h = v; if (key === 'pins' || key === 'watts') redraw = true;
      }); break;
    case 'ui': break;
  }
  if (final) { commit({ pane: redraw }); if (sc === 'm' && (key === 'vendor' || key === 'name')) { /* titles */ } }
  else live();
  if (sc === 'sp' && final) { var sm = el.closest('details'); if (sm) { S.specOpen = sm.getAttribute('data-g'); drawRight(); } }
}

/* ---------- preview modes (real renderers) ---------- */
function drawPreview() {
  var card = S.card = M.compile(S.doc), p = prevEl, h = '';
  if (S.mode === 'bp') {
    h = '<div class="ed-pbar"><div class="tog" id="edPT">' + [['power', L('جریان برق', 'Power flow')], ['data', L('مسیر داده', 'Data path')], ['air', L('جریان هوا', 'Airflow')]].map(function (f) { return '<button type="button" data-flow="' + f[0] + '" aria-pressed="' + !!S.flows[f[0]] + '">' + f[1] + '</button>'; }).join('') + '</div><span class="ed-pnote">' + L('همین چیزی است که در صفحه‌ی «نقشه‌ی بالا» اطلس دیده می‌شود.', 'This is exactly what the atlas “Blueprint” page shows.') + '</span></div>' +
      '<div class="ed-pcanvas"><svg id="edPSvg" class="top-svg" viewBox="' + D.vb(card) + '" role="img" aria-label="' + esc(L('نمای بالای برد', 'Board top view')) + '">' + D.renderTop(card) + '</svg></div>';
  } else {
    h = '<div class="ed-pbar"><label class="slider">' + L('گسترش لایه‌ها', 'Explode') + ' <input id="edGap" type="range" min="0" max="100" value="' + S.gap + '"></label><span class="ed-pnote">' + L('لایه‌ها از بالا به پایین؛ روی هر لایه که بزنی نمایش داده می‌شود.', 'Layers top to bottom.') + '</span></div>' +
      '<div class="ed-pcanvas"><svg id="edPSvg" class="exp-svg" viewBox="0 0 760 780" role="img" aria-label="' + esc(L('نمای انفجاری', 'Exploded view')) + '">' + D.renderExp(card) + '</svg></div>';
  }
  p.innerHTML = h;
  var sv = $('#edPSvg'); if (!sv) return;
  if (S.mode === 'bp') { ['power', 'data', 'air'].forEach(function (k) { sv.classList.toggle('f-' + k, !!S.flows[k]); }); }
  else { D.applyGap(sv, card, S.gap); sv.setAttribute('data-open', S.gap > 45 ? '1' : '0'); }
}
function setMode(m) {
  S.mode = m; S.drag = null; hideCtx();
  var edit = m === 'edit'; svgEl.hidden = !edit; prevEl.hidden = edit; $('#edHud').hidden = !edit;
  viewEl.classList.toggle('preview', !edit);
  if (edit) { applyView(); requestDraw(); } else drawPreview();
  updateTop(); drawStatus();
}

/* ---------- help ---------- */
function showHelp() {
  if (document.querySelector('.ed-help')) return;
  var rows = [
    [L('جابه‌جایی قطعه', 'Move a part'), L('کشیدن (Alt = بدون چسبیدن)', 'Drag (Alt = no snapping)')], [L('تغییر اندازه', 'Resize'), L('کشیدن دستگیره‌ها · Shift = هم‌نسبت', 'Drag the handles · Shift = keep ratio')],
    [L('انتخاب چندتایی', 'Multi-select'), L('Shift + کلیک یا کشیدن کادر روی فضای خالی', 'Shift + click, or drag a box on empty space')], [L('حرکت دقیق', 'Nudge'), L('کلیدهای جهت · Shift = ۵ برابر', 'Arrow keys · Shift = ×5')],
    [L('زوم', 'Zoom'), L('چرخ ماوس · + / − · F = جا دادن · 1 = ۱۰۰٪', 'Mouse wheel · + / − · F = fit · 1 = 100%')], [L('جابه‌جایی نما', 'Pan'), L('نگه داشتن Space و کشیدن · کلید وسط ماوس · H', 'Hold Space and drag · middle mouse · H')],
    [L('واگرد / ازنو', 'Undo / Redo'), 'Ctrl+Z / Ctrl+Y'], [L('کپی / چسباندن / تکثیر', 'Copy / Paste / Duplicate'), 'Ctrl+C / Ctrl+V / Ctrl+D'], [L('چرخش ۹۰° · قفل', 'Rotate 90° · Lock'), 'R · L'],
    [L('حذف', 'Delete'), 'Del'], [L('انتخاب همه', 'Select all'), 'Ctrl+A'], [L('شبکه · چسبیدن', 'Grid · Snap'), 'G · S'], [L('ذخیره', 'Save'), L('خودکار؛ Ctrl+S هم می‌زنی', 'Automatic; Ctrl+S also works')], [L('منوی راست‌کلیک', 'Context menu'), L('کلیک راست روی قطعه یا بوم', 'Right-click a part or the canvas')]
  ];
  var w = document.createElement('div'); w.className = 'modal ed-help';
  w.innerHTML = '<div class="mbox wide" role="dialog" aria-modal="true" aria-label="' + esc(L('راهنما', 'Help')) + '"><h3>' + L('راهنمای ادیتور', 'Editor guide') + '</h3><p class="ed-note">' + L('هر قطعه‌ای که می‌کشی همان لحظه در نقشه‌ی واقعی اطلس هم ساخته می‌شود. کار خودکار ذخیره می‌شود.', 'Everything you draw is built into the real atlas blueprint instantly. Your work is saved automatically.') + '</p><table class="ed-kt">' + rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</table><div class="mrow"><button type="button" class="btn pri" data-x>' + L('متوجه شدم', 'Got it') + '</button></div></div>';
  function close() { document.removeEventListener('keydown', key, true); w.remove(); lsSet(HELP_KEY, '1'); if (viewEl) viewEl.focus({ preventScroll: true }); }
  function key(e) { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } }
  w.addEventListener('click', function (e) { if (e.target === w || e.target.closest('[data-x]')) close(); });
  document.addEventListener('keydown', key, true); document.body.appendChild(w); w.querySelector('[data-x]').focus();
}

/* ---------- shell wiring ---------- */
function shellHtml() {
  return '<div class="ed" id="ed"><header class="ed-top" id="edTop">' + topHtml() + '</header><div class="ed-body"><aside class="ed-left" id="edLeft" aria-label="' + esc(L('ابزارها', 'Tools')) + '"></aside>' +
    '<section class="ed-main"><div class="ed-view" id="edView" tabindex="0" aria-label="' + esc(L('بوم طراحی برد', 'Board canvas')) + '"><svg id="edSvg" class="top-svg ed-svg" role="application"></svg>' +
    '<div class="ed-hud" id="edHud"><button type="button" class="ed-ic" data-tool="select" aria-pressed="true" title="' + esc(L('انتخاب و جابه‌جایی (V)', 'Select and move (V)')) + '">' + ico('sel') + '</button><button type="button" class="ed-ic" data-tool="pan" aria-pressed="false" title="' + esc(L('جابه‌جایی نما (H یا Space)', 'Pan (H or Space)')) + '">' + ico('hand') + '</button></div><div class="ed-prev" id="edPrev" hidden></div></div>' +
    '<footer class="ed-status" id="edStatus"></footer></section><aside class="ed-right" id="edRight"></aside></div></div>';
}
var onWinResize = null, ro = null;
function bind() {
  viewEl = $('#edView'); svgEl = $('#edSvg'); prevEl = $('#edPrev');
  viewEl.addEventListener('pointerdown', onDown); viewEl.addEventListener('pointermove', onMove); viewEl.addEventListener('pointerup', onUp); viewEl.addEventListener('pointercancel', onUp);
  viewEl.addEventListener('wheel', onWheel, { passive: false }); viewEl.addEventListener('contextmenu', onCtx);
  viewEl.addEventListener('dblclick', function (e) { if (S.mode !== 'edit') return; var it = hitItem(toBoard(e)); if (it) { S.tab = 'props'; setSel([it.id]); drawRight(); } });
  viewEl.addEventListener('dragover', function (e) { e.preventDefault(); });
  viewEl.addEventListener('drop', function (e) {
    e.preventDefault(); var f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) { if (/json$/i.test(f.name)) A.editor.importFiles([f]); else loadPhoto(f); return; }
    var t = e.dataTransfer.getData('text/plain'); if (t.indexOf('arion:') === 0 && S.mode === 'edit') addItem(t.slice(6), toBoard(e));
  });
  document.addEventListener('pointerdown', function (e) { if (ctxEl && !ctxEl.contains(e.target)) hideCtx(); }, true);
  ro = new ResizeObserver(function () { if (!S || !viewEl.isConnected) return; if (!S.view) fitView(); else { applyView(); requestDraw(); } }); ro.observe(viewEl);
  document.addEventListener('keydown', onKey); document.addEventListener('keyup', onKeyUp);
  $('#edTop').addEventListener('click', onTopClick);
  $('#edGrid').onchange = function () { S.grid = +this.value; requestDraw(); };
  $('#edTop').addEventListener('input', function (e) { if (e.target.id === 'edTitle') onField(e, false); });
  $('#edTop').addEventListener('change', function (e) { if (e.target.id === 'edTitle') onField(e, true); });
  $('#edHud').addEventListener('click', function (e) { var b = e.target.closest('[data-tool]'); if (b) setTool(b.getAttribute('data-tool')); });
  $('#edStatus').addEventListener('click', function (e) { if (e.target.closest('[data-do="check"]')) { S.tab = 'check'; S.right = true; drawRight(); updateTop(); } });
  var left = $('#edLeft');
  left.addEventListener('click', function (e) {
    var a = e.target.closest('[data-add]'); if (a) { var kind = a.getAttribute('data-add'); if (S.mode !== 'edit') setMode('edit'); addItem(kind); return; }
    var lk = e.target.closest('[data-lock]'); if (lk) { var it = byId(lk.getAttribute('data-lock')); if (it) { if (it.locked) delete it.locked; else it.locked = true; commit({ pane: true }); } return; }
    var r = e.target.closest('[data-sel]'); if (r) { if (S.mode !== 'edit') setMode('edit'); var id = r.getAttribute('data-sel'); if (e.shiftKey || e.ctrlKey || e.metaKey) toggleSel(id); else setSel([id]); }
  });
  left.addEventListener('dragstart', function (e) { var a = e.target.closest('[data-add]'); if (a) { e.dataTransfer.setData('text/plain', 'arion:' + a.getAttribute('data-add')); e.dataTransfer.effectAllowed = 'copy'; } });
  var right = $('#edRight');
  right.addEventListener('input', function (e) { if (e.target.closest('[data-k]')) onField(e, false); });
  right.addEventListener('change', function (e) {
    if (e.target.id === 'edPhotoFile') { loadPhoto(e.target.files[0]); return; }
    if (e.target.closest('[data-k]')) onField(e, true);
  });
  right.addEventListener('click', onRightClick);
  prevEl.addEventListener('click', function (e) { var f = e.target.closest('[data-flow]'); if (f) { var k = f.getAttribute('data-flow'); S.flows[k] = !S.flows[k]; drawPreview(); } });
  prevEl.addEventListener('input', function (e) { if (e.target.id === 'edGap') { S.gap = +e.target.value; var sv = $('#edPSvg'); D.applyGap(sv, S.card, S.gap); sv.setAttribute('data-open', S.gap > 45 ? '1' : '0'); } });
  onWinResize = function () { if (S) { try { A.store.save(S.doc); } catch (_) { /* leaving */ } } };
  window.addEventListener('pagehide', onWinResize);
}
function onTopClick(e) {
  var m = e.target.closest('[data-mode]'); if (m) { setMode(m.getAttribute('data-mode')); return; }
  var tg = e.target.closest('[data-tg]');
  if (tg) { var k = tg.getAttribute('data-tg'); if (k === 'snap') S.snap = !S.snap; else if (k === 'grid') S.showGrid = !S.showGrid; else if (k === 'flows') S.showFlows = !S.showFlows; else if (k === 'left') S.left = !S.left; else if (k === 'right') S.right = !S.right; updateTop(); requestDraw(); drawStatus(); setTimeout(function () { if (S && S.mode === 'edit') { applyView(); requestDraw(); } }, 30); return; }
  var b = e.target.closest('[data-do]'); if (!b) return;
  var a = b.getAttribute('data-do');
  if (a === 'undo') undo(); else if (a === 'redo') redo(); else if (a === 'fit') fitView(); else if (a === 'zoomin') zoomCenter(1.25); else if (a === 'zoomout') zoomCenter(0.8);
  else if (a === 'zoom100') { S.view.k = 1; applyView(); requestDraw(); drawStatus(); } else if (a === 'help') showHelp();
  else if (a === 'export') exportNow(); else if (a === 'close') closeEditor(); else if (a === 'atlas') openInAtlas();
}
function onRightClick(e) {
  var t = e.target.closest('[data-tab]'); if (t) { S.tab = t.getAttribute('data-tab'); drawRight(); return; }
  var m = e.target.closest('[data-mode]'); if (m) { setMode(m.getAttribute('data-mode')); return; }
  var b = e.target.closest('[data-act]'); if (!b) return;
  var a = b.getAttribute('data-act');
  if (a.indexOf('al-') === 0) align(a.slice(3)); else if (a === 'dist-x') distribute('x'); else if (a === 'dist-y') distribute('y');
  else if (a === 'dup') duplicate(); else if (a === 'rot') rotate(); else if (a === 'lock') toggleLock(); else if (a === 'del') removeItems(S.sel.slice());
  else if (a === 'selall') selectAll(); else if (a === 'fit') fitView();
  else if (a === 'array') arrayCopy(+$('#arN').value, +$('#arX').value || 0, +$('#arY').value || 0);
  else if (a === 'specreset') { delete S.doc.specs[b.getAttribute('data-g')]; commit({ pane: true }); }
  else if (a === 'showissue') { var is = (S.issues || [])[+b.getAttribute('data-n')]; if (is) { S.tab = 'props'; if (S.mode !== 'edit') setMode('edit'); setSel(is.ids.filter(byId)); } }
  else if (a.indexOf('photofit') === 0) fitPhoto(a.slice(9)); else if (a === 'photodel') { S.doc.bg = M.newDoc('empty').bg; if (S.tool === 'image') setTool('select'); commit({ pane: true }); }
  else if (a === 'phototool') { setTool(S.tool === 'image' ? 'select' : 'image'); drawRight(); }
}
function refreshAll() {
  if (!S || !viewEl) return;
  S.card = M.compile(S.doc); S.issues = M.validate(S.doc, S.card);
  $('#edTop').innerHTML = topHtml(); $('#edGrid').onchange = function () { S.grid = +this.value; requestDraw(); };
  drawLeft(); drawRight(); drawStatus(); drawSaveState(); updateTop();
  if (S.mode === 'edit') { applyView(); requestDraw(); } else drawPreview();
}
async function exportNow() { await save(); try { var r = await A.store.exportFile(S.doc); if (r && r.ok) ui.toast(L('فایل کارت ذخیره شد. می‌توانی آن را به دوستانت بدهی.', 'Card file saved. You can share it with others.')); else if (!r || !r.canceled) ui.toast(L('خروجی گرفته نشد.', 'Export failed.'), 'bad'); } catch (_) { ui.toast(L('خروجی گرفته نشد.', 'Export failed.'), 'bad'); } }
async function openInAtlas() {
  if (!S.doc.meta.name) { S.doc.meta.name = L('کارت من', 'My card'); }
  await save(); A.state.card = S.doc.id; A.state.sel = null; A.go('blueprint');
}
function leave() {
  if (!S) return;
  document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp);
  if (onWinResize) window.removeEventListener('pagehide', onWinResize);
  if (ro) { ro.disconnect(); ro = null; } hideCtx();
  if (!S.saved) save();
  viewEl = svgEl = prevEl = null;
}
async function closeEditor() {
  if (S && !S.saved) await save();
  S = null; A.onLeave = null; startMode(); A.go('library');
}
function startMode() { /* no session left: library shows my cards; nothing else to reset */ }

/* ---------- start screen ---------- */
function startScreen() {
  var starter = M.compile(M.newDoc('starter')), empty = M.compile(M.newDoc('empty')), mine = Object.keys(A.DOCS).map(function (id) { return A.CARDS[id]; });
  var svg = function (c) { return '<svg class="top-svg" viewBox="' + D.vb(c) + '" aria-hidden="true">' + D.renderTop(c, { mini: true }) + '</svg>'; };
  var h = '<div class="ed-start"><div class="ed-start-in"><h2>' + L('ادیتور کارت گرافیک', 'Graphics card editor') + '</h2><p>' + L('کارت خودت را روی برد بچین؛ قطعه‌ها را بکش، اندازه بده، مشخصات را بنویس و همان لحظه نقشه‌ی فنی و نمای انفجاری‌اش را در اطلس ببین. کارت‌ها خودکار ذخیره می‌شوند و می‌توانی فایلشان را با دیگران ردوبدل کنی.', 'Lay out your own card on the board: drag parts, size them, write the specs and see the blueprint and exploded view in the atlas instantly. Cards save automatically and you can share them as files.') + '</p>' +
    '<div class="ed-tpl"><button type="button" class="ed-tcard rec" data-new="starter"><div class="th">' + svg(starter) + '</div><b>' + L('کارت نمونه', 'Starter card') + '<em>' + L('پیشنهادی', 'Recommended') + '</em></b><span>' + L('GPU، حافظه، VRM، کانکتور برق و پورت‌ها از قبل چیده شده؛ فقط جابه‌جا و تنظیم کن.', 'GPU, memory, VRM, power connector and ports already placed; just move and tweak them.') + '</span></button>' +
    '<button type="button" class="ed-tcard" data-new="empty"><div class="th">' + svg(empty) + '</div><b>' + L('برد خالی', 'Empty board') + '</b><span>' + L('فقط GPU، لبه‌ی PCIe و سوراخ‌های نصب؛ بقیه را خودت اضافه کن.', 'Only the GPU, PCIe edge and mount holes; add the rest yourself.') + '</span></button>' +
    '<div class="ed-tcard plain"><b>' + L('کپی از کارت موجود', 'Copy an existing card') + '</b><span>' + L('یک کارت اطلس را بردار و روی آن تغییر بده.', 'Take a card from the atlas and change it.') + '</span><select id="edForkSel" aria-label="' + esc(L('کارت مبدأ', 'Source card')) + '">' + A.CARD_ORDER.map(function (id) { return '<option value="' + id + '">' + esc(A.CARDS[id].name) + '</option>'; }).join('') + '</select><button type="button" class="btn" data-fork>' + L('ساخت کپی', 'Make a copy') + '</button></div>' +
    '<div class="ed-tcard plain"><b>' + L('درون‌ریزی فایل', 'Import a file') + '</b><span>' + L('فایل کارتی که کسی برایت فرستاده (.json). می‌توانی فایل را روی این صفحه هم رها کنی.', 'A card file someone sent you (.json). You can also drop the file onto this page.') + '</span><button type="button" class="btn" data-imp>' + L('انتخاب فایل…', 'Choose file…') + '</button><input type="file" id="edImpFile" accept=".json,application/json" multiple hidden></div></div>' +
    '<h3>' + L('کارت‌های من', 'My cards') + '</h3>' + (mine.length ? '<div class="ed-mine">' + mine.map(function (c) { return '<div class="ed-mrow"><div class="mt">' + svg(c) + '</div><div class="mn"><b>' + esc(c.name) + '</b><small>' + esc(c.vendor) + '</small></div><button type="button" class="btn" data-open="' + c.id + '">' + L('ویرایش', 'Edit') + '</button><button type="button" class="btn dng" data-del="' + c.id + '">' + L('حذف', 'Delete') + '</button></div>'; }).join('') + '</div>' : '<p class="ed-note">' + L('هنوز کارتی نساخته‌ای.', 'You have not made a card yet.') + '</p>') + '</div></div>';
  page.innerHTML = h;
  page.onclick = async function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-new')) { var d = M.newDoc(b.getAttribute('data-new')); d.meta.name = L('کارت جدید', 'New card'); begin(d, true); }
    else if (b.hasAttribute('data-fork')) A.editor.fork($('#edForkSel').value);
    else if (b.hasAttribute('data-imp')) $('#edImpFile').click();
    else if (b.hasAttribute('data-open')) A.editor.openCard(b.getAttribute('data-open'));
    else if (b.hasAttribute('data-del')) { var id = b.getAttribute('data-del'); if (await ui.confirm(L('«' + A.CARDS[id].name + '» برای همیشه حذف شود؟', 'Delete “' + A.CARDS[id].name + '” for good?'), { ok: L('حذف', 'Delete'), danger: true })) { await A.editor.remove(id); startScreen(); } }
  };
  var f = $('#edImpFile'); if (f) f.onchange = function () { A.editor.importFiles(f.files); };
  page.ondragover = function (e) { e.preventDefault(); }; page.ondrop = function (e) { e.preventDefault(); if (e.dataTransfer.files.length) A.editor.importFiles(e.dataTransfer.files); };
}

/* ---------- sessions ---------- */
function begin(doc, isNew) {
  S = { doc: doc, sel: [], tool: 'select', snap: true, grid: 5, showGrid: true, showFlows: false, mode: 'edit', tab: 'props', view: null, hist: [], hp: -1, saved: true, saveFail: false, left: true, right: true, flows: { power: true, data: false, air: false }, gap: 100, drag: null, guides: [], issues: null, pasteN: 0 };
  pushHist(); if (isNew) { S.saved = false; save(); }
  A.go('editor');
}

A.editor = {
  render: function () {
    if (!S) { startScreen(); return; }
    page.innerHTML = shellHtml(); S.view = null; S.card = null; bind(); A.onLeave = leave;
    refreshAll();
    requestAnimationFrame(function () { if (S && viewEl) { fitView(); if (S.mode !== 'edit') setMode(S.mode); } });
    if (!lsGet(HELP_KEY)) setTimeout(function () { if (S && A.state.page === 'editor') showHelp(); }, 350);
  },
  startNew: function () { if (S && !S.saved) save(); S = null; A.go('editor'); },
  openCard: function (id) { var d = A.DOCS[id]; if (!d) return; if (S && S.doc.id !== id && !S.saved) save(); begin(M.clone(d), false); },
  fork: function (id) {
    var c = A.CARDS[id]; if (!c) return; var d = M.fromCard(c); d.meta.name = String(c.name).slice(0, 60) + L(' (نسخه‌ی من)', ' (my copy)'); d.meta.short = d.meta.short; begin(d, true);
  },
  duplicate: async function (id) {
    var src = A.DOCS[id]; if (!src) return; var d = M.clone(src); d.id = M.newId(); d.created = Date.now(); d.meta.name = String(src.meta.name).slice(0, 60) + L(' (کپی)', ' (copy)');
    await A.store.save(d); A.registerDoc(d); ui.toast(L('کپی ساخته شد.', 'Copy created.'));
  },
  remove: async function (id) { await A.store.remove(id); if (S && S.doc.id === id) { S = null; A.onLeave = null; } A.unregisterCard(id); },
  exportCard: async function (id) { var d = A.DOCS[id]; if (!d) return; try { var r = await A.store.exportFile(d); if (r && r.ok) ui.toast(L('فایل کارت ذخیره شد.', 'Card file saved.')); } catch (_) { ui.toast(L('خروجی گرفته نشد.', 'Export failed.'), 'bad'); } },
  importFiles: async function (files) {
    var last = null, ok = 0, bad = 0;
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      try {
        if (f.size > 16 * 1024 * 1024) throw new Error('size');
        var doc = M.sanitize(JSON.parse(await f.text())); doc.id = M.newId(); doc.created = Date.now();
        await A.store.save(doc); A.registerDoc(doc); last = doc; ok++;
      } catch (_) { bad++; }
    }
    if (ok) ui.toast(L(ok + ' کارت درون‌ریزی شد.', ok + ' card' + (ok > 1 ? 's' : '') + ' imported.') + (bad ? L(' (' + bad + ' فایل نامعتبر بود)', ' (' + bad + ' invalid)') : ''));
    else ui.toast(L('این فایل یک کارت ArionCore معتبر نیست.', 'That is not a valid ArionCore card file.'), 'bad');
    if (last) { if (A.state.page === 'library') A.go('library'); else A.editor.openCard(last.id); }
  }
};
})(window.A = window.A || {});
