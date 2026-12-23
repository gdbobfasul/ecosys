import { mountLangGate as __mountLangGate } from './core/lang-gate.js';
import { LANGUAGES as __LG_L, getLang as __LG_G, setLang as __LG_S } from './core/i18n.js';
__mountLangGate({ languages: __LG_L, current: __LG_G(), setLang: __LG_S });
enforceLicense('authenticator', 'rustore'); // лог на инсталация СЛЕД езика (rustore билд)
// Version: 1.0252
import { enforceLock } from './core/lock.js';
import { mountEcosystem } from './core/ecosystem.js';
import { playIntro } from './core/intro.js';
import { startPromoAds } from './core/promo-ads.js';
import { mountHelp } from './core/help.js';
import { mountPrivacyLink } from './core/legal.js';
import { mountLegalGate } from './core/legal-gate.js';
import { enforceLicense } from './core/license.js';
// ВГРАДЕН режим (?embedded=1): аутентикаторът живее КАТО ИНСТРУМЕНТ вътре в „Pupikes Toolkit"
// (iframe). Обвиващото приложение вече има интро/реклами/правен екран/долна лента → тук се
// пропускат, за да не излизат двойно. Самостоятелното приложение остава непроменено.
const PUPIKES_EMBEDDED = /(^|[?&])embedded=1/.test(location.search);
enforceLock();
if (!PUPIKES_EMBEDDED) {
  mountEcosystem('authenticator'); // „Още от Pupikes" showcase
  playIntro(); // кратко „Pupikes" интро при старт
  startPromoAds('authenticator'); // реклами: старт (след интрото) + среда + край (PUPIKES_END_AD)
  mountHelp('authenticator'); // универсален бутон „Помощ" (анонимен доклад → портал) // 4-дневно пробно заключване (виж core/lock.js)
  mountPrivacyLink('authenticator'); // footer линк към политиката (Huawei 7.1) + заявка за изтриване на акаунт
  mountLegalGate('authenticator'); // ЕКРАН 3: задължителни политики/предупреждения + отметка (стандарт)
} else {
  // скрий долната Pupikes лента (pupikes-bar се самомонтира при import от другите модули)
  const st = document.createElement('style');
  st.textContent = '#pupikes-bar{display:none !important} body{padding-bottom:0 !important}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st));
  if (document.head) document.head.appendChild(st);
}
// main.js — входна точка и рутер на „Pupikes Authenticator".
// Поток при старт:
//   1) още не е избран език → екран за избор на език (15-те езика);
//   2) няма сейф → екран за създаване на master парола;
//   3) има сейф → екран за отключване (парола/биометрия);
//   4) отключено → списък с кодовете.
// Авто-заключване: при бездействие сейфът се заключва и тайните се чистят от паметта.
import { THEME } from './theme.js';
import { CSS } from './ui/styles.js';
import { applyDir, hasLangChosen } from './core/i18n.js';
import { hasVault, loadSettings, session, lock, autoLockSeconds } from './core/storage.js';

import { renderLanguage } from './screens/language.js';
import { renderSetup } from './screens/setup.js';
import { renderUnlock } from './screens/unlock.js';
import { renderList } from './screens/list.js';
import { renderAdd } from './screens/add.js';
import { renderEdit } from './screens/edit.js';
import { renderSettings } from './screens/settings.js';
import { renderDups } from './screens/dups.js';
import { renderCollectionAdd } from './screens/collection-add.js';
import { renderCollectionView } from './screens/collection-view.js';
import { renderPasswordEdit } from './screens/password-edit.js';
import { renderSeedEdit } from './screens/seed-edit.js';
import { renderSshEdit } from './screens/ssh-edit.js';
import { renderNetworkEdit } from './screens/network-edit.js';
import { renderTokenEdit } from './screens/token-edit.js';
import { renderSearch } from './screens/search.js';
// 11.09.2026 — таб „Защита": одит на сигурността, проверка на адрес (фишинг), наследство.
import { renderAudit } from './screens/audit.js';
import { renderUrlCheck } from './screens/urlcheck.js';
import { renderLegacy } from './screens/legacy.js';
// 19.09.2026 — таб „Инструменти": офлайн средства за сигурност (сила на парола, генератор, списък).
import { renderTools } from './screens/tools.js';
// Синхронизиране с друго такова приложение (по избор, шифровано от край до край).
import { renderSync } from './screens/sync.js';
import { syncAuto, syncStop } from './core/sync-manager.js';

