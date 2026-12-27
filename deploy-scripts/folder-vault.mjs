// Version: 1.0252
// Шифровани архиви на папки, които не бива да се виждат в публичното хранилище. С една парола заключва и паролите (.env).
//   node deploy-scripts/folder-vault.mjs lock <папка> [<папка>…]     папка → zip → шифър → private/configs/vaults/<име>.vault.NNN
//   node deploy-scripts/folder-vault.mjs unlock <име> <нова папка>   архивът → нова папка (не презаписва съществуваща)
//   node deploy-scripts/folder-vault.mjs unlock-all                  всичко от заключването: паролите (.env) и папките (точка 102 в менюто)
//   node deploy-scripts/folder-vault.mjs check <име> [<име>…]        отварят ли се архивите
// Архивът не минава през диска незашифрован. scrypt + AES-256-GCM. Забравена парола = не се отваря.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = process.env.FOLDER_VAULT_DIR || path.join(HERE, '..', 'private', 'configs', 'vaults');
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), PART = 45 * 1024 * 1024, MAX = Number(process.env.FOLDER_VAULT_MAX) || 1024 ** 3, KDF = { N: 2 ** 19, r: 8, p: 1 };
class Stop extends Error {}
const stop = (m) => { throw new Stop(m); }, mb = (n) => (n / 1024 / 1024).toFixed(1) + ' MB';
const keyFrom = (pw, salt, k) => crypto.scryptSync(pw.normalize('NFC'), salt, 32, { N: k.N, r: k.r, p: k.p, maxmem: 1024 ** 3 });
const nameOf = (dir) => path.basename(path.resolve(dir)).replace(/[^\p{L}\p{N}._-]+/gu, '_');

let piped = null;
async function ask(label) {
  const inp = process.stdin;
  if (!inp.isTTY) { if (!piped) { let s = ''; for await (const c of inp) s += c; piped = s.split(/\r?\n/); } return piped.shift() || ''; }
  process.stdout.write(label); inp.setRawMode(true); inp.setEncoding('utf8'); inp.resume();
  return new Promise((resolve, reject) => {
    let pw = ''; const end = (f, v) => { inp.off('data', on); inp.setRawMode(false); inp.pause(); console.log(); f(v); };
    const on = (chunk) => { for (const ch of chunk) { if (ch === '\u0003') return end(reject, new Stop('Отказано')); if (ch === '\r' || ch === '\n') return end(resolve, pw); if (ch === '\u007f' || ch === '\b') pw = [...pw].slice(0, -1).join(''); else if (ch >= ' ') pw += ch; } };
    inp.on('data', on);
  });
}

