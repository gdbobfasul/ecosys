// Version: 1.0251
// Кои приложения са променени СЛЕД последния си release билд (= чакат нов билд).
// Сравнява последния commit по кода на апа с датата на apk/<магазин>/release/<име>-<магазин>-release.apk.
//   node deploy-scripts/pending-rebuild.mjs rustore   → имената, разделени с интервал (празно = няма)
//   node deploy-scripts/pending-rebuild.mjs huawei
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { slugForApp } from './apk-slug.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const store = process.argv[2];
if (!['rustore', 'huawei'].includes(store)) { console.error('Употреба: pending-rebuild.mjs rustore|huawei'); process.exit(2); }

const built = {};
for (const app of fs.readdirSync(path.join(ROOT, store))) {
  if (!fs.existsSync(path.join(ROOT, store, app, 'capacitor.config.json'))) continue;
  const apk = path.join(ROOT, 'apk', store, 'release', `${slugForApp(app)}-${store}-release.apk`);
  built[app] = fs.existsSync(apk) ? Math.floor(fs.statSync(apk).mtimeMs / 1000) : 0;
}
const times = Object.values(built).filter(Boolean);
const pending = new Set(Object.keys(built).filter((a) => !built[a]));   // без нито един release APK
if (times.length) {
  // Един git log за всички; само файловете, които влизат в самото приложение (не publish/ и документи).
  const out = execFileSync('git', ['log', `--since=@${Math.min(...times)}`, '--format=@%ct', '--name-only', '--', store],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  let t = 0;
  for (const line of out.split('\n')) {
    if (/^@\d+$/.test(line)) { t = Number(line.slice(1)); continue; }
    const m = line.match(/^[^/]+\/([^/]+)\/(src\/|public\/|index\.html$|package\.json$|capacitor\.config\.json$|android-permissions\.txt$)/);
    if (line.endsWith('/src/version.js')) continue;   // самият билд я вдига → не е промяна
    if (m && built[m[1]] && t > built[m[1]]) pending.add(m[1]);
  }
}
process.stdout.write([...pending].sort().join(' '));
