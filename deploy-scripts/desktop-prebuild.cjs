#!/usr/bin/env node
// Version: 1.0252
// ПРЕДИ билд на компютърно приложение: node desktop-prebuild.cjs <папка> <подпапка за ъпдейтъра> [--gated]
//   1) копира общия ъпдейтър (app-shared/auto-update) в приложението;
//   2) вдига версията в package.json (1.0.0 → 1.0.1) САМО ако кодът е променен след последния билд —
//      иначе всеки билд би се обявявал за „нова версия". Отпечатъкът стои в <папка>/.build-hash (в git).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [dir, sub] = process.argv.slice(2);
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'app-shared', 'auto-update');
const APP = path.resolve(ROOT, dir), to = path.join(APP, sub);
fs.mkdirSync(to, { recursive: true });
for (const f of ['desktop/pupikes-updater.cjs', 'desktop/pupikes-updater-preload.cjs', 'desktop/app-get.cjs', 'desktop/app-get-preload.cjs', 'update-ui.js', 'app-get-ui.js']) fs.copyFileSync(path.join(SRC, f), path.join(to, path.basename(f)));

// ясният край на инсталирането — само за програмите, които го ползват
if (['package.json', 'build/installer.nsh'].some((f) => { try { return fs.readFileSync(path.join(APP, f), 'utf8').includes('setup.nsh'); } catch { return false; } })) fs.copyFileSync(path.join(ROOT, 'app-shared/installer/setup.nsh'), path.join(to, 'setup.nsh'));

// уеб страницата на SendTo ползва същите бутони и извън програмата
if (fs.existsSync(path.join(APP, 'web/app-get.js'))) fs.copyFileSync(path.join(SRC, 'app-get-ui.js'), path.join(APP, 'web/app-get.js'));

// допълнителната парола за компютрите на клуба (Desk, SendTo): общите файлове + само отпечатъкът ѝ от .env
if (fs.existsSync(path.join(APP, 'electron/club-guard.cjs'))) {
  const G = path.join(ROOT, 'app-shared/club-guard'); fs.copyFileSync(path.join(G, 'club-guard.cjs'), path.join(APP, 'electron/club-guard.cjs'));
  for (const d of ['renderer', 'web']) if (fs.existsSync(path.join(APP, d, 'index.html'))) fs.copyFileSync(path.join(G, 'club-guard-ui.js'), path.join(APP, d, 'club-guard-ui.js'));
  let env = ''; try { env = fs.readFileSync(path.join(ROOT, 'private/configs/.env'), 'utf8'); } catch {}
  const pass = ((env.match(/^CLUB_GUARD_PASS=(.*)$/m) || [])[1] || '').trim();
  if (!pass) { console.error('  ✗ няма CLUB_GUARD_PASS в .env — програмата не се прави без допълнителната парола на клуба'); process.exit(1); }
  fs.writeFileSync(path.join(APP, 'electron/club-guard.json'), JSON.stringify({ hash: require(path.join(G, 'club-guard.cjs')).hashOf(pass) }) + '\n');
}

const authFile = path.join(to, 'update-auth.txt');
fs.rmSync(authFile, { force: true });
if (process.argv.includes('--gated')) {          // файлът на сайта е зад парола
  let env = ''; try { env = fs.readFileSync(path.join(ROOT, 'private/configs/.env'), 'utf8'); } catch {}
  const get = (k) => ((env.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1] || '').trim();
  if (get('APK_GATE_PASS')) fs.writeFileSync(authFile, Buffer.from((get('APK_GATE_USER') || 'pupikes') + ':' + get('APK_GATE_PASS')).toString('base64'));
  else console.log('  ! няма APK_GATE_PASS в .env — приложението няма да може да си тегли новите версии');
}

const SKIP = new Set(['node_modules', 'release', 'bundle', 'bundle.nsh', 'dist', 'dist-exe', 'android', 'server', 'relay', 'lesson-pics', 'lessons-full', 'test', 'docs', 'server-ai', 'package-lock.json', '.build-hash', 'build-info.js', 'update-auth.txt', 'capacitor.config.json', 'url.json',
  'service-b64.txt', 'PupikesDeskService.exe']);   // услугата на Desk се прекомпилира при всеки билд; брои се изходният ѝ код
const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'app-shared/win-name/after-pack.cjs')));      // името в .exe
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (SKIP.has(e.name) || /\.(md|log)$/i.test(e.name)) continue;
    const f = path.join(d, e.name);
    if (e.isDirectory()) { walk(f); continue; }
    let b = fs.readFileSync(f);
    if (e.name === 'package.json') b = Buffer.from(b.toString('utf8').replace(/"version":\s*"[^"]*"/, ''));
    if (!b.includes(0)) b = Buffer.from(b.toString('utf8').replace(/\r\n/g, '\n'));   // CRLF/LF не е промяна
    h.update(path.relative(APP, f).replace(/\\/g, '/')).update(b);
  }
})(APP);
const now = h.digest('hex'), mark = path.join(APP, '.build-hash'), pj = path.join(APP, 'package.json');
let was = ''; try { was = fs.readFileSync(mark, 'utf8').trim(); } catch {}
let s = fs.readFileSync(pj, 'utf8'), v = JSON.parse(s).version;
if (was !== now) {
  const p = v.split('.'); p[2] = String(Number(p[2] || 0) + 1);
  s = s.replace(/("version":\s*")[^"]*"/, (_m, a) => a + p.join('.') + '"');
  fs.writeFileSync(pj, s); fs.writeFileSync(mark, now + '\n');
  console.log('  ✓ версия ' + v + ' → ' + p.join('.'));
} else console.log('  = версия ' + v + ' (кодът не е променян)');
