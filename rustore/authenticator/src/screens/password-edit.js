// Version: 1.0252
// password-edit.js — запис в таб „Пароли". Всяко поле може да има няколко стойности (парола 1, 2, 3…)
// и до всяка има бутон за копиране: така се влиза в сайт, като се копират едно по едно.
import { h, mount, toast } from '../ui/dom.js';
import { t } from '../core/i18n.js';
import { addPassword, updatePassword, deletePassword } from '../core/storage.js';
import { multiField, collect } from '../ui/fields.js';
import { pickBinaryFile } from '../core/filepick.js';
import { loadJsQR } from './collection-add.js';

async function readQr() {
  const picked = await pickBinaryFile('image/*');
  if (!picked || !picked.dataUrl) return '';
  const img = await new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = picked.dataUrl; });
  const jsQR = img && await loadJsQR();
  if (!jsQR) return '';
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  const found = jsQR(d.data, d.width, d.height);
  if (!found || !found.data) { toast(t('pw_qr_none')); return ''; }
  return found.data;
}
async function showQr(text) {
  if (!text) return;
  let url; try { url = await (await import('qrcode')).default.toDataURL(text, { width: 480, margin: 2 }); } catch (_) { toast(t('pw_qr_none')); return; }
  const over = h('div', { class: 'syncover', onclick: () => over.remove() }, h('img', { src: url, class: 'qrimg', alt: t('pw_qr') }));
  document.body.appendChild(over);
}

export function renderPasswordEdit(root, nav, item) {
  const editing = !!(item && item.id);
  const f = (key, opts) => multiField(item, key, opts);
  const title = f('title', { label: t('pw_place') });
  const login = f('login', { label: t('pw_login'), placeholder: 'me@example.com' });
  const password = f('password', { label: t('password'), secret: true });
  const email = f('email', { label: t('pw_email') });
  const keyword = f('keyword', { label: t('pw_keyword') });
  const note = f('note', { label: t('note'), area: true });
  const qr = f('qr', { label: t('pw_qr'), max: 4000, extra: (input) => h('button', { class: 'copy-btn', type: 'button', title: t('pw_qr'), onclick: () => showQr(input.value) }, '▦') });
  const secret = f('otherCode', { label: t('pw_secret'), secret: true });
  const url = f('url', { label: t('pw_link'), placeholder: 'https://…' });
  const all = [title, login, password, email, keyword, note, qr, secret, url];
  const err = h('div', { class: 'err' });

  const upload = h('button', { class: 'btn ghost more', type: 'button', onclick: async () => {
    const text = await readQr(); if (!text) return;
    const empty = [...qr.el.querySelectorAll('input')].find((i) => !i.value);
    if (empty) empty.value = text; else qr.add(text);
  } }, '🖼 ' + t('upload_file'));

  const save = async () => {
    if (!title.values().length) { err.textContent = t('title_required'); return; }
    const data = collect(item, all);
    if (editing) await updatePassword(item.id, data); else await addPassword(data);
    nav.go('list');
  };
  const remove = async () => { if (!confirm(t('delete_confirm'))) return; await deletePassword(item.id); nav.go('list'); };

  mount(root,
    h('div', { class: 'topbar' },
      h('button', { class: 'icon-btn', onclick: () => nav.go('list') }, '←'),
      h('h1', { text: editing ? t('edit_title') : t('pwd_add_title') })),
    h('div', { class: 'content' }, ...all.slice(0, 7).map((m) => m.el), upload, secret.el, url.el, err,
      h('button', { class: 'btn accent', onclick: save, text: t('save') }),
      editing ? h('button', { class: 'btn danger', onclick: remove, text: t('delete') }) : null));
}
