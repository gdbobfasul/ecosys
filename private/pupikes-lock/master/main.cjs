/* Pupikes-Club-Manager — МАСТЕР (Electron обвивка около server.cjs). */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs'); const path = require('path'); const os = require('os'), crypto = require('crypto');
const { LockServer } = require('./server.cjs');
const { link } = require('./learn-link.cjs');
const { announce } = require('../shared/lan.cjs'), G = require('../shared/guard.cjs');
const { ClubFiles } = require('../shared/club-files.cjs');
const { Access, allowed } = require('../shared/access.cjs');
const { cloud } = require('./cloud.cjs'), ENV = require('../shared/env-file.cjs');
const { Shots } = require('./shots.cjs'), { Backup } = require('./backup.cjs'), PH = require('./phones.cjs'), NEW = require('./new-version.cjs');

const PORT = 7711;
const iiHere = require('./ii-tuk.cjs')({ title: (id) => (work ? work.title(id) : '') });      // докъде е ИИ на този компютър (меню 100)
let win = null, server = null, access = null, net = null, work = null, pcFiles = null;
// Паролите: D:\Pupikes\private\configs\.env (пътят се записва при билда; програмата е само за този компютър).
const SECRETS = (!app.isPackaged && process.env.PL_SECRETS) || require('../package.json').clubSecrets || path.join(__dirname, '../../configs/.env');

let files = null;                                          // резервациите и счетоводството са в отделни файлове
const loadStore = () => (files = new ClubFiles(app.getPath('userData'))).load();
// При много хора наведнъж: първата промяна се записва веднага, следващите заедно, най-много веднъж на 2 секунди.
const calm = (fn, ms) => { let timer = null, again = false; const run = () => { fn(); timer = setTimeout(() => { timer = null; if (again) { again = false; run(); } }, ms); }; const f = () => { if (timer) again = true; else run(); }; f.now = () => { if (again) { again = false; fn(); } }; return f; };
const saveStore = calm(() => files.save(server.store), 2000);
const MEDIA = () => path.join(app.getPath('userData'), 'otgovori'), mediaFile = (id, k) => path.join(MEDIA(), Number(id) + '-' + (k === 'audio' ? 'audio' : 'drawing') + '.txt');
const media = { put(id, k, v) { fs.mkdirSync(MEDIA(), { recursive: true }); fs.writeFileSync(mediaFile(id, k), v); }, get(id, k) { try { return fs.readFileSync(mediaFile(id, k), 'utf8'); } catch { return null; } } };
app.on('will-quit', () => { if (server) { saveStore.now(); if (backup) backup.local(); } });     // последните данни за деня
const shots = new Shots(path.join(app.getPath('userData'), 'skriinshoti'));
let backup = null, fresh = null, own = null; const RELEASE = require('../package.json').clubRelease || null; if (RELEASE) { process.env.PL_LESSONS = path.join(RELEASE, '../shared/lessons-full'); process.env.PL_NOTES = path.join(RELEASE, '../../uroci-arhiv/sabrani'); process.env.PL_TEXTS = path.join(RELEASE, '../../uroci-arhiv/prevodi'); process.env.PL_FINAL = path.join(RELEASE, '../../uroci-arhiv/gotovi-uroci.json'); }

const pushList = calm(sendList, 700);
function sendList() { if (phones) phones.push('clients', () => server.list()); if (access.role && win && !win.isDestroyed()) win.webContents.send('clients', server.list()); }
function localIps() { const n = os.networkInterfaces(); const out = []; for (const k in n) for (const a of n[k] || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address); return out; }

