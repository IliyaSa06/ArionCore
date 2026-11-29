/* Small shared UI helpers: toast and a promise-based confirm dialog (window.confirm is avoided so the look stays consistent). */
(function (A) {
'use strict';
var toastEl = null, toastT = 0;
function toast(msg, kind) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
  toastEl.textContent = msg; toastEl.className = 'toast show' + (kind ? ' ' + kind : '');
  clearTimeout(toastT); toastT = setTimeout(function () { toastEl.className = 'toast'; }, 2800);
}
/* confirm(message, { ok, cancel, danger }) -> Promise<boolean> */
function confirmBox(msg, o) {
  o = o || {};
  return new Promise(function (resolve) {
    var prev = document.activeElement, wrap = document.createElement('div');
    wrap.className = 'modal'; wrap.innerHTML = '<div class="mbox" role="alertdialog" aria-modal="true" aria-label="' + A.esc(msg) + '"><p></p><div class="mrow"><button type="button" class="btn" data-r="0"></button><button type="button" class="btn ' + (o.danger ? 'dng' : 'pri') + '" data-r="1"></button></div></div>';
    wrap.querySelector('p').textContent = msg;
    wrap.querySelector('[data-r="0"]').textContent = o.cancel || A.L('انصراف', 'Cancel');
    var ok = wrap.querySelector('[data-r="1"]'); ok.textContent = o.ok || A.L('تأیید', 'OK');
    function done(v) { document.removeEventListener('keydown', key, true); wrap.remove(); if (prev && prev.focus) try { prev.focus(); } catch (_) { /* gone */ } resolve(v); }
    function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } else if (e.key === 'Tab') { var b = wrap.querySelectorAll('button'); if (e.target === b[b.length - 1] && !e.shiftKey) { e.preventDefault(); b[0].focus(); } else if (e.target === b[0] && e.shiftKey) { e.preventDefault(); b[b.length - 1].focus(); } } }
    wrap.addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (b) done(b.getAttribute('data-r') === '1'); else if (e.target === wrap) done(false); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(wrap); (o.danger ? wrap.querySelector('[data-r="0"]') : ok).focus();
  });
}
A.esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
A.ui = { toast: toast, confirm: confirmBox };
})(window.A = window.A || {});
