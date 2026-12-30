/* Pupikes-Club-Manager ⇄ пренос-бот — МОСТ (SPEC §10, изискване „връзка между двете приложения").
 * Клиентът на Lock подава задача за инсталация → тук викаме способността на пренос-бота
 * (`private/migrate-bot/app-install.mjs`), която пита локалния ИИ „без цензура" (kcy-local)
 * за официален БЕЗПЛАТЕН инсталатор, валидира (не trial/демо/платено) и — след ОДОБРЕНИЕ на
 * оператора (Р3) — инсталира. CJS мост към ESM модула чрез динамичен import. */
'use strict';
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// В готовата програма модулът е до моста (слага го билдът); в проекта е при пренос-бота.
const NEAR = path.join(__dirname, 'app-install.mjs');
const AI_INSTALL = fs.existsSync(NEAR) ? NEAR : path.join(__dirname, '..', '..', 'migrate-bot', 'app-install.mjs');
let _mod = null;
async function _load() { if (!_mod) _mod = await import(pathToFileURL(AI_INSTALL).href); return _mod; }

// Предложи инсталация (без да инсталира). Връща {ok,status:'pending'|'rejected'|'failed',proposal,...}.
// opts: { source, askAI } — askAI е инжектируем (за тест/офлайн).
async function propose(app, opts = {}) { const m = await _load(); return m.proposeInstall(app, opts); }

// Приложи след одобрение. opts: { approved:true, run, avScan }.
async function apply(proposal, opts = {}) { const m = await _load(); return m.applyInstall(proposal, opts); }

// Отделен антивирус скан по заявка (върху папка/файл/диск). Връща { threat, code, out }.
async function scan(target, opts = {}) { const m = await _load(); return m.scanPath(target, opts); }

// „Чисто“ е само при код 0. MpCmdRun връща 2 и при заплаха, и при грешка: различават се по текста.
const verdict = (s) => { const out = String((s && s.out) || '').trim().slice(-600), n = s && s.code; return n === 0 ? { status: 'done', ok: true, log: '' } : { status: 'failed', ok: false, log: (n === 2 && /threat|заплах|угроз|found/i.test(out) && !/failed with/i.test(out) ? 'THREAT ' : 'ERROR ' + n + ' ') + out }; };
module.exports = { verdict, propose, apply, scan, _modulePath: AI_INSTALL };
