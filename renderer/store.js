/* Storage for user cards. In the desktop app the main process keeps one JSON file per card in the user data folder
   (window.api.cards). Without it (plain browser, tests) localStorage is used as a fallback. */
(function (A) {
'use strict';
var KEY = 'arioncore.cards.v1';
function disk() { return !!(window.api && window.api.cards); }
function read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (_) { return false; } }

A.store = {
  list: async function () {
    if (disk()) { var r = await window.api.cards.list(); return Array.isArray(r) ? r : []; }
    var o = read(); return Object.keys(o).map(function (k) { return o[k]; });
  },
  /* doc -> true when saved (the photo is kept with the local copy) */
  save: async function (doc) {
    var json = A.model.serialize(doc, true);
    if (disk()) { var r = await window.api.cards.save(json); return !!(r && r.ok); }
    var o = read(); o[doc.id] = JSON.parse(json); return write(o);
  },
  remove: async function (id) {
    if (disk()) { var r = await window.api.cards.remove(id); return !!(r && r.ok); }
    var o = read(); delete o[id]; return write(o);
  },
  /* Writes a shareable file (without the reference photo). -> { ok, canceled } */
  exportFile: async function (doc) {
    var json = A.model.serialize(doc, false), name = (doc.meta.name || 'card');
    if (disk() && window.api.cards.exportFile) return window.api.cards.exportFile(name, json);
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim().slice(0, 60) + '.arioncard.json'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return { ok: true };
  }
};
})(window.A = window.A || {});
