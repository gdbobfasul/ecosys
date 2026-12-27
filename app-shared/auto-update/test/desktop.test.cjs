// Version: 1.0253
// node app-shared/auto-update/test/desktop.test.cjs — график, теглене/проверка и истинска смяна на .exe (без Electron).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const U = require('../desktop/pupikes-updater.cjs');
const at = (y, m, d, h = 0, mi = 0) => +new Date(y, m - 1, d, h, mi);
let n = 0; const ok = (name, c) => { assert(c, name); n++; console.log('  ✓ ' + name); };

(async () => {
  ok('ден: след 3:00', U.lastDue('daily', at(2026, 12, 23, 9)) === at(2026, 12, 23, 3));
  ok('ден: преди 3:00', U.lastDue('daily', at(2026, 12, 23, 2, 59)) === at(2026, 12, 22, 3));
  ok('седмица: събота', U.lastDue('weekly', at(2026, 12, 23, 9)) === at(2026, 12, 19, 3));
  ok('месец: 1-во число', U.lastDue('monthly', at(2027, 1, 1, 2)) === at(2026, 12, 1, 3));
  ok('следващ месец от 31-во', U.nextDue('monthly', at(2027, 1, 31, 9)) === at(2027, 2, 1, 3));
  ok('следваща събота', U.nextDue('weekly', at(2026, 12, 26, 3)) === at(2027, 1, 2, 3));
  ok('пропуснато през нощта', U.isDue('daily', at(2026, 12, 22, 20), at(2026, 12, 23, 8)));
  ok('вече проверено', !U.isDue('daily', at(2026, 12, 23, 3, 1), at(2026, 12, 23, 20)));
  ok('половин час: минали 31 мин → проверява', U.isDue('half', at(2026, 12, 23, 9, 0), at(2026, 12, 23, 9, 31)));
  ok('половин час: минали 29 мин → чака', !U.isDue('half', at(2026, 12, 23, 9, 0), at(2026, 12, 23, 9, 29)));
  ok('без избор → половин час', U.isDue('', at(2026, 12, 23, 9, 0), at(2026, 12, 23, 9, 31)) && U._test.migrate({ mode: 'daily' }).mode === 'half');
  ok('избраното от човека остава', U._test.migrate({ mode: 'daily', half: 1 }).mode === 'daily' && U._test.migrate({ mode: 'off' }).mode === 'off' && U._test.migrate({ mode: 'weekly' }).mode === 'weekly');
  ok('изключено', !U.isDue('off', 0, Date.now()));
  ok('версии', U.isNewer('1.0.10', '1.0.9') && !U.isNewer('1.0.1', '1.0.1') && !U.isNewer('', '1.0'));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pupikes-ъпд ейт-')), data = path.join(dir, 'data'); fs.mkdirSync(data);
  const body = crypto.randomBytes(300000), sha = crypto.createHash('sha256').update(body).digest('hex');
  const reply = (list, file) => async (u) => u.includes('updates.json') ? new Response(JSON.stringify(list)) : u.includes('promo.json') ? new Response('{"apps":[{"id":"a","price":"$2"}]}') : new Response(file);
  const list = (v, s = sha) => ({ windows: { t: { version: v, setup: { file: 'T-Setup.exe', size: body.length, sha256: s } } } });
  const S = { mode: 'daily', lastCheck: 0, ready: null, tries: 0 };
  U._test.init({ app: { getVersion: () => '1.0.1' } }, { id: 't' }, data, S);
  await U._test.check(reply(list('1.0.1'), body));
  ok('същата версия → нищо', U._test.st.status === 'latest' && !S.ready && S.lastCheck > 0);
  ok('списъкът с приложения е обновен и без нова версия', JSON.parse(fs.readFileSync(path.join(data, 'promo.json'))).apps[0].price === '$2');
  S.lastCheck = 0;
  let hits = 0; const count = (f) => async (u) => { if (/\.exe/.test(u)) hits++; return f(u); };
  const bad = count(reply(list('1.0.2', 'a'.repeat(64)), body)), good2 = count(reply(list('1.0.2'), body));
  ok('проверката само казва, че има нова версия, и не тегли', await U._test.check(good2) && U._test.st.status === 'ready' && U._test.st.latest === '1.0.2' && hits === 0 && !S.ready);
  await U._test.check(bad);
  ok('подменен файл → отказ, ще опита пак', (await U._test.install(null, bad)) === false && hits === 1 && U._test.st.status === 'error' && !S.ready && S.lastCheck === 0);
  await U._test.check(good2);
  ok('„Обнови“ тегли; човекът се е върнал → изтеглената чака', (await U._test.install(async () => false, good2)) === true && hits === 2 && U._test.st.status === 'ready' && S.tries === 0);
  await U._test.check(good2);
  ok('изтеглената не се тегли втори път', await U._test.fetchFound(good2) && hits === 2 && S.ready.version === '1.0.2' && fs.readFileSync(S.ready.path).equals(body));

  // общата настройка на Pupikes-Manager
  const was = process.env.APPDATA; process.env.APPDATA = path.join(dir, 'roaming');
  const pf = path.join(process.env.APPDATA, 'Pupikes-Manager', 'updates-global.json'), mgr = path.join(dir, 'Manager.exe'); fs.writeFileSync(mgr, 'x');
  const E = { app: { getVersion: () => '1.0.1', quit() { throw new Error('quit'); } } }, asApp = (id, st) => U._test.init(E, { id }, data, st), asManager = (st) => U._test.init(E, { id: 'pupikes-manager', manages: ['t', 'u'] }, data, st);
  const M = { mode: 'daily', lastCheck: 0, ready: null, tries: 0 }, A = { ...M };
  asApp('t', A); ok('без Manager всяка програма решава сама', U._test.setMode('weekly') && U._test.info().mode === 'weekly' && !U._test.info().managed);
  asManager(M); U._test.setMode('monthly');
  asApp('t', A); ok('срокът от Manager важи в програмата', U._test.info().mode === 'monthly' && U._test.info().managed && A.mode === 'monthly');
  ok('в програмата не може да се смени', !U._test.setMode('daily') && U._test.info().mode === 'monthly');
  asManager(M); U._test.setMode('off');
  let net = 0; asApp('t', A); A.ready = { version: '9.9.9', path: mgr, sha256: 'x' };
  ok('изключено от Manager → нито проверка, нито ръчно слагане', !(await U._test.check(async () => { net++; throw new Error('мрежа'); })) && net === 0 && U._test.install() === undefined && A.tries === 0);
  ok('графикът също мълчи', !U.isDue(U._test.mode(), 0, Date.now()));
  ok('казва коя програма се обновява', 'name' in U._test.info());
  asApp('чужда', { ...M, mode: 'weekly' }); ok('програма извън Manager не се засяга', U._test.info().mode === 'weekly' && !U._test.info().managed);
  const good = fs.readFileSync(pf, 'utf8'); fs.writeFileSync(pf, '{счупен'); asApp('t', A); ok('повреден файл → последният избор остава', U._test.info().mode === 'off'); fs.writeFileSync(pf, good);
  const j = JSON.parse(good); fs.writeFileSync(pf, JSON.stringify({ ...j, managers: [path.join(dir, 'няма.exe')] }));
  ok('Manager е махнат → изборът остава, но програмата пак може да го смени', U._test.info().mode === 'off' && !U._test.info().managed && U._test.setMode('daily') && U._test.info().mode === 'daily');
  process.env.APPDATA = was;

  if (process.platform === 'win32') {
    // истинска смяна: „програма" (копие на node.exe), която работи, докато я сменяме
    const target = path.join(dir, 'Прог рама.exe'), next = path.join(data, 'update.exe'), mark = path.join(dir, 'пусната.txt');
    fs.copyFileSync(process.execPath, target);
    fs.copyFileSync(process.execPath, next); fs.appendFileSync(next, 'НОВА');
    const nsha = crypto.createHash('sha256').update(fs.readFileSync(next)).digest('hex');
    const swapLog = () => { try { return fs.readFileSync(path.join(data, 'update.log'), 'utf8'); } catch { return ''; } };
    const until = async (f) => { for (let i = 0; i < 150 && !f(); i++) await new Promise((r) => setTimeout(r, 200)); };
    const running = cp.spawn(target, ['-e', 'setTimeout(()=>{},4000)']);
    const js = path.join(dir, 'm.js'); fs.writeFileSync(js, `require('fs').writeFileSync(${JSON.stringify(mark)}, 'ok')`);
    const short = path.join(os.tmpdir(), 'pu-mark-' + process.pid + '.js'); fs.copyFileSync(js, short);
    U._test.spawnSwap({ ready: { path: next, sha256: nsha }, target, restart: true, pids: [running.pid], args: [short], kind: 'portable' });
    ok('старата още работи при пускането на смяната', running.exitCode === null);
    await until(() => / ok\r?\n/.test(swapLog()) && fs.existsSync(mark));
    ok('.exe е сменен, докато старият е работел', crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') === nsha);
    ok('новата програма е пусната с аргументите си', fs.existsSync(mark));
    ok('няма остатъци', !fs.existsSync(target + '.old') && !fs.existsSync(target + '.new'));
    const before = fs.readFileSync(target);
    U._test.spawnSwap({ ready: { path: next, sha256: 'B'.repeat(64) }, target, restart: false, pids: [], args: [], kind: 'portable' });
    await until(() => /fail: sha256/.test(swapLog()));
    await new Promise((r) => setTimeout(r, 300));
    ok('повреден файл → старата програма остава', fs.readFileSync(target).equals(before) && !fs.existsSync(target + '.new'));
    fs.rmSync(short, { force: true });
  }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
  console.log(n + ' верни');
})().catch((e) => { console.error('✗', e); process.exit(1); });
