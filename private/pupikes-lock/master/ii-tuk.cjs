// Version: 1.0253
/* Докъде е стигнал ИИ на компютъра на администратора (меню 100, deploy-scripts/ii-uroci.mjs). Само чете: намира работещата програма и
   папката ѝ и гледа файловете в нея; нищо не пуска и не спира. Състоянието се обновява най-много веднъж на половин минута. */
'use strict';
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ASK = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name=\'node.exe\'" | ForEach-Object { $_.CommandLine }';
const running = () => new Promise((ok) => execFile(PS, ['-NoProfile', '-NonInteractive', '-Command', ASK], { windowsHide: true, timeout: 15000, encoding: 'utf8' }, (e, o) => ok(e ? null : String(o).split(/\r?\n/).filter(Boolean))));
const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } }, at = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const ID = /^[a-z]\w*-(w\d+-)?\d+(-sat|-sun)?$/;
/** lines: командите на работещите node; null, ако ИИ не е пуснат. */
function parse(lines) {
  const main = (lines || []).map((l) => /ii-uroci\.mjs"?\s+(?:"([^"]+)"|(\S+))(.*)$/.exec(l)).filter((m) => m && !/--check/.test(m[3]) && !String(m[1] || m[2]).startsWith('--')); if (!main.length) return null;
  const l = lines.find((x) => /(expand-lessons|gather-lessons|prevod-ii)\.mjs/.test(x) && !/--check/.test(x) && /--only/.test(x)) || lines.find((x) => /(expand-lessons|gather-lessons|prevod-ii)\.mjs/.test(x) && !/--check/.test(x)) || '', only = (/--only\s+(\S+)/.exec(l) || [])[1];
  return { dir: main[0][1] || main[0][2], step: /prevod-ii/.test(l) ? 'tr' : /expand-lessons/.test(l) ? 'long' : 'write', only: only && ID.test(only) ? only : '' };
}
function look(p, now = Date.now()) {
  const copy = path.join(p.dir, 'uroci-kopie'), day = new Date(now).setHours(0, 0, 0, 0), all = [];
  for (const c of dirs(copy)) if (c.isDirectory() && !/^(\.|pics$)/.test(c.name)) for (const f of dirs(path.join(copy, c.name))) { const id = f.name.slice(0, -5); if (f.name.endsWith('.json') && ID.test(id)) all.push({ id, at: at(path.join(copy, c.name, f.name)), f: path.join(copy, c.name, f.name) }); }
  all.sort((a, b) => b.at - a.at); const part = dirs(path.join(copy, '.pisane')).filter((f) => f.name.endsWith('.json') && ID.test(f.name.slice(0, -5))).map((f) => ({ id: f.name.slice(0, -5), f: path.join(copy, '.pisane', f.name) })).sort((a, b) => at(b.f) - at(a.f))[0];
  const o = { on: true, dir: p.dir, step: p.step, now: '', page: 0, pages: 0 };
  if (p.only) { const x = all.find((y) => y.id === p.only), s = x && ((json(x.f) || {}).slides || []); o.now = p.only; o.step = 'long'; if (s) { o.pages = s.length; o.page = s.filter((q) => (q.blocks || []).some((b) => b.more === 2)).length; } }
  else if (p.step === 'write' && part) { const s = json(part.f) || {}; o.now = part.id; o.page = (s.slides || []).length; o.pages = (s.pages || []).length || 14; }
  else if (p.step === 'write') { let best = null; for (const c of dirs(p.dir)) if (c.isDirectory() && c.name !== 'uroci-kopie') for (const l of dirs(path.join(p.dir, c.name))) if (l.isDirectory() && ID.test(l.name)) { const t = at(path.join(p.dir, c.name, l.name)); if (!best || t > best.t) best = { t, id: l.name }; } if (best && !all.some((x) => x.id === best.id)) { o.now = best.id; o.step = 'gather'; } }
  const done = all.filter((x) => x.id !== o.now); o.today = done.filter((x) => x.at >= day).length; if (done[0]) o.last = { id: done[0].id, at: done[0].at }; return o;
}
module.exports = ({ ask = running, wait = 30000, title = () => '' } = {}) => {
  let said = null, when = 0, busy = false;
  return { parse, look, view() { if (!busy && Date.now() - when > wait) { busy = true; ask().then((l) => { if (l) { const p = parse(l); said = p ? look(p) : { on: false }; if (said.now) said.title = title(said.now); if (said.last) said.last.title = title(said.last.id); } }).catch(() => {}).finally(() => { busy = false; when = Date.now(); }); } return said; } };
};
