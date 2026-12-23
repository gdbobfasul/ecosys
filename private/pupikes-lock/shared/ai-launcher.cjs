/* Pupikes-Club-Manager — авто-старт на нужната Ollama инстанция (SPEC §10, docs/AI.md).
 * Когато операторът избере ИИ от бутона (setAI) или дойде задача за инсталация, сървърът
 * се грижи избраната Ollama инстанция ДА ВЪРВИ: ако не отговаря — пуска я сам
 * (`ollama serve` с правилните OLLAMA_HOST/OLLAMA_MODELS). Чист Node (без Electron). */
'use strict';
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function parseUrl(u) {
  const m = /^https?:\/\/([^:/]+):(\d+)/.exec(String(u || ''));
  return m ? { host: m[1], port: Number(m[2]) } : { host: '127.0.0.1', port: 11434 };
}

// Жива ли е инстанцията? (бърз GET на /api/version)
function ping(url, timeoutMs) {
  const u = parseUrl(url);
  return new Promise(res => {
    const req = http.get({ host: u.host, port: u.port, path: '/api/version', timeout: timeoutMs || 1500 }, r => { r.resume(); res((r.statusCode || 0) > 0); });
    req.on('error', () => res(false));
    req.on('timeout', () => { req.destroy(); res(false); });
  });
}

// Намира ollama.exe: явно подаден → OLLAMA_EXE → %LOCALAPPDATA%\Programs\Ollama → от PATH.
function findOllamaExe(explicit) {
  const cands = [explicit, process.env.OLLAMA_EXE];
  if (process.env.LOCALAPPDATA) cands.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'));
  for (const c of cands) { if (c) { try { if (fs.existsSync(c)) return c; } catch {} } }
  return 'ollama';
}

// Грижи се инстанцията да върви. cfg: { ollamaUrl, modelsDir, exePath }.
// Връща { ok, started, error? }. Ако вече върви → { ok:true, started:false }.
async function ensureOllama(cfg) {
  cfg = cfg || {};
  const url = cfg.ollamaUrl || 'http://127.0.0.1:11434';
  if (await ping(url)) return { ok: true, started: false };
  const u = parseUrl(url);
  const env = Object.assign({}, process.env, { OLLAMA_HOST: u.host + ':' + u.port });
  if (cfg.modelsDir) env.OLLAMA_MODELS = cfg.modelsDir;
  const exe = findOllamaExe(cfg.exePath);
  try {
    const child = spawn(exe, ['serve'], { detached: true, stdio: 'ignore', env, windowsHide: true });
    child.unref();
  } catch (e) { return { ok: false, started: false, error: String((e && e.message) || e) }; }
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await ping(url)) return { ok: true, started: true }; }
  return { ok: false, started: true, error: 'timeout-starting' };
}

module.exports = { ensureOllama, ping, parseUrl, findOllamaExe };
