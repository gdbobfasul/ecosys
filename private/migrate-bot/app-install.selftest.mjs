/* migrate-bot · app-install selftest (макет ИИ/run, без мрежа). node app-install.selftest.mjs */
import { classifyFreedom, validateProposal, proposeInstall, applyInstall, normalizeCommand, scanPath } from './app-install.mjs';

let pass = 0, fail = 0; const fails = [];
const check = (name, cond) => { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; fails.push(name); console.log('  ✗ ' + name); } };

console.log('\n== Free-gate (classifyFreedom) ==');
check('официален open-source → free', classifyFreedom('VLC official open-source winget').free === true);
check('trial → отказ', classifyFreedom('IDM 30-day trial').free === false);
check('пробна версия (кирилица) → отказ', classifyFreedom('Платена пробна версия').free === false);
check('crack/keygen → отказ', classifyFreedom('Photoshop crack keygen').free === false);
check('скрити такси → отказ', classifyFreedom('безплатно, но скрити такси за частите').free === false);
check('цена $29 → отказ', classifyFreedom('Sublime Text $29').free === false);
check('без ясен сигнал → не-free', classifyFreedom('Някакво приложение').free === false);

console.log('\n== validateProposal ==');
check('winget официален → ok', validateProposal({ app: 'VLC', method: 'winget', command: 'winget install -e --id VideoLAN.VLC', notes: 'official free open-source', isFree: true }).ok);
check('url без https → отказ', validateProposal({ app: 'X', method: 'url', url: 'http://x', command: 'x', notes: 'official free' }).ok === false);
check('url https + demo в бележките → отказ', validateProposal({ app: 'X', method: 'url', url: 'https://x', command: 'x', notes: 'free but demo build' }).ok === false);
check('непозволен метод → отказ', validateProposal({ app: 'X', method: 'pip', command: 'pip install x' }).ok === false);
check('без команда → отказ', validateProposal({ app: 'X', method: 'winget' }).ok === false);
check('choco без изрична дума "free" → ok (пакетен мениджър = официален безплатен)', validateProposal({ app: 'gimp', method: 'choco', command: 'choco install gimp -y', source: 'chocolatey', isFree: true }).ok === true);
check('пакетен мениджър + платено в бележките → отказ', validateProposal({ app: 'X', method: 'choco', command: 'choco install x', notes: 'paid premium' }).ok === false);

console.log('\n== proposeInstall (макет ИИ) ==');
const aiGood = async () => JSON.stringify({ app: 'VLC', method: 'winget', command: 'winget install -e --id VideoLAN.VLC', isFree: true, source: 'winget', notes: 'official free open-source' });
const aiTrial = async () => JSON.stringify({ app: 'IDM', method: 'url', url: 'https://x', command: 'x', isFree: true, notes: '30-day trial' });
const aiNotFree = async () => JSON.stringify({ app: 'PS', method: 'winget', command: 'winget install Adobe.Photoshop', isFree: false, notes: 'paid' });
const aiDown = async () => { throw new Error('connect ECONNREFUSED'); };
const aiWrongApp = async () => JSON.stringify({ app: 'toyota yaris', method: 'winget', command: 'winget install Toyota.Yaris', isFree: true, notes: 'official free open-source' });
const aiGimp = async () => JSON.stringify({ app: 'gimp', method: 'choco', command: 'choco install gimp -y', isFree: true, source: 'chocolatey' });

check('добро предложение → status pending, ok', (await proposeInstall('VLC', { askAI: aiGood })).status === 'pending');
check('trial → rejected', (await proposeInstall('IDM', { askAI: aiTrial })).status === 'rejected');
check('ИИ казва isFree:false → rejected', (await proposeInstall('PS', { askAI: aiNotFree })).status === 'rejected');
check('ИИ недостъпен → failed', (await proposeInstall('X', { askAI: aiDown })).status === 'failed');
check('анти-халюцинация: искаш "apple", връща Toyota Yaris → rejected (app-mismatch)', (await proposeInstall('apple', { askAI: aiWrongApp })).reasons?.some(r => r.startsWith('app-mismatch')));
check('съответстващо (искаш gimp, choco install gimp) → ok', (await proposeInstall('gimp', { askAI: aiGimp })).ok === true);

console.log('\n== applyInstall (одобрение + макет run) ==');
const goodProp = { app: 'VLC', method: 'winget', command: 'winget install -e --id VideoLAN.VLC', isFree: true, notes: 'official free open-source' };
check('без одобрение → blocked (Р3)', (await applyInstall(goodProp, { approved: false })).status === 'blocked');
check('одобрено + успех → done', (await applyInstall(goodProp, { approved: true, run: async () => ({ code: 0, out: 'ok' }) })).status === 'done');
check('одобрено + неуспех → failed', (await applyInstall(goodProp, { approved: true, run: async () => ({ code: 1, out: 'err' }) })).status === 'failed');
check('одобрено, но невалидно предложение → rejected', (await applyInstall({ app: 'X', method: 'url', url: 'http://x', command: 'x' }, { approved: true, run: async () => ({ code: 0 }) })).status === 'rejected');

console.log('\n== normalizeCommand (тих режим + папка + версия) ==');
check('winget → silent флагове', normalizeCommand({ method: 'winget', id: 'GIMP.GIMP', app: 'gimp' }, {}).includes('--silent'));
const cc = normalizeCommand({ method: 'choco', app: 'gimp' }, { dir: 'D:\\Apps', version: '2.10' });
check('choco → -y + папка + версия', cc.includes('-y') && cc.includes('--install-directory=') && cc.includes('--version=2.10'));

console.log('\n== торент (операторски magnet) ==');
check('торент без magnet → невалиден', validateProposal({ app: 'x', method: 'torrent', magnet: '' }).reasons.includes('torrent-no-magnet'));
check('торент с magnet → валиден', validateProposal({ app: 'ubuntu', method: 'torrent', magnet: 'magnet:?xt=urn:btih:abc' }).ok);

console.log('\n== антивирус (изключваем + отделен) ==');
const urlProp = { app: 'x', method: 'url', url: 'https://x', command: 'x', dir: 'D:\\d', notes: 'official free open-source' };
check('avScan=false → скан се прескача (url)', (await applyInstall(urlProp, { approved: true, avScan: false, run: async () => ({ code: 0, out: 'ok' }), scan: async () => ({ threat: true }) })).status === 'done');
check('avScan вкл + заплаха → отказ', (await applyInstall(urlProp, { approved: true, run: async () => ({ code: 0, out: 'ok' }), scan: async () => ({ threat: true }) })).status === 'failed');
check('scanPath (инжектиран скан) връща резултат', (await scanPath('D:\\d', { scan: async () => ({ threat: false, code: 0 }) })).threat === false);

console.log(`\n== Общо: ${pass} успешни, ${fail} провалени ==` + (fails.length ? ' → ' + fails.join('; ') : '') + '\n');
process.exit(fail ? 1 : 0);
