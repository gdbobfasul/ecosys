// Version: 1.0253
/* window.api на телефона: същите имена като в master/preload.cjs, но въпросите минават през обвивката (phone/www/shell.js) до -admin.
   Каналът е името от preload: getClients → get-clients. Нова функция в preload се добавя и тук (пази го test/phones.test.cjs). */
'use strict';
(function () {
  var P = window.parent.PHONE, get = function (c) { return function (q) { return P.get(c, q); }; }, list = null, runs = null, at = 0, subs = [];
  var fresh = function () { var s = Math.floor((Date.now() - at) / 1000); return list.map(function (c) { return c.remainingSec > 0 && c.status === 'active' ? Object.assign({}, c, { remainingSec: Math.max(0, c.remainingSec - s) }) : c; }); };
  P.on('clients', function (d) { list = d; at = Date.now(); subs.forEach(function (f) { f(d); }); });
  window.api = {
    getClients: async function () { if (list && Date.now() - at < 20000) return fresh(); var d = await P.get('get-clients'); if (d) { list = d; at = Date.now(); } return d; },
    getGroups: get('get-groups'), getEnrollments: get('get-enrollments'), getSchedule: get('get-schedule'), getPricelist: get('get-pricelist'), getAccounting: get('get-accounting'), getAnswers: get('get-answers'), getTrainTime: get('get-train-time'),
    getAI: get('get-ai'), work: get('work'), files: get('files'), getAppInstall: get('get-app-install'), getInfo: get('get-info'), getRooms: get('get-rooms'), getPrinted: get('get-printed'), getService: get('get-service'), getLatest: get('get-latest'), getRuns: async function () {      // без промяна идват само процентите, не целият списък
      var d = await P.get('get-runs', { rev: runs && runs.rev }); if (!d || !d.same) { if (d) runs = d; return d; } if (!runs) return null;
      runs.runs.forEach(function (r) { r.to.forEach(function (t) { var s = d.step[r.id + ' ' + t.code]; if (s) t.log = s; }); }); runs.pcs.forEach(function (p) { var s = d.step['ai ' + p.code]; if (s && p.ai && p.ai.run) p.ai.run.log = s; }); return runs; },
    pressed: function (q) { return P.ask('pressed', q); },
    shots: function (q) { return q.do === 'save' ? P.get('shots', { do: 'get', code: q.code, name: q.name }).then(function (d) { if (typeof d !== 'string') return { ok: false }; P.save(d, 'pc-' + q.name.slice(0, 13) + '.jpg'); return { ok: true }; }) : P[q.do === 'del' ? 'ask' : 'get']('shots', q); },
    desk: get('desk'), inst: get('inst'), getNew: async function () { return null; }, installNew: async function () { return { ok: false }; }, phones: async function () { return null; },
    backup: function (q) { return q.do === 'now' || q.do === 'restore' ? P.ask('backup', q) : P.get('backup', q); },
    access: get('access'), login: function (p) { return P.login(p); }, setAccess: function (q) { return P.ask('set-access', q); }, logout: function () { P.logout(); },
    ask: function (p) { return P.ask('ask', p); }, cmd: function (p) { P.ask('cmd', p); },
    onClients: function (f) { subs.push(f); }, onNet: function (f) { P.on('net', f); }, onServerError: function () {}
  };
})();
