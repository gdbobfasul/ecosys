/* Pupikes-Club-Manager — RELAY (сървърна част, headless). Върви като услуга на KCY сървъра.
 * Това е `LockServer` без Electron: клиентските агенти се връзват тук (вграден адрес → zero-touch,
 * много машини без ръчна настройка), а операторският GUI се връзва като КОНТРОЛНА връзка
 * (`control-hello` + парола → получава списъка, праща `cmd`). Инсталира се от точка 2 (сървърна част).
 *
 *   PUPIKES_LOCK_OPERATOR_PASSWORD (private/configs/.env) — паролата на оператора (мин. 12 знака; без нея контролът е изключен)
 *   PL_RELAY_PORT (7711) · PL_RELAY_DATA (~/.pupikes-lock-relay.json) */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { LockServer } = require('../master/server.cjs');

const PORT = Number(process.env.PL_RELAY_PORT || 7711);
const DATA = process.env.PL_RELAY_DATA || path.join(os.homedir(), '.pupikes-lock-relay.json');

function load() { try { return JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch { return {}; } }
let saveT = null;
function saveStore() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { fs.writeFileSync(DATA, JSON.stringify(server.store)); } catch (e) { console.error('запис:', e.message); } }, 300);
}

const server = new LockServer({ store: load(), saveStore, onChange: () => {}, controlPassword: process.env.PUPIKES_LOCK_OPERATOR_PASSWORD });
if (!server._controlHash) console.warn('PUPIKES_LOCK_OPERATOR_PASSWORD липсва или е под 12 знака → отдалеченото управление е ИЗКЛЮЧЕНО (агентите работят).');
new (require('./hub.cjs').Hub)(server, { file: path.join(path.dirname(DATA), path.basename(DATA, '.json') + '-hub.json') });               // домашните компютри ⇄ програмата на администратора
server.start(PORT);
console.log(`Pupikes-Club-Manager relay слуша на :${PORT} · данни: ${DATA}`);
process.on('SIGINT', () => { try { server.stop(); } catch {} process.exit(0); });
process.on('SIGTERM', () => { try { server.stop(); } catch {} process.exit(0); });

module.exports = { server };
