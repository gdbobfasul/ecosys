#!/usr/bin/env node
// Version: 1.0253
// built.mjs — помни от какъв код е направено всяко приложение, за да се прави наново само промененото (точка 7).
//   node deploy-scripts/built.mjs same <ключ…>   пише ключовете без промяна (по един на ред); код 0 = всички са такива
//   node deploy-scripts/built.mjs done <ключ…>   приложението е направено → записва отпечатъка и готовите файлове
//   node deploy-scripts/built.mjs seed <ключ…>   записва вече готово приложение, ако никой негов файл не е по-нов от него
//   node deploy-scripts/built.mjs why  <ключ>    кои файлове влизат в отпечатъка
// Отпечатък = sha256 от всички файлове, от които се прави приложението. Смени ли се и една буква, е друг.
// Прескача се само при KCY_ONLY_CHANGED=1 (слага го build-all-clients.sh). Подаването в магазините прави APK винаги
// наново: там номерът на версията трябва да расте. KCY_REBUILD=1 = прави всичко наново.
// Ключове: store:<ап>:<магазин> · app:<папка>:<само exe|apk|празно> · app:club (-admin) · app:club-clients · app:club-portable · app:manager-phone · app:dom:<…> · exe:<програма>
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.KCY_BUILT_DIR || path.join(ROOT, 'private/bug-bot/built');
const UPD = 'app-shared/auto-update/', DS = 'deploy-scripts/', DP = 'desktop/pupikes-apps/';
const UI = [UPD + 'update-ui.js', UPD + 'app-get-ui.js'];
const PHONE = [UPD + 'android', ...UI, DS + 'inject-updater.mjs', DS + 'inject-signing.mjs'];
const PC = [UPD + 'desktop', 'app-shared/installer', 'app-shared/win-name/after-pack.cjs', ...UI, DS + 'desktop-prebuild.cjs', DS + 'publish-desktop.cjs'];
const APK = ['app-shared/android-apk', ...PHONE];
const exe = (n) => ['apk/' + n + '-Setup.exe', 'apk/' + n + '-portable.exe'];
const name = (d) => JSON.parse(fs.readFileSync(path.join(ROOT, d, 'package.json'), 'utf8')).build.productName;
const envFile = () => { try { return fs.readFileSync(path.join(ROOT, 'private/configs/.env'), 'utf8'); } catch { return ''; } };
const envs = (re) => envFile().split(/\r?\n/).filter((l) => re.test(l)).join('\n');
const GATE = /^APK_GATE_(USER|PASS)=/, GUARD = /^CLUB_GUARD_PASS=/;

// Файловете на клуба, които Install-n-Learn взима: списъкът се чете оттам, където се копират (desktop/pupikes-apps/build.cjs)
const LEARN = (/'install-n-learn'\(\)[\s\S]*?for \(const f of \[([^\]]+)\]/.exec(fs.readFileSync(path.join(ROOT, DP + 'build.cjs'), 'utf8')) || ['', ''])[1].match(/'[^']+'/g).map((x) => 'private/pupikes-lock/' + x.slice(1, -1));

