// Version: 1.0253
// Pupikes-Manager — страница с бутони за останалите програми Pupikes.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const A = require('./apps.cjs');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null; const busy = new Set();
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-manager', offers: ['pupikes-tools'], manages: A.APPS.map((a) => a.id), busy: () => busy.size > 0 });
  // apps.json: exe = откъде е пусната последно, done = веднъж е инсталирана от нас (ако после я махнеш, не я връщаме насила)
  const memoFile = () => path.join(app.getPath('userData'), 'apps.json');
  const memo = () => { try { return Object.assign({ exe: {}, done: {} }, JSON.parse(fs.readFileSync(memoFile(), 'utf8'))); } catch { return { exe: {}, done: {} }; } };
  const remember = (k, id, v) => { const m = memo(); m[k][id] = v; fs.writeFileSync(memoFile(), JSON.stringify(m, null, 1)); };
  const dirs = () => [process.env.PORTABLE_EXECUTABLE_DIR, app.getPath('desktop'), app.getPath('downloads')].filter(Boolean);
  const find = () => A.locate({ dirs: dirs(), memo: memo().exe });
  const tell = (id, o) => { if (win && !win.isDestroyed()) win.webContents.send('app-state', Object.assign({ id }, o)); };
  const note = (a, o) => { try { fs.appendFileSync(path.join(app.getPath('userData'), 'install-errors.log'), `${new Date().toISOString()} ${a.name} ${o.why} ${o.detail} опити ${o.tries} Manager ${o.version}\r\n`); } catch {} };
  const code = (e) => (e.code === 'install' ? e.code : 'launch');
  // по една наведнъж: инсталаторите и диска не се бият, а бутонът само изчаква реда си
  let line = Promise.resolve();
  const setup = (a) => {
    busy.add(a.id); tell(a.id, { step: 'wait' });
    const job = line.then(async () => {
      const f = (await find())[a.id]; if (f.installed) return f.exe;
      tell(a.id, { step: 'install' });
      return A.install(a, path.join(process.resourcesPath, 'bundle'));
    }).then((exe) => { remember('done', a.id, true); tell(a.id, { step: 'done' }); return exe; }, (e) => { const o = { step: 'error', error: code(e), why: e.why, detail: e.detail, tries: e.tries, version: app.getVersion() }; note(a, o); tell(a.id, o); throw e; }).finally(() => busy.delete(a.id));
    line = job.catch(() => {});
    return job;
  };
  const isNewer = require('./pupikes-updater/pupikes-updater.cjs').isNewer;
  const UP = require('./update.cjs')({ apps: A, find, newer: isNewer, dir: path.join(app.getPath('userData'), 'app-updates'),
    auth: () => { try { return 'Basic ' + fs.readFileSync(path.join(__dirname, 'pupikes-updater', 'update-auth.txt'), 'utf8').trim(); } catch { return ''; } },
    onState: (id, s) => { if (win && !win.isDestroyed()) win.webContents.send('app-update', Object.assign({ id }, s)); } });
  ipcMain.handle('update-app', async (_e, id, what) => {
    const a = A.APPS.find((x) => x.id === id); if (!a) return;
    if (what !== 'install') return UP.check(a);
    if (busy.has(id)) return;
    busy.add(id); const job = line.then(() => UP.update(a)).finally(() => busy.delete(id)); line = job.catch(() => {}); await job;
  });
  // Инсталаторът на Manager слага всичките без клубните (те са по избор, с бутона); тук се слагат само при portable или ако нещо е прекъснало инсталацията.
  const installAll = async () => {
    const f = await find(), d = memo().done;
    for (const a of A.here(app.getPath('appData'))) { if (a.pick) continue; if (f[a.id].installed) { if (!d[a.id]) remember('done', a.id, true); } else if (!d[a.id] && !busy.has(a.id)) setup(a).catch(() => {}); }
  };

  const bag = () => path.join(process.resourcesPath, 'bundle');
  ipcMain.handle('versions', async () => { const f = await find(); return Object.assign(A.versions(f, bag()), { installed: A.APPS.filter((a) => f[a.id].installed).map((a) => a.id) }); });
  ipcMain.handle('apps', async () => {
    const f = await find(), v = A.versions(f, bag());
    if (app.isPackaged && process.env.PUPIKES_NO_AUTOINSTALL !== '1') installAll();
    return { lang: app.getLocale(), version: app.getVersion(), apps: A.here(app.getPath('appData')).map((a) => ({ id: a.id, name: a.name, icon: a.icon, pick: a.pick, version: v[a.id], ready: !!f[a.id].exe, installed: f[a.id].installed })) };
  });
  ipcMain.handle('open-app', async (_e, id) => {
    const a = A.APPS.find((x) => x.id === id);
    if (!a || busy.has(id)) return { ok: false, error: 'busy' };
    try {
      const f = await find(); if (A.rival(a, f)) return { ok: false, error: 'other' };
      const exe = f[id].exe || await setup(a);
      await A.launch(exe); remember('exe', id, exe);
      return { ok: true };
    } catch (e) { return { ok: false, error: code(e) }; }
  });

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 760, height: 640, minWidth: 340, minHeight: 420, title: 'Pupikes-Manager', backgroundColor: '#f7f1e8', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true } });
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
