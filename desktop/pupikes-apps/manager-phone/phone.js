// Version: 1.0252
// Страницата е същата като на компютъра (../manager/index.html); тук е само връзката ѝ с телефона.
(function () {
  var P = window.PhoneManager, cb = null, waiting = {}, info = JSON.parse(P.list());
  var TXT = {
    bg: ['Телефонът иска веднъж твоето съгласие, за да сложа програмите. Включи „Разреши от този източник“ и се върни тук.', 'Разреши'],
    ru: ['Телефон один раз спросит согласие на установку программ. Включите «Разрешить из этого источника» и вернитесь сюда.', 'Разрешить'],
    ky: ['Программаларды орнотуу үчүн телефон бир жолу уруксат сурайт. «Бул булактан уруксат берүү» дегенди күйгүзүп, бул жерге кайтыңыз.', 'Уруксат берүү'],
    en: ['The phone asks once for your permission to install the programs. Turn on “Allow from this source” and come back here.', 'Allow']
  };
  var T = TXT[String(info.lang).slice(0, 2)] || TXT.en, box = null;
  var missing = function () { return JSON.parse(P.list()).apps.filter(function (a) { return !a.pc && !a.ready && !a.asked; }); };
  var installAll = function () { missing().forEach(function (a) { P.add(a.id); }); };
  function panel() {
    if (box) { box.remove(); box = null; }
    var s = JSON.parse(P.list());
    if (s.allowed || !s.apps.some(function (a) { return !a.pc && !a.ready; })) return;
    box = document.createElement('div'); box.id = 'allow';
    var p = document.createElement('p'), b = document.createElement('button');
    p.textContent = T[0]; b.textContent = T[1]; b.onclick = function () { P.allow(); };
    box.append(p, b); document.getElementById('apps').before(box);
  }
  window.phoneState = function (s) {
    if (s.step === 'allowed' || s.step === 'denied') { panel(); if (s.step === 'allowed') installAll(); return; }
    if (s.step === 'refresh') {              // някоя може да е махната или сложена, докато ни е нямало
      JSON.parse(P.list()).apps.forEach(function (a) { if (cb && !a.pc && !waiting[a.id]) cb({ id: a.id, step: a.ready ? 'done' : 'gone' }); });
      return panel();
    }
    if (s.step === 'done') panel();
    var w = waiting[s.id];
    if (w && /^(opened|error)$/.test(s.step)) { delete waiting[s.id]; w(s.step === 'opened' ? { ok: true } : { ok: false, error: s.error }); }
    else if (s.step !== 'opened' && cb) { if (w && s.step === 'done') { delete waiting[s.id]; w({ ok: false, error: 'busy' }); } cb(s); }
  };
  window.manager = {
    list: function () {
      setTimeout(function () { panel(); if (JSON.parse(P.list()).allowed) installAll(); }, 0);
      info.apps.sort(function (a, b) { return a.pc - b.pc; });       // работещите на телефон са първи
      return Promise.resolve(info);
    },
    open: function (id) { return new Promise(function (ok) { waiting[id] = ok; P.open(id); }); },
    onState: function (f) { cb = f; }
  };
})();