// ключ → { in: от какво се прави, out: готовите файлове, text: настройки извън файловете }
function spec(key) {
  const [kind, id, x = ''] = key.split(':');
  if (kind === 'store') {
    const slug = execFileSync(process.execPath, [DS + 'apk-slug.mjs', id], { cwd: ROOT, encoding: 'utf8' }).trim() || id;
    const s = {
      in: [x + '/' + id, 'huawei/' + id + '/publish/monetization.json', x + '/' + id + '/publish/monetization.json', 'app-shared/promo-catalog.json', ...PHONE,
        ...['build-mobile-apps.sh', 'gen-app-icons.mjs', 'set-service-domain.mjs', 'inject-rustore-ru-default.mjs', 'neutralize-store-gate.mjs'].map((f) => DS + f)],
      out: ['release', 'site'].map((d) => `apk/${x}/${d}/${slug}-${x}-release.apk`),
      text: 'domain ' + JSON.parse(fs.readFileSync(path.join(ROOT, 'public/shared/services.json'), 'utf8')).domain
    };
    if (process.env.KCY_BUILD_VARIANT === 'both') s.out.push(`apk/${x}/debug/${id}-${x}-debug.apk`);
    if (id === 'houselookbook') s.in.push('public/House-Look-Book');
    if (id === 'selflearning-friend') { s.in.push('desktop/selflearning-friend', ...PC); s.need = ['apk/selflearning-friend-desktop-portable.exe']; s.text += envs(/^SELFLEARNING_|^APK_GATE_/); }
    return s;
  }
  const pick = (apk, pc) => (x === 'exe' ? pc : x === 'apk' ? apk : [...apk, ...pc]);
  // -admin носи всичко; в -office и -home няма нищо от master/ и phone/ → промяна само в -admin не ги прави стари (и точка 113 не пита излишно)
  if (key === 'app:club') return { in: ['private/pupikes-lock', ...PC], out: ['private/pupikes-lock/release/Pupikes-Club-Manager-admin-Setup.exe'] };
  if (key === 'app:club-clients') return { in: ['private/pupikes-lock', ...PC], skip: /^private\/pupikes-lock\/(master|phone)\//, out: ['office', 'home'].map((v) => `apk/Pupikes-Club-Client-${v}-Setup.exe`) };
  if (key === 'app:club-portable') return { in: ['private/pupikes-lock', ...PC], out: ['office', 'home'].map((v) => `private/pupikes-lock/release/Pupikes-Club-Client-${v}-portable.exe`) };   // само в точка 7, не се качват
  if (key === 'app:manager-phone') return { in: [DP + 'manager-phone', DP + 'manager', 'private/pupikes-sendto', 'private/pupikes-desk', 'rustore/authenticator', 'rustore/chat', ...APK, ...PC], out: ['apk/other/site/Pupikes-Manager-android-release.apk'] };
  if (kind === 'app' && id === 'dom') return { in: ['private/pupikes-dom/apps', 'private/pupikes-dom/apps/google-services.json', ...pick(PHONE, PC)], text: 'domain ' + (process.env.PUPIKES_DOM_DOMAIN || 'take.offbitch.com') + envs(GATE),
    out: pick(['admin', 'center', 'moderator', 'owner', 'tech'].map((r) => `apk/other/site/Pupikes-Dom-${r}-release.apk`), exe('Pupikes-Dom-Center')) };
  if (kind === 'app') { const n = { 'private/pupikes-sendto': 'PupikesSendTo', 'private/pupikes-desk': 'Pupikes-Desk' }[id]; if (n) return { in: [id, 'app-shared/club-guard', ...pick(APK, PC)], text: envs(GUARD), out: pick([`apk/other/site/${n}-android-release.apk`], exe(n === 'PupikesSendTo' ? 'Pupikes-SendTo' : n)) }; }
  if (kind === 'exe') {
    const all = ['accounting', 'ai', 'authenticator', 'chat', 'install-n-learn', 'organizer'], more = {
      accounting: ['corrections.cjs', 'env-file.cjs'].map((f) => 'private/pupikes-lock/shared/' + f),
      authenticator: ['rustore/authenticator'], tools: ['rustore/services-toolkit'], 'install-n-learn': [...LEARN, 'private/migrate-bot/app-install.mjs'],
      manager: [...all.map((n) => DP + n), 'private/pupikes-lock', 'private/pupikes-desk', 'private/pupikes-sendto', 'app-shared/club-guard', 'rustore/authenticator', 'private/migrate-bot/app-install.mjs']
    };
    if (fs.existsSync(path.join(ROOT, DP + id, 'package.json'))) {
      const n = name(DP + id), only = ['install-n-learn', 'manager', 'accounting'].includes(id);   // на сайта само Setup; portable е отделен ключ exe:<програма>:portable
      return { skip: id === 'manager' ? /^private\/pupikes-lock\/(phone\/|master\/(?!(server|commands)\.cjs$|renderer\/(app|i18n)\.js$|renderer\/style\.css$))/ : null, text: id === 'manager' ? envs(GUARD) : undefined, in: [DP + id, DP + 'build.cjs', DP + 'package.json', ...PC, ...(more[id] || [])], out: x === 'portable' ? [`private/pupikes-lock/release/${n}-portable.exe`] : only ? [`apk/${n}-Setup.exe`] : exe(n) };
    }
  }
  throw new Error('непознат ключ: ' + key);
}

// Не се броят: описания, снимки за магазина, тестове, сървърните части и файловете, които самият билд пише.
const SKIP = [/\.(md|log)$/i, /(^|\/)(app\.version|\.build-hash|build-info\.js|package-lock\.json|update-auth\.txt|service-b64\.txt|PupikesDeskService\.exe|\.gitignore)$/, /(^|\/)pupikes-updater\//,
  /^(rustore|huawei)\/[^/]+\/(publish\/(?!monetization\.json$)|store\/(?!icon\.svg$)|src\/(version|monetize)\.js$|src\/core\/server-presets\.js$)/,
  /^private\/pupikes-lock\/(relay|server-ai|docs|test|demo|lesson-pics|shared\/lessons-full)\//, /^private\/pupikes-(sendto|desk)\/(server|release)\//, /^private\/pupikes-sendto\/web\/app-get\.js$/,
  /^private\/pupikes-dom\/apps\/(capacitor\.config\.json|electron\/url\.json)$/, /\/auto-update\/.*\/?test\//, /^app-shared\/club-guard\/test\//];
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
function files({ in: list, skip }) {
  const own = list.filter((p) => fs.existsSync(path.join(ROOT, p)));
  const l = new Set(git('-co', '--exclude-standard', '--', ...own));
  for (const p of own) {   // тежките видеа и ключът за известия не са в git, а влизат в приложението
    if (/^(rustore|huawei)\/[^/]+$/.test(p) && fs.existsSync(path.join(ROOT, p, 'public/assets/animations'))) for (const f of git('-oi', '--exclude-standard', '--', p + '/public/assets/animations')) l.add(f);
    if (fs.statSync(path.join(ROOT, p)).isFile()) l.add(p);
  }
  return [...l].filter((f) => !SKIP.some((r) => r.test(f)) && !(skip && skip.test(f)) && fs.existsSync(path.join(ROOT, f))).sort();
}
const memo = new Map();
function sha(f) {
  if (memo.has(f)) return memo.get(f);
  let b = fs.readFileSync(path.join(ROOT, f));
  if (!b.includes(0)) {
    let s = b.toString('latin1').replace(/\r\n/g, '\n');   // CRLF/LF не е промяна
    if (/(^|\/)package\.json$/.test(f) && !/^(rustore|huawei)\//.test(f)) s = s.replace(/"version":\s*"[^"]*"/, '');   // вдига я самият билд
    b = Buffer.from(s, 'latin1');
  }
  const h = crypto.createHash('sha256').update(b).digest('hex'); memo.set(f, h); return h;
}
function print(s) {
  const h = crypto.createHash('sha256').update(s.text || '');
  for (const f of files(s)) h.update('\n' + f + ' ' + sha(f));
  return h.digest('hex');
}
const rec = (key) => path.join(DIR, key.replace(/[^\w.-]+/g, '_') + '.json');
const load = (key) => { try { return JSON.parse(fs.readFileSync(rec(key), 'utf8')); } catch { return {}; } };
const save = (key, j) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(rec(key), JSON.stringify({ key, ...j }, null, 1) + '\n'); };
const stat = (f) => { try { const s = fs.statSync(path.join(ROOT, f)); return { size: s.size, time: Math.round(s.mtimeMs) }; } catch { return null; } };
const outs = (s) => Object.fromEntries(s.out.map((f) => [f, stat(f)]));

const [cmd, ...keys] = process.argv.slice(2);
if (!['same', 'done', 'seed', 'why'].includes(cmd) || !keys.length) { console.error('употреба: built.mjs same|done|seed|why <ключ…>'); process.exit(2); }
let ok = true;
for (const key of keys) {
  try {
    const s = spec(key), j = load(key);
    if (cmd === 'why') { console.log(files(s).join('\n')); console.log('→ ' + s.out.join('\n→ ')); continue; }
    const now = cmd === 'done' ? '' : print(s), o = outs(s), whole = s.out.every((f) => o[f] && o[f].size > 0) && (s.need || []).every((f) => stat(f));   // need: общ за двата магазина → само да го има
    if (cmd === 'same') {
      const same = j.code === now && whole && s.out.every((f) => j.out?.[f]?.size === o[f].size && j.out[f].time === o[f].time);
      if (same && process.env.KCY_ONLY_CHANGED === '1' && process.env.KCY_REBUILD !== '1') { console.log(key); continue; }
      ok = false; save(key, { ...j, next: now, start: Date.now() });      // ще се прави; отпечатъкът е отпреди билда
    } else if (cmd === 'done') {
      // записва се само ако всичките файлове наистина са направени сега
      if (j.next && whole && s.out.every((f) => o[f].time >= j.start - 3000)) save(key, { code: j.next, out: o, at: new Date().toISOString() });
      else ok = false;
    } else {
      const oldest = whole ? Math.min(...s.out.map((f) => o[f].time)) : 0, late = files(s).filter((f) => fs.statSync(path.join(ROOT, f)).mtimeMs > oldest && !(process.env.SEED_OK || '').split(',').includes(f));
      if (whole && !late.length) save(key, { code: now, out: o, at: new Date(oldest).toISOString() });
      else { ok = false; console.log('  не: ' + key + (whole ? ' — по-нови: ' + late.slice(0, 4).join(', ') + (late.length > 4 ? ' +' + (late.length - 4) : '') : ' — липсва готов файл: ' + s.out.filter((f) => !o[f]).join(', '))); }
    }
  } catch (e) { ok = false; console.error('  ! отпечатък на ' + key + ': ' + e.message.split('\n')[0]); }   // при съмнение — прави се
}
process.exit(ok ? 0 : 1);
