// Version: 1.0252
// Проверява pupikes.app на живо: сайта, всяко приложение от каталога (200 без парола) и
// паролата за скритите файлове (401 без нея, 200 с нея). Само чете. Изход 0 = всичко е наред.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = process.env.SITE || 'https://pupikes.app';
const { GATE_USER, GATE_PASS } = process.env;
const status = async (p, headers = {}) => {
  try { return (await fetch(`${SITE}/${p}`, { method: 'HEAD', headers, signal: AbortSignal.timeout(20000) })).status; }
  catch (e) { return e.cause?.code || e.name; }
};
let bad = 0;
const report = (ok, text) => { if (!ok) bad++; console.log(`  ${ok ? '✓' : '✗'} ${text}`); };

for (const p of ['', 'catalog.json', 'services.json', 'pupikes-logo.svg']) {
  const s = await status(p); report(s === 200, `/${p} → ${s}`);
}
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'apk', 'catalog.json'), 'utf8'));
const apps = (catalog.groups || []).flatMap(g => g.apps || []).filter(a => a.show);
const open = new Set();
let good = 0;
for (const a of apps) {
  const files = a.download ? [...Object.values(a.apk || {}), ...Object.values(a.files || {})].filter(f => typeof f === 'string' && f) : [];
  files.forEach(f => open.add(f));
  const res = await Promise.all(files.map(async f => [f, await status(encodeURIComponent(f))]));
  const wrong = res.filter(([, s]) => s !== 200);
  if (wrong.length) report(false, `${a.name}: ${wrong.map(([f, s]) => `${f} → ${s}`).join(', ')}`); else good++;
}
console.log(`  Приложения: ${good}/${apps.length} достъпни`);

const hidden = fs.readdirSync(path.join(ROOT, 'apk')).find(f => /\.(apk|exe)$/i.test(f) && !open.has(f));
if (hidden && GATE_PASS) {
  const auth = { Authorization: 'Basic ' + Buffer.from(`${GATE_USER}:${GATE_PASS}`).toString('base64') };
  const [no, yes] = [await status(hidden), await status(hidden, auth)];
  report(no === 401, `${hidden} без парола → ${no} (очаква се 401)`);
  report(yes === 200, `${hidden} с паролата → ${yes} (очаква се 200)`);
}
if (process.env.MGR_PASS) {   // бутонът „Изтегли Pupikes-Manager" в Pupikes-SendTo
  const auth = { Authorization: 'Basic ' + Buffer.from('manager:' + process.env.MGR_PASS).toString('base64') };
  const [no, yes] = [await status('get/pupikes-manager'), await status('get/pupikes-manager', auth)];
  report(no === 401 && yes === 200, `Pupikes-Manager от Pupikes-SendTo: без парола → ${no} (очаква се 401), с паролата → ${yes} (очаква се 200)`);
}
console.log(bad ? `  ✗ проблеми: ${bad}` : '  ✓ pupikes.app работи изцяло');
process.exit(bad ? 1 : 0);
