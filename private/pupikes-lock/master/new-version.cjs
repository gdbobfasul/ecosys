// Version: 1.0252
// Програмата на администратора не е на сайта. Новата версия се познава по release/admin.json, който билдът пише до инсталатора.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function look(dir, version) { try { const j = JSON.parse(fs.readFileSync(path.join(dir, 'admin.json'), 'utf8')), exe = path.join(dir, path.basename(j.file)); return newer(j.version, version) && fs.statSync(exe).size === j.size ? { version: j.version, exe, sha256: j.sha256 } : null; } catch { return null; } }
const good = (u) => { try { return crypto.createHash('sha256').update(fs.readFileSync(u.exe)).digest('hex') === u.sha256; } catch { return false; } };
module.exports = { look, good };
