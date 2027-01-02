// Version: 1.0253
/* Подредбата на телефона. Екраните са същите като на компютъра (app.js); тук са само табовете. phoneBack = бутонът „Назад“ на Android. */
'use strict';
document.body.classList.add('phone');
const PT = { pcs: { icon: '💻', key: 'tbPcs', views: ['hall'] }, places: { icon: '📅', key: 'tbPlaces', views: ['hall', 'room3', 'ps5', 'wash', 'printer'] }, pay: { icon: '💰', key: 'bPay' }, learn: { icon: '🎓', key: 'bCourses', views: ['courses', 'answers'] }, more: { icon: '☰', key: 'tbMore', views: ['service', 'prices', 'acct', 'ai', 'run'] } };
let ptab = 'pcs'; const pName = { answers: 'bAnswers', prices: 'bPrices', acct: 'bAcct', ai: 'bAI', run: 'rnBtn' }, pAdm = ['prices', 'acct', 'ai', 'run'], plain = (s) => s.replace(/^[^\p{L}\p{N}]+/u, '');
const pMk = (id) => { const d = document.createElement('div'); d.id = id; return d; }, pSub = pMk('psub'), pMore = pMk('pmore'), pTabs = pMk('ptabs'); document.body.prepend(pSub, pMore); document.body.append(pTabs);
const pLabel = (v) => (pName[v] ? T(pName[v]) : viewName(v));
function pDraw() {
  const home = ptab === 'more' && pMore.classList.contains('on'); document.body.dataset.tab = home ? 'more0' : ptab;
  pTabs.innerHTML = Object.entries(PT).map(([k, t]) => '<button data-pt="' + k + '"' + (k === ptab ? ' class="on"' : '') + '><b>' + t.icon + '</b>' + esc(plain(T(t.key))) + '</button>').join('');
  const l = PT[ptab].views || []; pSub.innerHTML = home || l.length < 2 ? '' : (ptab === 'more' ? '<button data-pt="more">‹</button>' : '') + l.filter((v) => ADMIN() || !pAdm.includes(v)).map((v) => '<button data-pv="' + v + '"' + (v === view ? ' class="on"' : '') + '>' + esc(pLabel(v)) + '</button>').join('');
  const on = pSub.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (home) { const lang = $('#langbox'); pMore.innerHTML = PT.more.views.filter((v) => ADMIN() || !pAdm.includes(v)).map((v) => '<button data-pv="' + v + '">' + esc(pLabel(v)) + '</button>').join('') + (ADMIN() ? '<button data-pc="addPc">' + esc(T('bAddPc')) + '</button><button data-pc="copies">' + esc(T('bkBtn')) + '</button><button data-pc="passes">' + esc(T('acChange')) + '</button>' : '') + '<button data-pc="logout" class="danger">' + esc(T('acLock')) + '</button><div class="wide" id="plang"></div><div class="wide muted">' + esc(($('#who').textContent || '') + ' · ' + ($('#ver').textContent || '') + ' ' + ($('#net').textContent || '')) + '</div>'; if (lang) $('#plang').append(lang); }
}
const pOpen = openView; openView = function (v) { pMore.classList.remove('on'); if (!(PT[ptab].views || []).includes(v)) ptab = Object.keys(PT).find((k) => (PT[k].views || []).includes(v)) || 'more'; pOpen(v); pDraw(); };
const pMenu = renderMenu; renderMenu = function () { pMenu(); pDraw(); };
document.body.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pt],[data-pv],[data-pc]');
  if (b && b.dataset.pt === 'pay') return payFlow();
  if (b && b.dataset.pt === 'more') { const box = $('#langbox'); if (box) document.querySelector('header').append(box); ptab = 'more'; pMore.classList.add('on'); pDraw(); return scrollTo(0, 0); }
  if (b && b.dataset.pt) { ptab = b.dataset.pt; return openView(PT[ptab].views[0]); }
  if (b && b.dataset.pv) return openView(b.dataset.pv); if (b && b.dataset.pc) return $('#' + b.dataset.pc).click();
  const tr = e.target.closest('#tbl tbody tr'); if (tr && !e.target.closest('button,select,a,.shot-tag') && !(tr.classList.contains('open') && e.target.closest('input'))) tr.classList.toggle('open');
});
/** true = нещо се затвори; false = няма какво, програмата отива назад */
window.phoneBack = function () {
  if ($('#modal').style.display !== 'none') { $('#modal-cancel').click(); return true; }
  for (const [id, x] of [['inst', 'inClose'], ['all', 'alClose'], ['crash', 'crClose'], ['desk', 'dkClose'], ['progs', 'pgClose'], ['shots', 'shClose']]) if ($('#' + id).style.display !== 'none') { $('#' + x).click(); return true; }
  if (ptab === 'more' && !pMore.classList.contains('on')) { pTabs.querySelector('[data-pt=more]').click(); return true; }
  if (ptab !== 'pcs') { ptab = 'pcs'; openView('hall'); return true; } return false;
};
document.addEventListener('visibilitychange', () => { window.__paused = document.hidden; });
pDraw();
