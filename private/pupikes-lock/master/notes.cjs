// Version: 1.0253
/* Събраното от ИИ за уроци, които още не са написани (private/uroci-arhiv/sabrani): записките стават страници, снимките отиват при тях.
   Вижда се само в „Примерен урок“; курсистите не го получават. Напише ли се целият урок, той го заменя. */
'use strict';
const fs = require('fs'), path = require('path');
const picId = (id, p) => 'n-' + id + '-' + p;
const plain = (s) => s.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1').trim();
const lang = (t) => (/^\s*<[a-z!]/im.test(t) ? 'html' : /\b(const|let|function|console\.|document\.|=>)/.test(t) ? 'js' : /\{[^}]*:[^}]*;/.test(t) ? 'css' : 'text');
function pages(md) {
  const out = []; let page = null, code = null; const add = (b) => { if (!page) out.push(page = { title: '', blocks: [] }); page.blocks.push(b); }, end = () => page && page.blocks[page.blocks.length - 1];
  for (const l of String(md).split(/\r?\n/)) {
    if (/^\s*```/.test(l)) { if (code) { const t = code.join('\n').replace(/^\n+|\s+$/g, ''); if (t) add({ type: 'code', lang: lang(t), text: t }); code = null; } else code = []; continue; }
    if (code) { code.push(l); continue; }
    let m; if ((m = l.match(/^##\s+(.+)/))) { out.push(page = { title: plain(m[1]), blocks: [] }); continue; }
    if (/^#\s/.test(l) || !l.trim()) continue;
    if ((m = l.match(/^\s*(?:[-*]|\d+\.)\s+(.+)/))) { const b = end(); if (b && b.type === 'bullets') b.items.push(plain(m[1])); else add({ type: 'bullets', items: [plain(m[1])] }); continue; }
    add({ type: 'text', text: plain(l.replace(/^#+\s*/, '')) });
  }
  if (code && code.join('').trim()) add({ type: 'code', lang: 'text', text: code.join('\n') });
  return out.filter((p) => p.blocks.length);
}
// { slides, photos } или null, ако за урока няма нищо събрано
function notes(dir, key, id) {
  if (!dir || !/^[a-z0-9_]+$/.test(key) || !/^[\w-]+$/.test(id)) return null; const d = path.join(dir, key, id);
  let slides, photos = []; try { slides = pages(fs.readFileSync(path.join(d, 'zapiski.md'), 'utf8')); } catch { return null; } if (!slides.length) return null;
  try { photos = (JSON.parse(fs.readFileSync(path.join(d, 'danni.json'), 'utf8')).photos || []).filter((p) => p && /^[\w-]+$/.test(p.id)); } catch {}
  photos.forEach((p, i) => slides[Math.min(slides.length - 1, Math.floor(i * slides.length / photos.length))].blocks.push({ type: 'image', id: picId(id, p.id), caption: p.caption || '' }));
  return { slides, photos };
}
module.exports = { notes, pages, picId };
