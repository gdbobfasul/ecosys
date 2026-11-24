// pinduoduo-bot-launch.cjs — стартер: осигурява ЕДИН браузър с debug порт 9226 и ПОСТОЯНЕН
// профил, за да влезеш РЪЧНО в Pinduoduo (yangkeduo.com) САМО ВЕДНЪЖ (телефон/QR в приложението),
// а ботът после се закача за същата сесия при всяко пускане — едно логване, без блокировки.
//
// ВАЖНО: НЕ пипам акаунта ти — в сайта влизаш ТИ, тук, този първи път. Ботът само чете резултатите.
//
// Профил: private/pinduoduo-bot/.pdd-profile
// Пускане:  node private/pinduoduo-bot/pinduoduo-bot-launch.cjs
//           node private/pinduoduo-bot/pinduoduo-bot-launch.cjs https://mobile.yangkeduo.com/
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

const PORT = 9226;
const PROFILE = path.resolve('private/pinduoduo-bot/.pdd-profile');
fs.mkdirSync(PROFILE, { recursive: true });
const START_URL = process.argv[2] || 'https://mobile.yangkeduo.com/';

function portAlive(cb) {
  const req = http.get({ host: '127.0.0.1', port: PORT, path: '/json/version', timeout: 1500 }, (res) => { res.resume(); cb(res.statusCode === 200); });
  req.on('error', () => cb(false));
  req.on('timeout', () => { req.destroy(); cb(false); });
}
function spawnFresh() {
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  const bin = candidates.find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
  if (!bin) { console.log('Не намерих Chrome/Edge. Инсталирай Chrome.'); process.exit(1); }
  console.log('Няма отворен браузър — стартирам ЕДИН с debug порт ' + PORT + ' (профил: ' + PROFILE + ').');
  console.log('→ Влез в Pinduoduo (yangkeduo.com) САМО този първи път; после сесията се пази.');
  // Мобилен User-Agent — yangkeduo.com е МОБИЛНИЯТ домейн на Pinduoduo и дава по-чисти резултати на телефонски UA.
  const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const flags = ['--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE, '--no-first-run', '--no-default-browser-check',
    '--user-agent=' + MOBILE_UA, '--window-size=430,900'];
  const proxy = process.env.PDDBOT_PROXY;
  if (proxy) { flags.push('--proxy-server=' + proxy); console.log('→ Излаз през прокси: ' + proxy); }
  flags.push(START_URL);
  const child = spawn(bin, flags, { detached: true, stdio: 'ignore' });
  child.unref();
  console.log('✓ Браузърът е отворен (PID ' + child.pid + '). Логни се и го остави отворен между пусканията.');
}
portAlive((alive) => {
  if (alive) { console.log('✓ Вече има отворен браузър с твоята сесия (порт ' + PORT + ') — ПРЕИЗПОЛЗВАМ го.'); return; }
  spawnFresh();
});