// Обикновен въпрос с да/не (отговорът се вижда)
async function yes(label) {
  process.stdout.write(label); if (!process.stdin.isTTY) return /^(y|yes|д|да)$/i.test((await ask('')).trim());
  const { createInterface } = await import('node:readline/promises'), r = createInterface({ input: process.stdin }); const a = await r.question(''); r.close(); return /^(y|yes|д|да)$/i.test(a.trim());
}
async function unpack(name, pw, to) {
  const zip = path.resolve(to) + '.zip.tmp'; fs.mkdirSync(path.dirname(zip), { recursive: true });
  try { await open(DIR, name, pw, zip); fs.mkdirSync(to, { recursive: true }); const r = spawnSync(TAR, ['--options', 'hdrcharset=UTF-8', '-xf', zip, '-C', path.resolve(to)], { encoding: 'utf8', windowsHide: true }); if (r.status !== 0) stop('Разархивиране: ' + r.stderr); }
  finally { fs.rmSync(zip, { force: true }); }
}
// Всичко от lock наведнъж. Нищо съществуващо не се презаписва без въпрос; папките отиват до проекта, извън git.
async function unlockAll() {
  const conf = path.resolve(DIR, '..'), root = path.resolve(conf, '..', '..'), envFile = path.join(conf, '.env');
  const env = (cmd, pw) => { const r = spawnSync(process.execPath, [path.join(HERE, 'env-vault.mjs'), cmd], { input: pw + '\n', encoding: 'utf8', windowsHide: true, env: { ...process.env, ENV_VAULT_DIR: conf } }); return { code: r.status, out: (r.stdout || '').trimEnd(), err: (r.stderr || '').trim() }; };
  const names = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith('.vault.json')).map((f) => f.slice(0, -11)) : [];
  const pw = await ask('Парола (не се вижда, докато пишеш): '); if (!pw.trim()) stop('Празна парола.');
  const c = env('check', pw); if (c.code !== 0 && c.code !== 2) stop(c.err.replace(/^✗ /, '') || 'Паролите (.env) не се отвориха.');
  console.log('✓ паролата е вярна');
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0'), out = path.join(path.dirname(root), `${path.basename(root)}-otkliucheno`, `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`);
  let left = false;
  for (const n of names) {
    console.log('… ' + n); await unpack(n, pw, path.join(out, n + '.tmp')); const from = path.join(out, n + '.tmp', n), home = path.join(root, n);
    const to = n === 'keystores' && !fs.existsSync(home) ? home : path.join(out, n);
    if (to === home) fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); else { fs.renameSync(from, to); left = true; }
    fs.rmSync(path.join(out, n + '.tmp'), { recursive: true, force: true }); console.log(`✓ ${n} → ${to}`);
  }
  if (!left) fs.rmSync(out, { recursive: true, force: true });
  if (c.code === 0) console.log('✓ паролите (.env) вече са същите — нищо за смяна');
  else {
    const have = fs.existsSync(envFile); if (have) console.log(c.out.split('\n').filter((l) => !l.startsWith('✓')).join('\n'));
    if (have && !await yes('Да сменя ли текущия .env със заключеното копие? Текущият се пази до него. (y = да, Enter = не): ')) console.log('  .env не е пипан.');
    else { const r = env('unlock', pw); if (r.code !== 0) stop('Паролите (.env): ' + r.err); console.log(r.out); }
  }
  if (left) console.log(`\n⚠ В ${out} има отключени ключове и файлове. Изтрий папката, щом вземеш каквото ти трябва.`);
}

// zip на папката направо в шифъра, на части до 45 MB (границата на GitHub е 100 MB за файл)
async function pack(dir, name, pw, tmp) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyFrom(pw, salt, KDF), iv), sha = crypto.createHash('sha256');
  const full = path.resolve(dir), t = spawn(TAR, ['--format', 'zip', '--options', 'hdrcharset=UTF-8', '-cf', '-', '-C', path.dirname(full), './' + path.basename(full)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let err = '', size = 0, parts = 0, fd = null, left = 0; t.stderr.on('data', (x) => { err += x; }); const closed = once(t, 'close');
  const put = (b) => { while (b.length) { if (!left) { if (fd !== null) fs.closeSync(fd); fd = fs.openSync(path.join(tmp, `${name}.vault.${String(++parts).padStart(3, '0')}`), 'w'); left = PART; } const n = Math.min(left, b.length); fs.writeSync(fd, b, 0, n); left -= n; b = b.subarray(n); } };
  try {
    for await (const b of t.stdout) { size += b.length; if (size > MAX) { t.kill(); stop(`${name}: архивът е над ${mb(MAX)} — твърде голям за git.`); } sha.update(b); put(c.update(b)); }
    put(c.final());
  } finally { if (fd !== null) fs.closeSync(fd); }
  const [code] = await closed; if (code !== 0) stop(`${name}: архивът не стана цял: ${err.trim().slice(0, 600)}`);
  const head = { about: `Шифрован zip. Отваряне: node deploy-scripts/folder-vault.mjs unlock ${name} <нова папка>`, v: 1, kdf: 'scrypt', ...KDF, cipher: 'aes-256-gcm', salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), parts, size, sha256: sha.digest('hex') };
  fs.writeFileSync(path.join(tmp, name + '.vault.json'), JSON.stringify(head, null, 1) + '\n'); return head;
}
// Разшифрова и проверява; out = къде да отиде zip-ът (по желание)
async function open(dir, name, pw, out) {
  const file = path.join(dir, name + '.vault.json'); if (!fs.existsSync(file)) stop('Няма архив: ' + name);
  const j = JSON.parse(fs.readFileSync(file, 'utf8')), b = (k) => Buffer.from(j[k], 'base64'), d = crypto.createDecipheriv('aes-256-gcm', keyFrom(pw, b('salt'), j), b('iv')), sha = crypto.createHash('sha256'); d.setAuthTag(b('tag'));
  const fd = out ? fs.openSync(out, 'wx') : null, put = (x) => { sha.update(x); if (fd !== null) fs.writeSync(fd, x); };
  try { for (let i = 1; i <= j.parts; i++) for await (const x of fs.createReadStream(path.join(dir, `${name}.vault.${String(i).padStart(3, '0')}`))) put(d.update(x)); put(d.final()); }
  catch { stop(name + ': грешна парола или повреден архив.'); } finally { if (fd !== null) fs.closeSync(fd); }
  if (sha.digest('hex') !== j.sha256) stop(name + ': повреден архив.'); return j;
}

