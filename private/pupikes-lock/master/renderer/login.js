// Version: 1.0252
'use strict';
const $ = (id) => document.getElementById(id), T = (k, p) => window.PLI18N.t(k, p); let first = false, err = null;
const show = () => { $('l1').textContent = T(first ? 'acAdmin' : 'acPass'); $('err').textContent = err ? T(...err) : ''; };
window.onI18n = show; window.PLI18N.mountPicker($('langbox')); window.PLI18N.apply(window.PLI18N.cur());
window.api.access().then((s) => { first = s.first; if (s.broken) err = ['acBroken']; $('first').hidden = !first; for (const x of document.querySelectorAll('.set')) x.hidden = !first; show(); $('p1').focus(); });
$('f').onsubmit = async (e) => {
  e.preventDefault(); const p = $('p1').value;
  if (first && p !== $('p2').value) { err = ['acDiffer']; return show(); }
  const r = first ? await window.api.setAccess({ admin: p, mod: $('p3').value }) : await window.api.login(p);
  if (r.ok) return;                                   // главният процес отваря програмата
  err = r.error === 'wait' ? ['acWait', { n: r.sec }] : [r.error === 'weak' ? 'acShort' : r.error === 'disk' ? 'rmError' : 'acBad']; show(); $('p1').select();
};
