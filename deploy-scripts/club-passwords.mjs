#!/usr/bin/env node
// Version: 1.0252
// Паролите за вход в Pupikes-Club-Manager-admin: показва ги и ги сменя в private/configs/.env (PAROLI-KLUB.cmd).
// Програмата чете файла при всяко влизане, затова новата парола важи веднага. Втори аргумент: друг файл (за тестове).
import { createRequire } from 'module';
import { createInterface } from 'readline';
import { fileURLToPath } from 'url';
import path from 'path';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), ENV = createRequire(import.meta.url)('../private/pupikes-lock/shared/env-file.cjs');
const file = process.argv[2] || path.join(ROOT, 'private/configs/.env');
const rl = createInterface({ input: process.stdin, output: process.stdout }), it = rl[Symbol.asyncIterator]();
const ask = async (q) => { process.stdout.write(q); const r = await it.next(); return r.done ? '' : r.value.normalize('NFC').trim(); };
const now = { [ENV.ADMIN]: ENV.read(file, ENV.ADMIN), [ENV.MOD]: ENV.read(file, ENV.MOD) }, next = { ...now };
console.log('\n  Пароли за Pupikes-Club-Manager-admin\n  Файл: ' + file + '\n  Само Enter = остава сегашната.\n');
for (const [k, who] of [[ENV.ADMIN, 'Администратор'], [ENV.MOD, 'Модератор']]) for (;;) {
  const v = await ask(`  ${who} (сега: ${now[k] || 'няма'})  нова парола: `); if (!v) break;
  if (v.length < 6) { console.log('  Поне 6 знака.'); continue; } if (/["']/.test(v)) { console.log('  Без кавички.'); continue; }
  next[k] = v; break;
}
rl.close();
if (next[ENV.ADMIN] && next[ENV.ADMIN] === next[ENV.MOD]) { console.log('\n  ✗ Двете пароли трябва да са различни. Нищо не е сменено.'); process.exit(1); }
if (JSON.stringify(now) === JSON.stringify(next)) console.log('\n  Нищо не е сменено.');
else { ENV.write(file, next); console.log('\n  ✓ Записано. Важи от следващото влизане в програмата.\n  За шифрованото копие в git пусни и ZAKLUCHI-PAROLITE.cmd.'); }