async function main([cmd, ...args]) {
  if (cmd === 'lock' && args.length) {
    for (const d of args) if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) stop('Няма такава папка: ' + d);
    const names = args.map(nameOf); if (new Set(names).size !== names.length) stop('Две папки с еднакво име.');
    const pw = await ask('Парола (не се вижда, докато пишеш): '); if (!pw.trim()) stop('Празна парола.'); if (pw !== await ask('Същата парола още веднъж: ')) stop('Двете пароли са различни.');
    fs.mkdirSync(DIR, { recursive: true }); const tmp = fs.mkdtempSync(path.join(DIR, '.new-'));
    try {
      for (let i = 0; i < args.length; i++) { console.log('… ' + names[i]); const h = await pack(args[i], names[i], pw, tmp); await open(tmp, names[i], pw); console.log(`✓ ${names[i]}: ${mb(h.size)}, ${h.parts} файл(а), проверено`); }
      const e = spawnSync(process.execPath, [path.join(HERE, 'env-vault.mjs'), 'lock'], { input: pw + '\n' + pw + '\n', encoding: 'utf8', windowsHide: true }); if (e.status !== 0) stop('Паролите (.env): ' + (e.stderr || '').trim());
      console.log('✓ паролите (.env)');
      for (const n of names) for (const f of fs.readdirSync(DIR)) if (f.startsWith(n + '.vault.')) fs.unlinkSync(path.join(DIR, f));
      for (const f of fs.readdirSync(tmp)) fs.renameSync(path.join(tmp, f), path.join(DIR, f));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    console.log('Готово. Заключено е на този компютър; в git се качва от старт-менюто, точка 101 (или кажи на Claude „готово“).');
  } else if (cmd === 'unlock' && args.length === 2) {
    const [name, to] = args; if (fs.existsSync(to)) stop('Папката вече съществува, избери нова: ' + to);
    await unpack(name, await ask('Парола: '), to);
    console.log('✓ Възстановено в ' + path.resolve(to));
  } else if (cmd === 'unlock-all') { await unlockAll();
  } else if (cmd === 'check' && args.length) { const pw = await ask('Парола: '); for (const n of args) { await open(DIR, n, pw); console.log('✓ отваря се: ' + n); } }
  else stop('Употреба: node deploy-scripts/folder-vault.mjs lock <папка>… | unlock <име> <нова папка> | unlock-all | check <име>…');
}
main(process.argv.slice(2)).catch((e) => { console.error('✗ ' + (e instanceof Stop ? e.message : e.stack)); process.exitCode = 1; });
