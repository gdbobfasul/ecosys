// Version: 1.0252
// fields.js — поле с няколко стойности („парола 1, 2, 3…"), всяка със собствен бутон за копиране.
import { h, toast, copyText } from './dom.js';
import { t } from '../core/i18n.js';
import { persist } from '../core/storage.js';
import { valuesOf } from '../core/sync-merge.js';

const copyBtn = (get) => h('button', { class: 'copy-btn', type: 'button', title: t('copy'), 'aria-label': t('copy'), onclick: () => { copyText(get()); toast(t('copied')); } }, '⧉');

// opts: { label, secret, area, placeholder, max, extra(input) → бутон }
export function multiField(item, f, opts) {
  const list = h('div', { class: 'multi' });
  const label = (i) => opts.label + (i ? ' ' + (i + 1) : (list.children.length > 1 ? ' 1' : ''));
  const renum = () => [...list.children].forEach((r, i) => { r.firstChild.textContent = label(i); r._input.setAttribute('aria-label', label(i)); });
  function add(v) {
    const input = opts.area ? h('textarea', { maxlength: String(opts.max || 256) }) : h('input', { type: opts.secret ? 'password' : 'text', maxlength: String(opts.max || 256), placeholder: opts.placeholder || '', autocomplete: 'off' });
    input.value = v || '';
    const row = h('div', {}, h('label', {}), h('div', { class: 'copyfield' }, input,
      opts.secret ? h('button', { class: 'copy-btn', type: 'button', title: '👁', onclick: () => { input.type = input.type === 'password' ? 'text' : 'password'; } }, '👁') : null,
      opts.extra ? opts.extra(input) : null,
      copyBtn(() => input.value)));
    row._input = input;
    list.appendChild(row); renum();
    return input;
  }
  const vals = item ? valuesOf(item, f) : [];
  (vals.length ? vals : ['']).forEach(add);
  const el = h('div', {}, list, h('button', { class: 'btn ghost more', type: 'button', onclick: () => add('').focus() }, '+ ' + opts.label));
  return { el, f, was: vals, add, values: () => [...list.children].map((r) => r._input.value).filter((v) => v.trim() !== '') };
}

// Полетата → { поле: първата стойност, alts: останалите }. Предложения, дошли от синхронизиране,
// докато екранът е отворен, се запазват.
export function collect(item, fields) {
  const out = {}, alts = Object.assign({}, item && item.alts);
  for (const m of fields) {
    const v = m.values();
    for (const now of item ? valuesOf(item, m.f) : []) if (!m.was.includes(now) && !v.includes(now)) v.push(now);
    out[m.f] = v[0] || '';
    if (v.length > 1) alts[m.f] = v.slice(1); else delete alts[m.f];
  }
  out.alts = alts;
  return out;
}

// Предложенията към запис от другите табове (SSH, портфейли, мрежи…): показва ги с копиране и изтриване.
export function altsBlock(item, labels) {
  if (!item || !item.alts) return null;
  const box = h('div', {}, h('label', { text: t('alts_title') }));
  for (const f of Object.keys(item.alts)) item.alts[f].forEach((v) => {
    const input = h('input', { type: /pass|seed|private|pin/i.test(f) ? 'password' : 'text', readonly: 'readonly', value: v });
    const row = h('div', {}, h('div', { class: 'muted', style: 'margin:8px 0 4px', text: (labels && labels[f]) || f }), h('div', { class: 'copyfield' }, input,
      input.type === 'password' ? h('button', { class: 'copy-btn', title: '👁', onclick: () => { input.type = input.type === 'password' ? 'text' : 'password'; } }, '👁') : null,
      copyBtn(() => v),
      h('button', { class: 'copy-btn', title: t('delete'), onclick: async () => {
        if (!confirm(t('delete_confirm'))) return;
        const left = item.alts[f].filter((x) => x !== v);
        if (left.length) item.alts[f] = left; else delete item.alts[f];
        if (!Object.keys(item.alts).length) delete item.alts;
        await persist(); row.remove();
      } }, '🗑')));
    box.appendChild(row);
  });
  return box;
}
