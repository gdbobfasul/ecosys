// Version: 1.0253
/* Режим „Инсталация и наблюдение“ на домашен компютър. Включва го само човекът на самия компютър; докато трае, командите на клуба не питат.
   Спира сам след 1 седмица (и след рестарт брои същия срок) или с бутона „Спри“ в лентата, която през цялото време се вижда на екрана. */
'use strict';
const HOURS = 7 * 24, MAX = HOURS * 3600000;
/** get/set: докога е включен (пази се в настройките); changed(докога | 0) при всяка промяна. */
module.exports = ({ get, set, changed = () => {}, now = Date.now }) => {
  let t = null;
  const until = () => { const u = Number(get()) || 0; return u > now() && u <= now() + MAX ? u : 0; };       // преместен часовник не удължава срока
  const arm = () => { clearTimeout(t); t = null; const u = until(); if (u) { t = setTimeout(() => { if (until()) arm(); else stop(); }, Math.min(u - now() + 50, 3600000)); if (t.unref) t.unref(); } };
  const stop = () => { clearTimeout(t); t = null; if (get()) { set(0); changed(0); } };
  return { until, stop, start() { set(now() + MAX); arm(); changed(until()); return until(); }, resume() { if (until()) { arm(); changed(until()); } else stop(); } };
};
module.exports.HOURS = HOURS;
// Кои команди вкъщи не питат: нашите програми се обновяват и пускат винаги, всичко друго — докато разрешението важи (1 седмица).
module.exports.free = (job, on) => !!on || ['update', 'open'].includes(job && job.tool);
