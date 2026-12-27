// Version: 1.0251
// Резервно копие на private/configs/.env В GIT, шифровано с парола, която знае само собственикът.
//   node deploy-scripts/env-vault.mjs lock     .env → private/configs/env.vault (пита за паролата 2 пъти)
//   node deploy-scripts/env-vault.mjs unlock   env.vault → .env (старият .env се пази като .env.replaced-<време>)
//   node deploy-scripts/env-vault.mjs check    отваря ли се копието и еднакво ли е с текущия .env
// scrypt + AES-256-GCM (само вграденото в Node). Забравена парола = копието не може да се отвори.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = process.env.ENV_VAULT_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'private', 'configs');
const ENV = path.join(DIR, '.env');
const VAULT = path.join(DIR, 'env.vault');
const KDF = { N: 2 ** 19, r: 8, p: 1 };

const die = (m) => { console.error('✗ ' + m); process.exit(1); };
const keyFrom = (pw, salt, k) => crypto.scryptSync(pw.normalize('NFC'), salt, 32, { ...k, maxmem: 1024 * 1024 * 1024 });

// Пита за парола, без да я показва. Ако входът не е терминал (тест) — чете по един ред.
let piped = null;
async function ask(label) {
  const inp = process.stdin;
  if (!inp.isTTY) {
    if (!piped) { let s = ''; for await (const c of inp) s += c; piped = s.split(/\r?\n/); }
    return piped.shift() || '';
  }
  process.stdout.write(label);
  inp.setRawMode(true); inp.setEncoding('utf8'); inp.resume();
  return new Promise((resolve) => {
    let pw = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') { inp.setRawMode(false); console.log(); die('Отказано'); }
        if (ch === '\r' || ch === '\n') {
          inp.off('data', onData); inp.setRawMode(false); inp.pause(); console.log(); resolve(pw); return;
        }
        if (ch === '\u007f' || ch === '\b') pw = [...pw].slice(0, -1).join('');
        else if (ch >= ' ') pw += ch;
      }
    };
    inp.on('data', onData);
  });
}

function encrypt(plain, pw) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyFrom(pw, salt, KDF), iv);
  const data = Buffer.concat([c.update(plain), c.final()]);
  return JSON.stringify({ about: 'Шифрован private/configs/.env. Отваряне: node deploy-scripts/env-vault.mjs unlock',
    v: 1, kdf: 'scrypt', ...KDF, cipher: 'aes-256-gcm', salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: c.getAuthTag().toString('base64'), data: data.toString('base64') }, null, 1) + '\n';
}
function decrypt(text, pw) {
  const j = JSON.parse(text), b = (k) => Buffer.from(j[k], 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', keyFrom(pw, b('salt'), { N: j.N, r: j.r, p: j.p }), b('iv'));
  d.setAuthTag(b('tag'));
  return Buffer.concat([d.update(b('data')), d.final()]);   // гърми при грешна парола или повреден файл
}
async function openVault() {
  if (!fs.existsSync(VAULT)) die('Няма шифровано копие: ' + VAULT);
  try { return decrypt(fs.readFileSync(VAULT, 'utf8'), await ask('Парола за копието: ')); }
  catch { return die('Грешна парола или повреден файл. Нищо не е променено.'); }
}

const cmd = process.argv[2];
if (cmd === 'lock') {
  if (!fs.existsSync(ENV)) die('Няма ' + ENV);
  const plain = fs.readFileSync(ENV);
  if (!plain.some((b) => b !== 0)) die('.env е празен или повреден — старото копие остава.');
  const pw = await ask(`Парола за копието (не се вижда, докато пишеш): `);
  if (!pw.trim()) die('Празна парола.');
  if (pw !== await ask('Същата парола още веднъж: ')) die('Двете пароли са различни.');
  const out = encrypt(plain, pw);
  if (!decrypt(out, pw).equals(plain)) die('Проверката не мина — нищо не е записано.');
  fs.writeFileSync(VAULT + '.tmp', out); fs.renameSync(VAULT + '.tmp', VAULT);
  console.log(`✓ Шифровано и проверено: ${VAULT}\n  Запиши го в git: git add private/configs/env.vault && git commit && git push`);
} else if (cmd === 'unlock') {
  const plain = await openVault();
  if (fs.existsSync(ENV)) {
    if (fs.readFileSync(ENV).equals(plain)) { console.log('✓ .env вече е същият — няма нужда от промяна.'); process.exit(0); }
    const old = `${ENV}.replaced-${Date.now()}`; fs.copyFileSync(ENV, old); console.log('  Старият .env е запазен: ' + old);
  }
  fs.writeFileSync(ENV, plain); console.log('✓ Възстановен: ' + ENV);
} else if (cmd === 'check') {
  const plain = await openVault();
  console.log('✓ Копието се отваря.');
  if (fs.existsSync(ENV) && fs.readFileSync(ENV).equals(plain)) console.log('✓ Еднакво е с текущия .env.');
  else {
    console.log(fs.existsSync(ENV) ? '! Копието е различно от текущия .env.' : '! На този компютър няма .env.');
    if (fs.existsSync(ENV)) {                          // само имената, никога стойностите
      const vars = (t) => new Map(t.toString('utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Za-z_]\w*)\s*=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim()]));
      const now = vars(fs.readFileSync(ENV)), old = vars(plain), show = (t, l) => { if (l.length) console.log(`  ${t}: ${l.join(', ')}`); };
      show('Има ги само в текущия .env', [...now.keys()].filter((k) => !old.has(k)));
      show('Има ги само в заключеното копие', [...old.keys()].filter((k) => !now.has(k)));
      show('С друга стойност', [...now.keys()].filter((k) => old.has(k) && old.get(k) !== now.get(k)));
    }
    process.exit(2);
  }
} else die('Употреба: node deploy-scripts/env-vault.mjs lock | unlock | check');
