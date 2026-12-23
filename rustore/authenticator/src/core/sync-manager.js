// Version: 1.0252
// sync-manager.js — връзва синхронизирането със сейфа. Работи само ако човекът го е включил и сейфът е отключен.
import { session, persist, saveSettings } from './storage.js';
import { customWallets } from './wallets.js';
import { mergeVault } from './sync-merge.js';
import { SyncClient, newIdentity, SYNC_URL } from './sync.js';
import { h, toast } from '../ui/dom.js';
import { t, tf } from './i18n.js';

let client = null, listener = null, dialog = null;
export const syncState = { online: false, busy: false, message: '' };
const tell = () => { if (listener) listener(syncState); };
export function onSync(fn) { listener = fn; tell(); }

export function syncEnabled() { return !!(session.unlocked && session.sync && session.sync.on); }

export function errorText(code) {
  const key = { unreachable: 'sync_err_unreachable', refused: 'sync_err_refused', bad_number: 'sync_err_number', self: 'sync_err_number', offline: 'sync_offline' }[code];
  return t(key || 'sync_err_other');
}

// Потребителските портфейли са в настройките: еднаквите по име се водят един портфейл, липсващите се добавят.
function mergeWallets(remote) {
  const mine = customWallets(), add = [], rename = {};
  for (const w of remote.customWallets || []) {
    if (!w || !/^custom:/.test(w.key) || !w.name) continue;
    if (mine.some((m) => m.key === w.key)) continue;
    const twin = mine.concat(add).find((m) => m.name.trim().toLowerCase() === String(w.name).trim().toLowerCase());
    if (twin) rename[w.key] = twin.key;
    else add.push({ key: String(w.key), name: String(w.name).slice(0, 40), icon: '👛', color: '#5B6B8C', custom: true });
  }
  if (add.length) saveSettings({ customWallets: [...mine, ...add] });
  for (const s of remote.seeds || []) if (s && rename[s.wallet]) s.wallet = rename[s.wallet];
}

function closeDialog(v) { if (dialog) { const d = dialog; dialog = null; d.el.remove(); d.done(v); } }
function confirmCode(q) {
  closeDialog(false);
  return new Promise((done) => {
    const box = h('div', { class: 'syncbox', role: 'dialog', 'aria-modal': 'true' },
      h('h1', { style: 'font-size:1.15em;margin:0', text: t('sync_code_title') }),
      h('div', { class: 'synccode', text: q.code.slice(0, 3) + ' ' + q.code.slice(3) }),
      q.changed ? h('p', { class: 'err', style: 'margin:0', text: t('sync_changed') }) : null,
      h('p', { class: 'muted', style: 'margin:0', text: tf('sync_code_desc', q.id) }),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost', onclick: () => closeDialog(false), text: t('cancel') }),
        h('button', { class: 'btn accent', onclick: () => closeDialog(true), text: t('sync_yes') })));
    const el = h('div', { class: 'syncover' }, box);
    dialog = { el, done };
    document.body.appendChild(el);
  });
}

// Вика се при всяко отваряне на екран: пуска връзката, ако е включена.
export function syncAuto(nav) {
  if (!syncEnabled() || client) return;
  const c = client = new SyncClient({
    me: session.sync, url: (typeof window !== 'undefined' && window.__PUPIKES_SYNC_URL__) || SYNC_URL,
    save: persist,
    getData: () => ({ ...session, customWallets: customWallets() }),
    merge: async (remote) => { if (!session.unlocked) throw new Error('locked'); mergeWallets(remote); const r = mergeVault(session, remote); await persist(); return r; },
    confirm: confirmCode,
    onState: (s) => { syncState.online = s === 'online'; tell(); },
    onResult: (r) => {
      closeDialog(false);
      syncState.busy = false;
      syncState.message = r.ok || r.got ? tf('sync_done', (r.got || r).added, (r.got || r).updated) : errorText(r.error);
      if (r.error !== 'stopped') toast(syncState.message);
      if (nav.current === 'list' && session.unlocked) nav.go('list');
      tell();
    }
  });
  c.start();
}

export function syncStop() {
  const c = client; client = null;
  if (c) c.stop();
  closeDialog(false);
  syncState.online = syncState.busy = false; syncState.message = '';
}

export async function syncEnable(on, nav) {
  if (on) { if (!session.sync) session.sync = await newIdentity(); session.sync.on = true; }
  else { syncStop(); if (session.sync) session.sync.on = false; }
  await persist();
  if (on) syncAuto(nav);
}

export async function syncWith(id) {
  syncState.message = '';
  try { if (!client) throw Object.assign(new Error(), { code: 'offline' }); await client.syncWith(id); syncState.busy = true; }
  catch (e) { syncState.message = errorText(e.code); }
  tell();
}
export async function forgetPeer(id) { delete session.sync.peers[id]; await persist(); }
