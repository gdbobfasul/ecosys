'use strict';
/* Заключващ екран. applyState е глобална и за статичен преглед/снимка без Electron.
 * Текстовете са през i18n (window.CLI18N) — 15 езика; език от localStorage „pl.lang". */

const TL = (k, p) => (window.CLI18N ? window.CLI18N.t(k, p) : k);

function fmt(sec) {
  if (sec == null || sec < 0) return '00:00:00';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function applyState(st) {
  st = st || {};
  const expired = st.kind === 'expired';
  document.body.className = expired ? 'expired' : 'waiting';

  document.getElementById('big').textContent = expired ? TL('expiredBig') : TL('waitBig');
  document.getElementById('sub').textContent = expired ? TL('expiredSub') : TL('waitSub');

  document.getElementById('seq').textContent = (st.seq != null ? st.seq : '—');
  document.getElementById('conn').textContent = st.masterConnected ? TL('connOn') : TL('connOff');
  document.getElementById('conn').style.color = st.masterConnected ? '' : '#c0143c';

  const rb = document.getElementById('remainBox');
  if (expired && st.remainingSec > 0) { rb.classList.remove('hidden'); document.getElementById('remain').textContent = fmt(st.remainingSec); }
  else rb.classList.add('hidden');
}

/* подаване на ключ */
const form = document.getElementById('keyForm');
form.addEventListener('submit', e => {
  e.preventDefault();
  const v = document.getElementById('key').value;
  if (window.lock) window.lock.tryKey(v);
  else keyResult(false);                         // статичен режим
});
function keyResult(ok) {
  const msg = document.getElementById('keyMsg');
  if (ok) { msg.style.color = '#1a7f4b'; msg.textContent = TL('unlockedMsg'); }
  else {
    msg.textContent = TL('wrongKey');
    form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake');
    document.getElementById('key').select();
  }
}

// превод на статичните текстове при зареждане; след смяна на езика пре-рисува текущото състояние
if (window.CLI18N) { window.onI18n = () => { if (window.__lastState) applyState(window.__lastState); }; window.CLI18N.apply(window.CLI18N.cur()); window.CLI18N.mountPicker(document.getElementById('lang'), c => { if (window.lock) window.lock.setLang(c); }); }
const _applyState = applyState;
applyState = function (st) { window.__lastState = st; return _applyState(st); };

if (window.lock) {
  window.lock.onState(applyState);
  window.lock.onLang(c => { window.CLI18N.apply(c); document.getElementById('lang').value = c; });
  window.lock.onKeyResult(keyResult);
}
