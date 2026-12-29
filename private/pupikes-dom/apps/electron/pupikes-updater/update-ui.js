// Version: 1.0253
// Автоматичен ъпдейт — ЕДИН екран за всички приложения (телефон и компютър). Не се импортира от приложенията:
// нативната част го вкарва във всяка заредена страница и дава window.PupikesUpdater (info/setMode/check/install/tick).
(function () {
  'use strict';
  var U = window.PupikesUpdater;
  if (!U || window.__pupikesUpdateUi || window.top !== window || !document.body) return;
  window.__pupikesUpdateUi = 1;

  var T = {
    btn:    { bg:'Ъпдейт', ru:'Обновления', uk:'Оновлення', en:'Updates', de:'Updates', fr:'Mises à jour', es:'Actualizar', it:'Aggiorna', pt:'Atualizar', ar:'التحديثات', hi:'अपडेट', ja:'更新', ky:'Жаңыртуу', 'zh-Hant':'更新' },
    title:  { bg:'Автоматичен ъпдейт', ru:'Автоматическое обновление', uk:'Автоматичне оновлення', en:'Automatic updates', de:'Automatische Updates', fr:'Mises à jour automatiques', es:'Actualización automática', it:'Aggiornamento automatico', pt:'Atualização automática', ar:'التحديث التلقائي', hi:'स्वचालित अपडेट', ja:'自動更新', ky:'Автоматтык жаңыртуу', 'zh-Hant':'自動更新' },
    half:   { bg:'На всеки половин час', ru:'Каждые полчаса', uk:'Кожні пів години', en:'Every half hour', de:'Jede halbe Stunde', fr:'Toutes les demi-heures', es:'Cada media hora', it:'Ogni mezz’ora', pt:'A cada meia hora', ar:'كل نصف ساعة', hi:'हर आधे घंटे में', ja:'30分ごと', ky:'Ар жарым саатта', 'zh-Hant':'每半小時' },
    daily:  { bg:'Всеки ден', ru:'Каждый день', uk:'Щодня', en:'Every day', de:'Täglich', fr:'Chaque jour', es:'Cada día', it:'Ogni giorno', pt:'Todos os dias', ar:'كل يوم', hi:'हर दिन', ja:'毎日', ky:'Күн сайын', 'zh-Hant':'每天' },
    weekly: { bg:'Всяка събота', ru:'Каждую субботу', uk:'Щосуботи', en:'Every Saturday', de:'Jeden Samstag', fr:'Chaque samedi', es:'Cada sábado', it:'Ogni sabato', pt:'Todos os sábados', ar:'كل يوم سبت', hi:'हर शनिवार', ja:'毎週土曜日', ky:'Ар ишемби', 'zh-Hant':'每週六' },
    monthly:{ bg:'На 1-во число от месеца', ru:'1-го числа каждого месяца', uk:'1-го числа щомісяця', en:'On the 1st of the month', de:'Am 1. des Monats', fr:'Le 1er du mois', es:'El día 1 de cada mes', it:'Il 1º del mese', pt:'No dia 1 de cada mês', ar:'في اليوم الأول من الشهر', hi:'महीने की 1 तारीख को', ja:'毎月1日', ky:'Ар айдын 1-күнү', 'zh-Hant':'每月1日' },
    off:    { bg:'Изключен', ru:'Выключено', uk:'Вимкнено', en:'Off', de:'Aus', fr:'Désactivé', es:'Desactivada', it:'Disattivato', pt:'Desativada', ar:'متوقف', hi:'बंद', ja:'オフ', ky:'Өчүк', 'zh-Hant':'關閉' },
    when:   { bg:'Дневната, седмичната и месечната проверка са в 3:00 през нощта или при първото пускане след това.', ru:'Ежедневная, еженедельная и ежемесячная проверка — в 3:00 ночи или при первом запуске после этого.', uk:'Щоденна, щотижнева та щомісячна перевірка — о 3:00 ночі або під час першого запуску після цього.', en:'Daily, weekly and monthly checks run at 3:00 at night, or the first time you open the app after that.', de:'Tägliche, wöchentliche und monatliche Prüfungen laufen um 3:00 Uhr nachts oder beim ersten Start danach.', fr:'Les vérifications quotidiennes, hebdomadaires et mensuelles ont lieu à 3 h du matin ou à la première ouverture ensuite.', es:'Las comprobaciones diarias, semanales y mensuales se hacen a las 3:00 de la madrugada o al abrir la app por primera vez después.', it:'I controlli giornalieri, settimanali e mensili avvengono alle 3:00 di notte o alla prima apertura successiva.', pt:'As verificações diárias, semanais e mensais são às 3:00 da madrugada ou na primeira abertura depois disso.', ar:'يتم التحقق اليومي والأسبوعي والشهري الساعة 3:00 ليلاً أو عند أول تشغيل بعد ذلك.', hi:'दैनिक, साप्ताहिक और मासिक जाँच रात 3:00 बजे या उसके बाद पहली बार खोलने पर होती है।', ja:'毎日・毎週・毎月の確認は深夜3時、またはその後最初に開いたときに行います。', ky:'Күндүк, жумалык жана айлык текшерүү түнкү 3:00дө же андан кийинки биринчи ачууда болот.', 'zh-Hant':'每天、每週和每月的檢查在凌晨 3:00 進行，或在之後首次開啟時進行。' },
    check:  { bg:'Провери сега', ru:'Проверить сейчас', uk:'Перевірити зараз', en:'Check now', de:'Jetzt prüfen', fr:'Vérifier maintenant', es:'Comprobar ahora', it:'Controlla ora', pt:'Verificar agora', ar:'تحقق الآن', hi:'अभी जाँचें', ja:'今すぐ確認', ky:'Азыр текшерүү', 'zh-Hant':'立即檢查' },
    checking:{ bg:'Проверявам…', ru:'Проверяю…', uk:'Перевіряю…', en:'Checking…', de:'Wird geprüft…', fr:'Vérification…', es:'Comprobando…', it:'Controllo…', pt:'A verificar…', ar:'جارٍ التحقق…', hi:'जाँच हो रही है…', ja:'確認中…', ky:'Текшерилүүдө…', 'zh-Hant':'檢查中…' },
    downloading:{ bg:'Тегля новата версия', ru:'Загружаю новую версию', uk:'Завантажую нову версію', en:'Downloading the new version', de:'Neue Version wird geladen', fr:'Téléchargement de la nouvelle version', es:'Descargando la nueva versión', it:'Scarico la nuova versione', pt:'A transferir a nova versão', ar:'جارٍ تنزيل الإصدار الجديد', hi:'नया संस्करण डाउनलोड हो रहा है', ja:'新しいバージョンをダウンロード中', ky:'Жаңы версия жүктөлүүдө', 'zh-Hant':'正在下載新版本' },
    latest: { bg:'Имаш последната версия.', ru:'У вас последняя версия.', uk:'У вас остання версія.', en:'You have the latest version.', de:'Du hast die neueste Version.', fr:'Vous avez la dernière version.', es:'Tienes la última versión.', it:'Hai la versione più recente.', pt:'Tem a versão mais recente.', ar:'لديك أحدث إصدار.', hi:'आपके पास नवीनतम संस्करण है।', ja:'最新バージョンです。', ky:'Сизде акыркы версия.', 'zh-Hant':'已是最新版本。' },
    ready:  { bg:'Има нова версия', ru:'Есть новая версия', uk:'Є нова версія', en:'A new version is available', de:'Neue Version verfügbar', fr:'Nouvelle version disponible', es:'Hay una nueva versión', it:'È disponibile una nuova versione', pt:'Há uma nova versão', ar:'يتوفر إصدار جديد', hi:'नया संस्करण उपलब्ध है', ja:'新しいバージョンがあります', ky:'Жаңы версия бар', 'zh-Hant':'有新版本' },
    install:{ bg:'Обнови сега', ru:'Обновить сейчас', uk:'Оновити зараз', en:'Update now', de:'Jetzt aktualisieren', fr:'Mettre à jour', es:'Actualizar ahora', it:'Aggiorna ora', pt:'Atualizar agora', ar:'حدّث الآن', hi:'अभी अपडेट करें', ja:'今すぐ更新', ky:'Азыр жаңыртуу', 'zh-Hant':'立即更新' },
    installing:{ bg:'Инсталирам…', ru:'Устанавливаю…', uk:'Встановлюю…', en:'Installing…', de:'Wird installiert…', fr:'Installation…', es:'Instalando…', it:'Installazione…', pt:'A instalar…', ar:'جارٍ التثبيت…', hi:'इंस्टॉल हो रहा है…', ja:'インストール中…', ky:'Орнотулууда…', 'zh-Hant':'安裝中…' },
    store:  { bg:'Отвори магазина', ru:'Открыть магазин', uk:'Відкрити магазин', en:'Open the store', de:'Store öffnen', fr:'Ouvrir la boutique', es:'Abrir la tienda', it:'Apri lo store', pt:'Abrir a loja', ar:'افتح المتجر', hi:'स्टोर खोलें', ja:'ストアを開く', ky:'Дүкөндү ачуу', 'zh-Hant':'開啟商店' },
    error:  { bg:'Не стана. Ще опитам пак по-късно.', ru:'Не получилось. Попробую позже.', uk:'Не вдалося. Спробую пізніше.', en:'That did not work. I will try again later.', de:'Hat nicht geklappt. Neuer Versuch später.', fr:'Échec. Nouvel essai plus tard.', es:'No funcionó. Lo intentaré más tarde.', it:'Non riuscito. Riproverò più tardi.', pt:'Não resultou. Tento mais tarde.', ar:'لم ينجح ذلك. سأحاول لاحقًا.', hi:'नहीं हो पाया। बाद में फिर कोशिश होगी।', ja:'失敗しました。後で再試行します。', ky:'Болбой калды. Кийин кайра аракет кылам.', 'zh-Hant':'未成功，稍後再試。' },
    later:  { bg:'По-късно', ru:'Позже', uk:'Пізніше', en:'Later', de:'Später', fr:'Plus tard', es:'Más tarde', it:'Più tardi', pt:'Mais tarde', ar:'لاحقًا', hi:'बाद में', ja:'後で', ky:'Кийин', 'zh-Hant':'稍後' },
    managed:{ bg:'Задава се от Pupikes-Manager за всички програми.', ru:'Задаётся в Pupikes-Manager для всех программ.', uk:'Задається в Pupikes-Manager для всіх програм.', en:'Set in Pupikes-Manager for all programs.', de:'Wird in Pupikes-Manager für alle Programme festgelegt.', fr:'Réglé dans Pupikes-Manager pour tous les programmes.', es:'Se ajusta en Pupikes-Manager para todos los programas.', it:'Si imposta in Pupikes-Manager per tutti i programmi.', pt:'Definido no Pupikes-Manager para todos os programas.', ar:'يُضبط من Pupikes-Manager لجميع البرامج.', hi:'सभी प्रोग्रामों के लिए Pupikes-Manager में सेट होता है।', ja:'すべてのプログラムについて Pupikes-Manager で設定します。', ky:'Бардык программалар үчүн Pupikes-Manager ичинде коюлат.', 'zh-Hant':'由 Pupikes-Manager 為所有程式統一設定。' },
    global: { bg:'Важи за всички програми в Pupikes-Manager.', ru:'Действует для всех программ в Pupikes-Manager.', uk:'Діє для всіх програм у Pupikes-Manager.', en:'Applies to all programs in Pupikes-Manager.', de:'Gilt für alle Programme in Pupikes-Manager.', fr:'S’applique à tous les programmes de Pupikes-Manager.', es:'Se aplica a todos los programas de Pupikes-Manager.', it:'Vale per tutti i programmi in Pupikes-Manager.', pt:'Aplica-se a todos os programas do Pupikes-Manager.', ar:'يسري على جميع البرامج في Pupikes-Manager.', hi:'Pupikes-Manager के सभी प्रोग्रामों पर लागू।', ja:'Pupikes-Manager のすべてのプログラムに適用されます。', ky:'Pupikes-Manager ичиндеги бардык программаларга тиешелүү.', 'zh-Hant':'適用於 Pupikes-Manager 中的所有程式。' },
    close:  { bg:'Затвори', ru:'Закрыть', uk:'Закрити', en:'Close', de:'Schließen', fr:'Fermer', es:'Cerrar', it:'Chiudi', pt:'Fechar', ar:'إغلاق', hi:'बंद करें', ja:'閉じる', ky:'Жабуу', 'zh-Hant':'關閉視窗' }
  };
  function norm(l) {
    l = String(l || ''); if (/^zh/i.test(l)) return 'zh-Hant';
    l = l.slice(0, 2).toLowerCase(); return T.btn[l] ? l : '';
  }
  // Езикът на приложението: ключ „<ап>.lang" в localStorage (половината приложения не сменят <html lang>).
  function lang() {
    var own = '', fps = '';
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k === 'fps.lang') fps = norm(localStorage.getItem(k));
        else if (/(\.|-)lang$/.test(k)) own = own || norm(localStorage.getItem(k));
      }
    } catch (e) {}
    return own || fps || norm(document.documentElement.lang) || norm(navigator.language) || 'en';
  }
  function t(k) { return T[k][lang()] || T[k].en; }
  function info(src) { try { return JSON.parse((src || U).info()) || {}; } catch (e) { return {}; } }
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }

  var FONT = 'font-family:system-ui,"Segoe UI",Roboto,sans-serif;';
  var BTN = 'flex:1;min-height:44px;padding:10px 14px;border:0;border-radius:10px;font:600 15px system-ui,"Segoe UI",Roboto,sans-serif;cursor:pointer;';
  var P = U;      // за кого е отвореният прозорец: самата програма или (в Pupikes-Manager) някоя от другите
  var panel = null, msg = null, act = null, ver = null, banner = null, dismissed = '';

  function statusText(s) {
    if (s.status === 'downloading') return t('downloading') + ' · ' + (s.progress || 0) + '%';
    if (s.status === 'ready' || s.status === 'store') return t('ready') + (s.latest ? ': ' + s.latest : '');
    return T[s.status] ? t(s.status) : '';
  }
  function refresh() {
    var s = info(panel ? P : U);
    if (panel) {
      msg.textContent = statusText(s); if (s.version) ver.textContent = 'v' + s.version;
      var can = s.status === 'ready' || s.status === 'store', busy = /^(checking|downloading|installing)$/.test(s.status) || (s.managed && s.mode === 'off');
      act.textContent = can ? t(s.status === 'store' ? 'store' : 'install') : t('check');
      act.disabled = busy; act.style.opacity = busy ? '.5' : '1';
      act.onclick = function () { if (can) P.install(); else P.check(); setTimeout(refresh, 150); };
    }
    if ((s.status === 'ready' || s.status === 'store') && s.mode !== 'off' && dismissed !== s.latest && !panel) showBanner(s);
    else if (banner) { banner.remove(); banner = null; }
    return s;
  }
  function showBanner(s) {
    if (banner) return;
    banner = el('div', FONT + 'position:fixed;left:12px;right:12px;bottom:calc(40px + env(safe-area-inset-bottom,0px));max-width:440px;margin:0 auto;z-index:2147483100;background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:14px;padding:14px;box-shadow:0 8px 30px rgba(0,0,0,.45)');
    banner.setAttribute('role', 'status'); banner.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    banner.dataset.pupikesLift = '1';                     // лентата да не го мести допълнително
    if (s.name) banner.append(el('div', 'font-size:17px;font-weight:700;margin-bottom:4px;color:#8bd450', s.name));      // коя програма
    banner.append(el('div', 'font-size:15px;font-weight:600;margin-bottom:10px', statusText(s)));
    var row = el('div', 'display:flex;gap:8px'), no = el('button', BTN + 'background:#30363d;color:#e6edf3', t('later')), yes = el('button', BTN + 'background:#8bd450;color:#0d1117', t(s.status === 'store' ? 'store' : 'install'));
    no.onclick = function () { dismissed = s.latest; refresh(); };
    yes.onclick = function () { dismissed = s.latest; U.install(); refresh(); };
    row.append(no, yes); banner.append(row); document.body.append(banner);
  }
  function close() { if (panel) { panel.remove(); panel = null; } }
  function openPanel(name, src) {
    if (panel) return;
    P = src || U;
    if (banner) { banner.remove(); banner = null; }
    var s = info(P);
    panel = el('div', FONT + 'position:fixed;inset:0;z-index:2147483200;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:16px');
    panel.onclick = function (e) { if (e.target === panel) close(); };
    // Игрите слушат докосвания/клавиши за целия екран → не им подаваме нашите.
    ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keyup'].forEach(function (n) { panel.addEventListener(n, function (e) { e.stopPropagation(); }); });
    panel.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Escape') close(); });
    var box = el('div', 'width:100%;max-width:400px;max-height:90vh;overflow:auto;box-sizing:border-box;background:#161b22;color:#e6edf3;border:1px solid #30363d;border-radius:16px;padding:20px;text-align:start;user-select:none');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t('title')); box.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    box.append(el('div', 'font-size:19px;font-weight:700;margin-bottom:12px', typeof name === 'string' ? name : t('title')));
    ['half', 'daily', 'weekly', 'monthly', 'off'].forEach(function (m) {
      var l = el('label', 'display:flex;align-items:center;gap:10px;min-height:44px;font-size:16px;cursor:pointer'), r = el('input', 'width:20px;height:20px;margin:0;flex:none;accent-color:#8bd450');
      r.type = 'radio'; r.name = 'pupikes-upd'; r.checked = s.mode === m; r.disabled = !!s.managed; if (s.managed) l.style.cssText += s.mode === m ? ';font-weight:700;color:#8bd450' : ';opacity:.45';
      r.onchange = function () { P.setMode(m); refresh(); };
      l.append(r, el('span', '', t(m))); box.append(l);
    });
    box.append(el('div', 'font-size:13px;line-height:1.45;color:#9aa4b2;margin:6px 0 14px', t('when')));
    if (s.managed || s.global) box.append(el('div', 'font-size:14px;line-height:1.45;font-weight:600;margin:0 0 14px', t(s.managed ? 'managed' : 'global')));
    msg = el('div', 'font-size:14px;min-height:20px;margin-bottom:12px'); msg.setAttribute('aria-live', 'polite');
    var row = el('div', 'display:flex;gap:8px'), x = el('button', BTN + 'background:#30363d;color:#e6edf3', t('close'));
    act = el('button', BTN + 'background:#8bd450;color:#0d1117'); x.onclick = close; row.append(x, act);
    box.append(msg, row, el('div', 'font-size:12px;color:#7f8c9b;margin-top:12px', 'v' + (s.version || '')));
    ver = box.lastChild; panel.append(box); document.body.append(panel); refresh(); x.focus();
  }

  // Бутонът: в лентата „Pupikes", ако приложението я има; иначе малък бутон долу вляво.
  function mount(last) {
    var bar = document.getElementById('pupikes-bar'), b = document.getElementById('pupikes-update-btn');
    if (bar && (!b || b.parentNode !== bar)) {
      if (b) b.remove();
      b = el('button'); b.className = 'pupikes-bar-btn'; b.dataset.pupikesOrder = '90';
      bar.insertBefore(b, document.getElementById('pupikes-bar-ver'));
    } else if (!bar && !b && last) {
      b = el('button', FONT + 'position:fixed;left:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:2147483000;min-height:32px;padding:5px 11px;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:rgba(13,17,23,.8);color:#e6edf3;font-size:12px;cursor:pointer');
      document.body.append(b);
    }
    if (b) { b.id = 'pupikes-update-btn'; b.textContent = '⟳ ' + t('btn'); b.onclick = function () { openPanel(); }; }
    return !!bar;
  }
  window.PupikesUpdatePanel = openPanel;      // (име, източник) — ползва го Pupikes-Manager
  var n = 0, seek = setInterval(function () { if (mount(++n >= 8) || n > 120) clearInterval(seek); }, 500);
  mount(false);

  // Приложението може да стои отворено с часове → проверяваме по график и докато работи.
  var beat = 0;
  setInterval(function () {
    var s = info(), busy = /^(checking|downloading|installing)$/.test(s.status);
    if (++beat % 60 === 0) { if (U.tick) U.tick(); mount(n >= 8); }
    if (panel || busy || beat % 5 === 0) refresh();
  }, 1000);
  setTimeout(refresh, 3000);
})();