// --- Инжектиране на стилове + цветовете на темата като CSS променливи ---
function injectStyles() {
  const root = document.documentElement;
  root.style.setProperty('--bg', THEME.bg);
  root.style.setProperty('--bgCard', THEME.bgCard);
  root.style.setProperty('--bgInput', THEME.bgInput);
  root.style.setProperty('--text', THEME.text);
  root.style.setProperty('--textDim', THEME.textDim);
  root.style.setProperty('--border', THEME.border);
  root.style.setProperty('--primary', THEME.primary);
  root.style.setProperty('--accent', THEME.accent);
  root.style.setProperty('--danger', THEME.danger);
  root.style.setProperty('--warn', THEME.warn);
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
}

const SCREENS = {
  language: renderLanguage,
  setup: renderSetup,
  unlock: renderUnlock,
  list: renderList,
  add: renderAdd,
  edit: renderEdit,
  settings: renderSettings,
  dups: renderDups,
  'collection-add': renderCollectionAdd,
  'collection-view': renderCollectionView,
  'password-edit': renderPasswordEdit,
  'seed-edit': renderSeedEdit,
  'ssh-edit': renderSshEdit,
  'network-edit': renderNetworkEdit,
  'token-edit': renderTokenEdit,
  search: renderSearch,
  audit: renderAudit,
  urlcheck: renderUrlCheck,
  legacy: renderLegacy,
  tools: renderTools,
  sync: renderSync
};

// Навигационен обект, подаван на всеки екран.
export const nav = {
  current: null,
  go(screen, data) {
    this.current = screen;
    const root = document.getElementById('app');
    const fn = SCREENS[screen];
    if (fn) fn(root, this, data);
    syncAuto(this);
    resetLockTimer();
  },
  // Решава кой екран да покаже според състоянието.
  start() {
    if (!hasLangChosen()) return this.go('language');
    if (!hasVault()) return this.go('setup');
    if (!session.unlocked) return this.go('unlock');
    return this.go('list');
  },
  lock() {
    syncStop();
    lock();
    this.go('unlock');
  }
};

// --- Авто-заключване при бездействие ---
let lockTimer = null;
let lastActivityAt = Date.now();   // за проверка при връщане на фокуса (таймерите на заден план спят)
function resetLockTimer() {
  if (lockTimer) { clearTimeout(lockTimer); lockTimer = null; }
  lastActivityAt = Date.now();
  const sec = autoLockSeconds();
  if (!session.unlocked || !sec || sec <= 0) return;
  lockTimer = setTimeout(() => {
    if (session.unlocked) nav.lock();
  }, sec * 1000);
}

function bootstrap() {
  injectStyles();
  applyDir();
  // Активността нулира таймера за заключване.
  ['pointerdown', 'keydown'].forEach((ev) =>
    window.addEventListener(ev, () => { if (session.unlocked) resetLockTimer(); }, { passive: true }));
  // Поведение при отиване на заден план (смяна на приложението). НО не и докато нативен
  // file-picker е активен (той изкарва апа на заден план; иначе трезорът се заключва насред
  // импорт → „locked").
  //   • lockOnBlur: true (подразбиране) → заключва ВЕДНАГА при загуба на фокус;
  //   • lockOnBlur: false → НЕ заключва при смяна на приложението: важи САМО таймаутът за
  //     бездействие. Понеже таймерите спят на заден план, при ВРЪЩАНЕ на фокуса проверяваме
  //     колко е минало от последното действие — изтекъл таймаут → заключва чак тогава.
  document.addEventListener('visibilitychange', () => {
    const sec = autoLockSeconds();
    if (document.hidden && session.unlocked && !window.__PUPIKES_SUSPEND_LOCK__) {
      if (!sec || sec <= 0) return;                       // „никога" → не заключваме
      if (loadSettings().lockOnBlur === false) return;    // изборът: без заключване при смяна
      nav.lock();
    } else if (!document.hidden && session.unlocked) {
      if (sec && sec > 0 && (Date.now() - lastActivityAt) >= sec * 1000) nav.lock();
      else resetLockTimer();                              // подновяваме таймера след връщане
    }
  });
  nav.start();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else {
  bootstrap();
}
