// Version: 1.0252
// sync.js — екранът „Синхронизация": горе моят номер, долу номерът на другото приложение,
// между тях двупосочна стрелка и бутонът „Синхронизирай с".
import { h, mount, toast, copyText } from '../ui/dom.js';
import { t } from '../core/i18n.js';
import { session } from '../core/storage.js';
import { syncEnabled, syncEnable, syncWith, onSync, forgetPeer } from '../core/sync-manager.js';

export function renderSync(root, nav) {
  const topbar = h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn', onclick: () => { onSync(null); nav.go('list'); } }, '←'),
    h('h1', { text: t('sync_title') }));
  const notes = [h('p', { class: 'muted', text: t('sync_hint') }), h('p', { class: 'muted', text: '🔒 ' + t('sync_enc') })];

  if (!syncEnabled()) {
    onSync(null);
    mount(root, topbar, h('div', { class: 'content' }, ...notes,
      h('button', { class: 'btn accent', id: 'syncEnable', onclick: async (e) => { e.target.disabled = true; await syncEnable(true, nav); renderSync(root, nav); }, text: t('sync_enable') })));
    return;
  }

  const me = h('input', { type: 'text', id: 'syncMe', class: 'syncnum', readonly: 'readonly', dir: 'ltr', 'aria-label': t('sync_this'), value: session.sync.id,
    onclick: () => { copyText(me.value); toast(t('copied')); } });
  const peers = Object.entries(session.sync.peers || {}).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  const other = h('input', { type: 'text', id: 'syncOther', class: 'syncnum', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr', placeholder: '0000000000', 'aria-label': t('sync_other'),
    value: peers.length ? peers[0][0] : '',
    oninput: () => { other.value = other.value.replace(/\D/g, '').slice(0, 10); } });
  const go = h('button', { class: 'btn accent', id: 'syncGo', style: 'margin:0', onclick: () => syncWith(other.value), text: t('sync_btn') });
  other.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !go.disabled) go.click(); });
  const state = h('div', { class: 'muted', style: 'text-align:center' });
  const msg = h('div', { id: 'syncMsg', role: 'status', style: 'text-align:center;font-weight:700;margin-top:14px;min-height:1.4em' });

  const known = peers.map(([id, p]) => h('div', { class: 'entry' },
    h('div', { class: 'info', style: 'cursor:pointer', onclick: () => { other.value = id; } },
      h('div', { class: 'issuer', dir: 'ltr', text: id }), h('div', { class: 'acct', text: p.at ? new Date(p.at).toLocaleString() : '' })),
    h('button', { class: 'copy-btn', title: t('delete'), onclick: async () => { await forgetPeer(id); renderSync(root, nav); } }, '🗑')));

  mount(root, topbar, h('div', { class: 'content' },
    state,
    h('label', { text: t('sync_this') }), me,
    h('div', { class: 'syncmid' }, h('span', { class: 'syncarrow', 'aria-hidden': 'true' }, '⇅'), go),
    h('label', { text: t('sync_other') }), other,
    msg, ...notes,
    known.length ? h('label', { text: t('sync_known') }) : null, ...known,
    h('button', { class: 'btn ghost', onclick: async () => { await syncEnable(false, nav); renderSync(root, nav); }, text: t('sync_disable') })));

  onSync((s) => {
    if (!me.isConnected) return;
    me.value = session.sync ? session.sync.id : '';
    state.textContent = (s.online ? '🟢 ' + t('sync_online') : '⚪ ' + t('sync_offline'));
    go.disabled = !s.online || s.busy;
    msg.textContent = s.busy ? t('sync_running') : s.message;
  });
}
