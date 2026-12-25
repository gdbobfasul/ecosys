// Version: 1.0252
/* Проверка на упражненията. Един и същ код в Install-n-Learn (веднага на екрана) и в програмата на администратора (наново, преди да се запише):
   резултат, подправен на компютъра на курсиста, не минава. Видове: choice избор, write писмен отговор, dict диктовка, order подреждане,
   type машинопис, free свободен отговор (оценява го администраторът). */
(function (root) {
  'use strict';
  const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/ё/g, 'е').replace(/[’‘`´]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/\s+/g, ' ').trim();
  const variants = (a) => [a, ...String(a).split(/\s*[\/;]\s*/), String(a).replace(/\([^)]*\)/g, ' ')].map(norm).filter(Boolean);
  function distance(a, b) {                                  // брой грешни, липсващи и излишни знаци
    let p = Array.from({ length: b.length + 1 }, (_x, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  }
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  function typing(ex, v) {
    const want = flat(ex.a), got = flat(v && v.text).slice(0, want.length * 2), sec = Math.max(1, Number(v && v.sec) || 0), miss = distance(want, got);
    return { acc: Math.max(0, Math.round(1000 * (1 - miss / Math.max(1, want.length))) / 10), cpm: got ? Math.min(1500, Math.round(got.length * 60 / sec)) : 0, miss };
  }
  function check(ex, v) {
    if (ex.type === 'free') return null;
    if (ex.type === 'type') { const t = typing(ex, v); return t.acc >= ex.acc && t.cpm >= (ex.cpm || 0); }
    if (ex.type === 'choice') return v != null && flat(v) === flat(ex.a);        // кодът се сравнява точно: x+1 и x-1 не са едно и също
    if (ex.exact) return flat(v).toLowerCase() === flat(ex.a).toLowerCase();
    return !!norm(v) && variants(ex.a).includes(norm(v));
  }
  // given: отговорите по реда на упражненията; { skip: true } = нямаше глас за диктовката
  function score(list, given) {
    let right = 0, total = 0, skipped = 0, best = null; const ok = [];
    (list || []).forEach((ex, i) => {
      const v = (given || [])[i], r = check(ex, v); if (r === null) return ok.push(null);
      if (ex.type === 'dict' && v && v.skip) { skipped++; return ok.push(null); }
      total++; if (r) right++; ok.push(r);
      if (ex.type === 'type') { const t = typing(ex, v); if (!best || t.cpm * t.acc > best.cpm * best.acc) best = t; }
    });
    return { right, total, skipped, percent: total ? Math.round(100 * right / total) : null, ok, cpm: best ? best.cpm : null, acc: best ? best.acc : null };
  }
  const api = { norm, check, score, typing, distance };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.GRADE = api;
})(typeof window !== 'undefined' ? window : globalThis);