// Всичко минава през входа: без парола не се чете и не се пише нищо; модераторът няма достъп до счетоводството, цените и ИИ.
// who = { role, phone }: същите канали ползва и телефонът (phones.cjs), със своя роля. Каквото отваря прозорец на този компютър, от телефона е отказано.
const API = {}, answer = (ch, q, who) => { const a = API[ch]; return a && who.role && (!a.adminOnly || who.role === 'admin') ? a.fn(q || {}, who) : null; };
const get = (ch, fn, adminOnly) => { API[ch] = { fn, adminOnly }; ipcMain.handle(ch, (_ev, q) => answer(ch, q, { role: access.role })); };
get('get-clients', () => server.list());
get('get-enrollments', () => server.enrollments());
get('get-schedule', ({ year, month }) => server.monthSchedule(year, month));
get('get-pricelist', () => server.pricelist());
get('get-accounting', () => server.accounting(), true);
get('get-answers', () => server.answers());
get('get-train-time', () => server.trainTime());
get('get-ai', () => server.aiConfig(), true);
get('get-app-install', () => server.appInstall());
get('get-info', (_q, who) => ({ version: app.getVersion(), port: PORT, ips: localIps(), role: who.role, net: net ? net.state() : '' }));
get('get-groups', () => server.groups());
get('get-rooms', (q) => server.rooms(q));
get('get-printed', () => server.printed());
get('get-service', () => server.service());
// Последните версии на сайта: име на програмата → версия. Без връзка остава последното видяно.
let latest = {}, latestAt = 0;
get('get-latest', async () => {
  if (Date.now() - latestAt > 60000) try {
    const r = await fetch('https://pupikes.app/updates.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(15000) }), w = r.ok && (await r.json()).windows;
    if (w) { latest = Object.fromEntries(Object.values(w).filter((x) => x.setup && /-Setup\.exe$/.test(x.setup.file)).map((x) => [x.setup.file.replace(/-Setup\.exe$/, ''), x.version])); if (latest['Pupikes-SendTo']) latest.PupikesSendTo = latest['Pupikes-SendTo']; latestAt = Date.now(); }      // старото име още е по компютрите
  } catch {}
  return { ok: Date.now() - latestAt < 120000, map: latest };
}, true);
get('pressed', (q, who) => require('./press-log.cjs')(app.getPath('userData'))(q, who), true);
get('get-runs', (q, who) => { const v = server.runs.view(), all = { ...v, courses: work ? work.courses() : [], pcs: v.pcs.map((p) => ({ ...p, work: work && work.view(p.code), ...(p.admin && { here: iiHere.view() }) })) }; return who.phone ? require('./commands.cjs').pack(all, q && q.rev) : all; }, true);
get('work', async (q, who) => (!work ? { ok: false, error: 'busy' } : { askCfg: () => work.askCfg(), give: () => work.give(who.phone ? { ...q, here: undefined } : q),      // от телефона не се избират папки на този компютър
  stop: () => work.halt(q), take: () => work.take(q), files: async () => { if (who.phone) return { ok: false }; const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'] }); return work.attach(r.canceled ? [] : r.filePaths); }, open: async () => { const d = !who.phone && work.folder(q); if (d) await shell.openPath(d); return { ok: !!d }; }, count: () => { const p = work.pick(q); return { ok: true, n: p ? p.ids.length : 0 }; } }[q.do] || (() => ({ ok: false })))(), true);      // задачи за ИИ в залата
// Файлове между папките на ИИ тук и на компютрите в залата: do = cfg | set | base | put | take | show | open
get('files', async (q, who) => {
  if (!pcFiles) return { ok: false, error: 'no-key' }; const f = { cfg: () => pcFiles.cfg(), disk: () => pcFiles.disk(q), set: () => pcFiles.set({ send: q.send, to: q.to, from: q.from, got: q.got, base: who.phone ? undefined : q.base }), put: () => pcFiles.put(q), take: () => pcFiles.take(q) }[q.do]; if (f) return f(); if (who.phone) return { ok: false };
  const free = { copyCfg: () => pcFiles.copyCfg(), lsHere: () => pcFiles.lsHere(q), ls: () => pcFiles.ls(q), lsGot: () => pcFiles.lsGot(q), copyPut: () => pcFiles.copyPut(q), copyTake: () => pcFiles.copyTake(q) }[q.do]; if (free) return free();      // от папка до папка
  if (q.do === 'pick') { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: String(q.here || '') || undefined }); return r.canceled ? { ok: false, canceled: true } : { ok: true, here: r.filePaths[0], win: pcFiles.hasWin(path.parse(r.filePaths[0]).root) }; }
  if (q.do === 'base') { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: pcFiles.cfg().base || undefined }); return r.canceled ? { ok: false, canceled: true } : { ok: true, base: r.filePaths[0], win: pcFiles.hasWin(path.parse(r.filePaths[0]).root) }; }      // записва се с set, след предупреждението
  const d = q.do === 'show' ? pcFiles.here(q.which) : q.do === 'open' ? pcFiles.folder(q) : ''; if (d) await shell.openPath(d); return { ok: !!d };
}, true);
// Скрийншотите: do = list | size | folder | get | save | del. Изтритият отива в кошчето на Windows.
get('shots', async ({ do: what, code, name }, who) => {
  if (who.phone && (what === 'folder' || what === 'save')) return { ok: false };
  try {
    if (what === 'list') return shots.list(code);
    if (what === 'size') return shots.size();
    if (what === 'folder') return { ok: !await shell.openPath(shots.dir) };
    const f = shots.file(code, name);
    if (what === 'get') return 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64');
    if (what === 'del') { await shell.trashItem(f); shots.list(code); pushList(); return { ok: true }; }
    if (what === 'save') {
      const c = server.store.computers[code] || {}, d = new Date(Number(name.slice(0, 13))), z = (n) => String(n).padStart(2, '0');
      const as = `${String((c.kind === 'office' ? 'PC-' + c.slot : c.name || c.host) || code).replace(/[^\p{L}\p{N}._-]+/gu, '_')}_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}.jpg`;
      const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), as), filters: [{ name: 'JPEG', extensions: ['jpg'] }] });
      if (r.canceled) return { ok: false, error: 'cancel' }; fs.copyFileSync(f, r.filePath); return { ok: true };
    }
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return { ok: false };
}, true);
// Pupikes-Desk на компютъра `code`: do = get (номер, пароли) | open (пуска Desk тук и го свързва; няма ли го, първо го слага)
let deskBusy = false, deskAt = '';      // deskAt: докъде е изтеглянето тук
get('desk', async ({ do: what, code, view }, who) => {
  if (who.phone && what !== 'get') return { ok: false };
  if (what === 'at') return deskAt; const d = server.deskOf(String(code || '')); if (what !== 'open') return d; if (!d) return { ok: false, error: 'none' }; if (deskBusy) return { ok: false, error: 'busy' };
  deskBusy = true; const T = require('../client/tools.cjs'), f = path.join(os.tmpdir(), 'pupikes-desk-' + crypto.randomBytes(12).toString('hex') + '.json');
  try {
    if (!T.findExe('desk')) await require('../client/get-learn.cjs')({ dir: app.getPath('userData'), id: 'pupikes-desk', note: (x) => { deskAt = x; } }); deskAt = ''; const exe = T.findExe('desk'); if (!exe) return { ok: false, error: 'install' };
    require('../client/desk.cjs').prepare(undefined, false); fs.writeFileSync(f, JSON.stringify({ id: d.id, pass: view ? d.view : d.full }), { mode: 0o600 });
    await T.openExe(exe, ['--connect=' + f]); for (const end = Date.now() + 25000; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) if (!fs.existsSync(f)) return { ok: true };
    return { ok: false, error: 'old' };                      // файлът не е взет: Desk тук е от преди тази възможност
  } catch (e) { return { ok: false, error: 'install', log: e.message }; } finally { deskBusy = false; deskAt = ''; try { fs.rmSync(f, { force: true }); } catch {} }
}, true);
// Поглежда се при всяко питане и при самото натискане: след нова компилация старият инсталатор вече го няма.
const lookNew = () => (fresh = RELEASE ? NEW.look(RELEASE, app.getVersion()) : null);
get('get-new', () => (lookNew() || {}).version || null, true);
get('install-new', (_q, who) => { if (who.phone || !lookNew() || !NEW.good(fresh)) return { ok: false }; shell.openPath(fresh.exe); setTimeout(() => app.quit(), 500); return { ok: true }; }, true);
// Копията: do = state | now | copies | restore | file
let seen = []; get('backup', async (q, who) => {
  if (who.phone && q.i === 'file') return { ok: false, error: 'cancel' };
  if (q.do === 'now') { backup.set(q); return backup.run(); }
  if (q.do === 'copies') return (seen = await backup.copies()).map((c, i) => ({ i, name: c.name, where: c.where }));
  if (q.do === 'restore') {
    let c = seen[q.i]; if (q.i === 'file') { const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Pupikes-Club-Backup', extensions: ['pkb'] }] }); if (r.canceled) return { ok: false, error: 'cancel' }; c = { from: 'file', path: r.filePaths[0] }; }
    const r = c ? await backup.restore(c) : { ok: false }; if (r.ok) { server.stop(); app.relaunch(); app.exit(0); } return r;      // без will-quit: старите данни да не се запишат отгоре
  }
  return backup.state();
}, true);
const run = (p, role = access.role) => { if (!p || !allowed(role, p.action)) return { ok: false, error: 'denied' }; if (/^demo(List|Done)$/.test(p.action) && server.sitePics) return server.sitePics.fresh().then(() => server.cmd(p, role)); const r = server.cmd(p, role); return p.action === 'demo' && p.code === 'ADMIN' && r && r.ok && own ? { ...r, getting: own.missing() } : r; };
// Телефонът: do = list | pair (QR кодове) | done | remove. Самият телефон няма достъп до тази точка.
let phones = null, shared = null; const APK = 'Pupikes-Club-Manager-admin.apk', apkFile = path.join(__dirname, 'phone.apk');
// „Инсталирай“: do = nvidia | find | details | link. Само търси; пускането е през 'ask' с action run.
get('inst', async (q, who) => {
  const I = require('./install.cjs');
  try {
    if (q.do === 'nvidia') return { ok: true, list: await I.nvidia(q.card, q.win11), lic: I.NVLIC };
    if (q.do === 'quick') return { ok: true, quick: server.quickOf(String(q.code || '')) };
    if (q.do === 'all') return { ok: true, map: server.runs.pcAll(q) };      // „Инсталирай всички“
    if (q.do === 'find') return { ok: true, list: await I.find(q.q) };
    if (q.do === 'details') return { ok: true, ...await I.details(q.id, q.ver) };
    if (q.do === 'preview') { const r = require('./commands.cjs').preview(q.item); return r ? { ok: true, ...r } : { ok: false, error: 'bad-app' }; }
    if (q.do === 'link' && !who.phone && /^https?:\/\/[^\s"']+$/.test(q.url || '')) { await shell.openExternal(q.url); return { ok: true }; }
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
  return { ok: false };
}, true);
get('phones', async ({ do: what, id }, who) => {
  if (who.phone) return null; const stop = () => { if (shared) shared.stop(); shared = null; };
  if (what === 'pair') { stop(); if (fs.existsSync(apkFile)) shared = await PH.share(apkFile, APK).catch(() => null); return { app: shared && shared.url, code: phones.pair(), net: net ? net.state() : '' }; }
  if (what === 'done') { stop(); phones.unpair(); return { ok: true }; }
  if (what === 'remove') { phones.remove(String(id)); return { ok: true }; }
  return { list: phones.list(), waiting: !!phones.pend };
}, true);
ipcMain.handle('ask', (_ev, p) => run(p));                 // като cmd, но с отговор
ipcMain.on('cmd', (_ev, p) => run(p));
const page = () => { if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, 'renderer', access.role ? 'index.html' : 'login.html')); };
ipcMain.handle('access', () => access.state());
ipcMain.handle('login', (_ev, pass) => { const r = access.login(pass); if (r.ok) setImmediate(page); return r; });
ipcMain.handle('set-access', (_ev, q) => { const was = access.role, r = access.set(q || {}); if (r.ok && !was) setImmediate(page); return r; });
ipcMain.on('logout', () => { access.out(); page(); });

function createWin() {
  win = new BrowserWindow({
    width: 1040, height: 700, title: 'Pupikes-Club-Manager-admin', backgroundColor: '#12151b',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  win.setMenuBarVisibility(false);
  win.maximize();                       // да се виждат всички компютри и полета
  page();
}

// -admin работи само на един компютър. Своя го познава по machine.json; непознат компютър пита сървъра (shared/guard.cjs), който помни
// къде е администраторът. Който има паролата на моста в .env, е собственикът: така програмата се мести на нов компютър.
const LOG = () => path.join(app.getPath('userData'), 'opiti-kradba.log'), note = (kind, info) => { try { fs.appendFileSync(LOG(), new Date().toISOString() + ' ' + kind + ' ' + JSON.stringify(info) + '\n'); } catch {} };
const HUB = (!app.isPackaged && process.env.PL_RELAY) || G.RELAY;
async function machineCheck() {
  const MACH = path.join(app.getPath('userData'), 'machine.json'), live = G.machine();
  let saved = null; try { saved = JSON.parse(fs.readFileSync(MACH, 'utf8')); } catch {}
  const keep = () => { try { fs.writeFileSync(MACH, JSON.stringify({ ...live, firstAt: (saved && saved.firstAt) || new Date().toISOString() })); } catch {} return true; };
  if (saved && G.same(saved, live)) return true;
  if (ENV.read(SECRETS, ENV.BRIDGE)) return keep();
  if (!app.isPackaged && !process.env.PL_RELAY) return keep();                 // пускане от кода при разработка
  const r = await G.askHub(HUB, { what: 'admin', ...live });
  if (r && r.result !== 'foreign') { r.close(); return keep(); }
  if (!r && !saved) { const stay = () => {}; app.on('window-all-closed', stay); await require('../shared/ask.cjs').say(require('../shared/texts.cjs').all(() => app.getName()), ['noNet']); app.exit(0); return false; }
  note('admin-foreign', live);
  const stay = () => {}; app.on('window-all-closed', stay);
  const text = await require('../shared/ask.cjs').ask('blocked', () => true); if (text && r) await r.contact(text);
  app.exit(0); return false;
}

app.whenReady().then(async () => {
  if (!await machineCheck()) return;
  access = new Access(SECRETS, path.join(app.getPath('userData'), 'access.json'));
  const sitePics = new (require('./site-pics.cjs').SitePics)({ file: path.join(app.getPath('userData'), 'site-pics.json') }); sitePics.fresh();
  server = new LockServer({
    store: loadStore(), saveStore, media, shots, lessons: false, places: true, signKey: () => ENV.read(SECRETS, ENV.SIGN), runKey: () => ENV.read(SECRETS, ENV.RUN), siteAuth: () => { const p = ENV.read(SECRETS, 'APK_GATE_PASS'); return p ? Buffer.from((ENV.read(SECRETS, 'APK_GATE_USER') || 'pupikes') + ':' + p).toString('base64') : ''; },
    onChange: (kind, data) => {
      if (kind === 'list') pushList();
      else if (kind === 'error' && win) win.webContents.send('server-error', data);
    },
  });
  server.sitePics = sitePics;
  // Примерен урок на този компютър: Install-n-Learn се пуска чак при първия такъв урок; ако я няма, се тегля сама.
  server.onOwnLesson = (m, demo) => {
    if (!own) { if (!demo) return; own = require('../client/learn.cjs')({ home: false, own: true, code: 'ADMIN', send: (x) => { if (x.type === 'lang') server.ownLang(x); return true; }, log: (t) => console.log(t), tell: () => {}, onResult: () => {} }); own.online(true); }
    own.onMsg(m); if (demo && m.type === 'course-data') own.wake();
  };
  if (server.runs.key()) try { require('./own-run.cjs')({ server, dir: app.getPath('userData'), version: app.getVersion() }); } catch (e) { console.error('№1, команди:', e.message); }      // бутоните на №1
  { const C = require('../shared/corrections.cjs'), dir = app.getPath('userData'); server.corrections = (l) => C.apply(l, C.load(dir)); }
  if (server.runs.key()) try { work = new (require('./work.cjs').Work)({ server, root: path.join(path.dirname(SECRETS), '../..'), log: (t) => console.error(t) }); } catch (e) { console.error('задачи за ИИ:', e.message); }
  if (server.runs.key()) try { pcFiles = new (require('./files.cjs').Files)({ server, dir: path.join(app.getPath('userData'), 'faylove'), base: ['X:\\II-temp', 'D:\\Pupikes-AI'].find((d) => fs.existsSync(d)) || '', diskOf: (c) => (work ? work.disk(c) : c.aiDisk || 'D:'), log: (t) => console.error(t) }); } catch (e) { console.error('файлове:', e.message); }
  try { server.start(PORT); } catch (e) { /* грешката идва и през onChange */ }
  announce({ computers: () => server.store.computers, onError: (e) => console.error('мрежа:', e.message) });   // клиентите сами намират този компютър
  phones = new PH.Phones({ file: path.join(app.getPath('userData'), 'phones.json'), url: HUB, access, log: (t) => console.error(t), call: (c, q, who) => (c === 'ask' || c === 'cmd' ? run(q, who.role) : answer(c, q, who)) });
  net = cloud(server, { fp: G.machine(), onPhone: (ws, hello) => phones.take(ws, hello), onEvent: (ev) => server.hubEvent(ev), password: () => ENV.read(SECRETS, ENV.BRIDGE), url: (!app.isPackaged && process.env.PL_RELAY) || undefined, onState: (s) => { if (access.role && win && !win.isDestroyed()) win.webContents.send('net', s); } });   // домашните компютри през интернет
  createWin();
  backup = new Backup({ dir: app.getPath('userData'), flush: () => files.save(server.store), sign: () => ENV.read(SECRETS, ENV.SIGN), prefer: path.parse(path.resolve(SECRETS)).root.slice(0, 2), root: (!app.isPackaged && process.env.PL_BACKUP) || null,
    online: () => server.officeOnline(), send: (code, m) => { if (!server.officeOnline().some((x) => x.code === code)) return false; server._send(code, m); return true; } });
  server.onBackup = (code, m) => backup.onMsg(code, m);
  // Непознат компютър (office извън мрежата, чужд админ, повторна home-инсталация): записваме следите и те известяваме по имейл.
  // Писмото за случилото се през интернет го праща сървърът; ако не е успял (ev.mailed = false) или е в нашата мрежа — ние.
  server.onIntrusion = (kind, info, ev) => { note(kind, info); if (ev && ev.mailed) return;
    net.mail(kind, info).then((ok) => ok || require('../shared/notify-mail.cjs').intrusion(SECRETS, kind, info).then((r) => { if (!r.ok) note('писмото не тръгна', { why: r.reason || r.status }); })).catch(() => {});
  };
  const copy = () => backup.tick().catch((e) => console.error('копие:', e.message)); setTimeout(copy, 60000); setInterval(copy, 600000);
  const sync = link(server, path.join(app.getPath('appData'), 'Pupikes-Install-n-Learn', 'learn.json'));
  sync(); setInterval(sync, 10000);
});
app.on('window-all-closed', () => app.quit());
