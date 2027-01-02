// Version: 1.0252
// Pupikes-Organizer — прозорец за подреждане на еднакви и подобни файлове. Първо показва, после мести.
'use strict';
process.env.TZ = 'Asia/Bishkek';      // часовете навсякъде са по Бишкек, каквото и да показва часовникът на Windows
const { app, BrowserWindow, Menu, ipcMain, dialog, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const E = require('./engine.cjs');

// Отпечатък на картинка: форма (dHash 16×16) + цвят (4×4). Намалено копие или друго качество дава почти същото,
// а две различни емблеми с еднакъв контур се различават по цвета и детайла.
function imageHash(file) {
  try {
    if (fs.statSync(file).size > 80 << 20) return null;
    const img = nativeImage.createFromPath(file); if (img.isEmpty()) return null;
    const px = (width, height) => { const b = img.resize({ width, height, quality: 'best' }).toBitmap(); return b.length >= width * height * 4 ? b : null; };
    const b = px(17, 16), c = px(4, 4); if (!b || !c) return null;
    const g = (x, y) => { const i = (y * 17 + x) * 4; return b[i] * 0.114 + b[i + 1] * 0.587 + b[i + 2] * 0.299; };
    const shape = [0, 0, 0, 0, 0, 0, 0, 0]; let on = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g(x, y) > g(x + 1, y) + 2) { shape[y >> 1] |= 1 << ((y & 1) * 16 + x); on++; }
    if (on < 8) return null;                             // почти едноцветна картинка прилича на всичко → не се сравнява
    return { shape, color: [...c].filter((_v, i) => i % 4 < 3), ratio: img.getAspectRatio() };
  } catch { return null; }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let win = null, job = null, found = null;
  require('./pupikes-updater/pupikes-updater.cjs').start({ id: 'pupikes-organizer', busy: () => !!job || !!found });
  const journals = () => path.join(app.getPath('userData'), 'moves');
  const last = () => { try { const l = fs.readdirSync(journals()).filter((f) => f.endsWith('.jsonl')).sort(); return l.length ? path.join(journals(), l.at(-1)) : null; } catch { return null; } };
  const progress = (step, n, total) => { if (win && !win.isDestroyed()) win.webContents.send('progress', { step, n, total }); };
  const run = async (fn) => { if (job) return { error: 'busy' }; job = { stop: false }; try { return await fn(job); } catch (e) { return { error: e.message }; } finally { job = null; } };
  // Папки, в които местенето чупи Windows или програмите
  const forbidden = () => [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, app.getPath('appData')].filter(Boolean);

  ipcMain.handle('pick', async (_e, many) => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', ...(many ? ['multiSelections'] : ['createDirectory'])] }); return r.canceled ? [] : r.filePaths; });
  ipcMain.handle('scan', (_e, { dirs, out, mode }) => run(async (j) => {
    found = null;
    if (!dirs.length || !out) return { error: 'choose' };
    if (dirs.some((d) => path.parse(path.resolve(d)).root.toLowerCase() === path.resolve(d).toLowerCase() || forbidden().some((f) => E.inside(d, f) || E.inside(f, d)))) return { error: 'system' };
    if (dirs.some((d) => E.inside(d, out))) return { error: 'same' };
    const r = await E.scan({ dirs, out, mode: mode === 'similar' ? 'similar' : 'exact', imageHash, progress, stop: () => j.stop });
    if (!r) return { stopped: true };
    found = r.groups.length ? r.groups : null;
    return { scanned: r.scanned, total: r.groups.length, files: r.groups.flat().length, groups: r.groups.slice(0, 300) };
  }));
  ipcMain.on('stop', () => { if (job) job.stop = true; });
  // Местят се само групите от последния преглед; прозорецът праща номерата им, не пътища.
  ipcMain.handle('move', (_e, skip) => run(async () => {
    if (!found) return { error: 'choose' };
    const no = new Set(skip || []), moves = found.filter((_g, i) => !no.has(i)).flat(); found = null;
    return E.apply(moves, path.join(journals(), new Date().toISOString().replace(/[:.]/g, '-') + '.jsonl'), progress);
  }));
  ipcMain.handle('can-undo', () => !!last());
  ipcMain.handle('undo', () => run(async () => { const f = last(); found = null; return f ? E.undo(f, progress) : { done: 0, errors: [] }; }));
  ipcMain.on('show', (_e, p) => { if (typeof p === 'string' && fs.existsSync(p)) shell.showItemInFolder(p); });

  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 900, height: 760, minWidth: 420, minHeight: 480, title: 'Pupikes-Organizer', backgroundColor: '#f7f1e8', icon: path.join(__dirname, 'icon.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, 'index.html'));
  });
  app.on('window-all-closed', () => app.quit());
}
