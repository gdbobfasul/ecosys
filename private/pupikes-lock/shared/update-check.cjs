/* Pupikes-Lock — проверка за нова версия (SPEC §11). Чисто + инжектируем fetch → тестваемо.
 * Клиентът при старт и веднъж седмично пита сървъра за version.json; ако има по-висок номер — тегли. */
'use strict';

function parseVer(v) { return String(v || '').split('.').map(n => parseInt(n, 10) || 0); }
function isNewer(current, latest) {
  const a = parseVer(current), b = parseVer(latest), n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) { const x = a[i] || 0, y = b[i] || 0; if (y > x) return true; if (y < x) return false; }
  return false;
}

// Връща {available, version, url, reason?}. fetchImpl е инжектируем (по подразбиране глобалния fetch).
async function checkForUpdate(currentVersion, { url, fetchImpl } = {}) {
  const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
  if (!f || !url) return { available: false, reason: 'no-fetch-or-url' };
  try {
    const res = await f(url);
    if (!res.ok) return { available: false, reason: 'http-' + res.status };
    const j = await res.json();
    const latest = j.version; const dl = j.url || j.download || null;
    if (latest && isNewer(currentVersion, latest)) return { available: true, version: latest, url: dl };
    return { available: false, version: latest };
  } catch (e) { return { available: false, reason: String(e.message || e) }; }
}

module.exports = { isNewer, checkForUpdate };
