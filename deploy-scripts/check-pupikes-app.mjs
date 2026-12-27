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
const apps = (catalog.groups || []).flatMap(g => (g.apps || []).map(a => ({ ...a, gate: g.gate || a.gate }))).filter(a => a.show);
const mgr = process.env.MGR_PASS ? { Authorization: 'Basic ' + Buffer.from('manager:' + process.env.MGR_PASS).toString('base64') } : {};
const leaks = [], gated = [];
const open = new Set();
let good = 0;
for (const a of apps) {
  const files = a.download ? [...Object.values(a.apk || {}), ...Object.values(a.files || {})].filter(f => typeof f === 'string' && f) : [];
  files.forEach(f => { open.add(f); open.add(f.replace('-portable.exe', '-Setup.exe')); });   // инсталаторите също са свободни (ъпдейтът ги тегли) — както в 08-setup-domain.sh
  (a.updateFiles || []).forEach(f => open.add(f));
  const res = await Promise.all(files.map(async f => [f, await status(encodeURIComponent(f), a.gate ? mgr : {})]));
  if (a.gate) for (const f of files) { gated.push(f); const s = await status(encodeURIComponent(f), { 'User-Agent': 'Mozilla/5.0' }); if (s !== 401) leaks.push(`${f} → ${s}`); }
  const wrong = res.filter(([, s]) => s !== 200);
  if (wrong.length) report(false, `${a.name}: ${wrong.map(([f, s]) => `${f} → ${s}`).join(', ')}`); else good++;
}
console.log(`  Приложения: ${good}/${apps.length} достъпни`);
if (gated.length) {
  report(!leaks.length, leaks.length ? `свалят се без парола (очаква се 401): ${leaks.join(', ')}` : `Pupikes Toolkit и Manager: ${gated.length} файла искат паролата`);
  const s = await status(encodeURIComponent(gated[0]), { 'User-Agent': 'PupikesUpdater' }); report(s === 200, `автоматичният ъпдейт минава без въпрос → ${s}`);
}

const hidden = fs.readdirSync(path.join(ROOT, 'apk')).find(f => /\.(apk|exe)$/i.test(f) && !open.has(f)) || 'proverka-na-parolata.apk';   // няма скрит файл → измислен: паролата се пита преди 404
if (hidden && GATE_PASS) {
  const auth = { Authorization: 'Basic ' + Buffer.from(`${GATE_USER}:${GATE_PASS}`).toString('base64') };
  const [no, yes] = [await status(hidden), await status(hidden, auth)];
  report(no === 401, `${hidden} без парола → ${no} (очаква се 401)`);
  const want = fs.existsSync(path.join(ROOT, 'apk', hidden)) ? 200 : 404;
  report(yes === want, `${hidden} с паролата → ${yes} (очаква се ${want})`);
}
if (process.env.MGR_PASS) {   // бутоните „Изтегли Pupikes-Manager / Pupikes-Tools" (SendTo, Manager, Tools)
  const auth = { Authorization: 'Basic ' + Buffer.from('manager:' + process.env.MGR_PASS).toString('base64') };
  for (const [id, name] of [['pupikes-manager', 'Pupikes-Manager за компютър'], ['pupikes-manager-apk', 'Pupikes-Manager за телефон'], ['pupikes-tools', 'Pupikes-Tools за компютър'], ['pupikes-tools-apk', 'Pupikes-Tools за телефон']]) {
    const [no, yes] = [await status('get/' + id), await status('get/' + id, auth)];
    report(no === 401 && yes === 200, `бутон ${name}: без парола → ${no} (очаква се 401), с паролата → ${yes} (очаква се 200${yes === 404 ? '; файлът още не е билднат — точка 112' : ''})`);
  }
}
console.log(bad ? `  ✗ проблеми: ${bad}` : '  ✓ pupikes.app работи изцяло');
process.exit(bad ? 1 : 0);
