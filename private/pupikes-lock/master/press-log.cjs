// Version: 1.0253
/* Дневник на трите бутона над списъка (Обнови всички офис / домашни, Заключи/Отключи всички): кой, кога и как е натиснат.
   За времето на тестване; пази последните ~2000 реда в butoni.log в папката с данни на -admin. */
'use strict';
const fs = require('fs'), path = require('path');
const NAMES = { uaOffice: 'Обнови всички офис', uaHome: 'Обнови всички домашни', lock: 'Заключи всички', unlock: 'Отключи всички' }, HOW = { mouse: 'мишка/докосване', key: 'клавиатура', code: 'НЕ от човек (програмно)' };
module.exports = (dir, now = () => new Date()) => (q, who) => {
  if (!NAMES[q.button]) return { ok: false }; const f = path.join(dir, 'butoni.log'), d = now(), z = (n) => String(n).padStart(2, '0'), num = (x) => Math.round(Number(x)) || 0;
  const line = `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}  ${NAMES[q.button]}  · ${HOW[q.how] || '?'}${q.how === 'mouse' ? ` (${num(q.x)}, ${num(q.y)})` : ''} · ${who.phone ? 'от телефон' : 'от този компютър'}\n`;
  try { if (fs.existsSync(f) && fs.statSync(f).size > 400000) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').split('\n').slice(-1000).join('\n')); fs.appendFileSync(f, line); return { ok: true }; } catch { return { ok: false }; }
};
