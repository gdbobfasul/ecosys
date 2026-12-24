// Version: 1.0252
// Pupikes-AI — прозорец с избор: Claude Code или изкуствен интелект без ограничения, и разговор с него.
'use strict';
const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const E = require('./engine.cjs');

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null, job = null, talk = null, pc = null;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-ai', busy: () => !!job || !!talk });
  const send = (ch, x) => { if (win && !win.isDestroyed()) win.webContents.send(ch, x); };
  const known = (id) => E.MODELS.some((m) => m.id === id);

  ipcMain.handle('info', async () => {
    pc = await E.probe();
    const exe = await E.findOllama(); if (exe && !(await E.alive())) await E.start(exe, await E.userVar('OLLAMA_MODELS')).catch(() => {});
    const have = exe ? await E.models() : [], best = E.recommend(pc), own = await E.userVar('OLLAMA_MODELS');
    return { lang: app.getLocale(), claude: !!E.findClaude(), gpu: pc.gpu, vram: Math.round(pc.vram), ram: Math.round(pc.ram), best: best.id, fixed: !!own || have.length > 0,
      have: have.filter(known), disks: pc.disks.map((d) => ({ drive: d.drive, free: Math.floor(d.freeGB) })),
      models: E.MODELS.map((m) => ({ id: m.id, name: m.name, gb: m.gb, drive: E.pickDrive(pc, m, !exe) })) };
  });
  ipcMain.handle('install', async (_e, o) => {
    if (job) return { error: 'busy' };
    job = new AbortController(); let was = '';
    const step = (name, p, a, b) => { const k = name + Math.floor((p || 0) * 10); if (k !== was) { was = k; send('step', { name, p, a, b }); } };
    try {
      pc = await E.probe();
      if (o.what === 'claude') await E.installClaude({ step, pc });
      else await E.installLocal({ model: String(o.model), drive: String(o.drive), pc, step, signal: job.signal });
      return { ok: true };
    } catch (e) { return { error: e.code || 'setup', detail: String(e.message || '').slice(0, 400) }; } finally { job = null; }
  });
  ipcMain.on('stop', () => { if (job) job.abort(); });
  ipcMain.handle('open-claude', async () => {
    const exe = E.findClaude(); if (!exe) return false;
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: app.getPath('documents') });
    if (!r.canceled) E.openConsole(exe, [], r.filePaths[0].replace(/\\$/, '\\\\'));
    return true;
  });
  ipcMain.handle('chat', async (_e, { model, messages }) => {
    if (talk || !known(model)) return { error: 'busy' };
    talk = new AbortController();
    try {
      const exe = await E.findOllama(); if (exe) await E.start(exe, await E.userVar('OLLAMA_MODELS'));
      await E.chat({ model, messages: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content) })), signal: talk.signal, onText: (t) => send('text', t) });
      return { ok: true };
    } catch (e) { return talk.signal.aborted ? { ok: true } : { error: 'run', detail: String(e.message || '').slice(0, 400) }; } finally { talk = null; }
  });
  ipcMain.on('stop-chat', () => { if (talk) talk.abort(); });

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 860, height: 760, minWidth: 380, minHeight: 480, title: 'Pupikes-AI', backgroundColor: '#f7f1e8', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true } });
    win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
