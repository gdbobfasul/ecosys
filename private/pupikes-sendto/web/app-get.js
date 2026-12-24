// Version: 1.0252
// Бутоните „Изтегли Pupikes-Manager" и „Изтегли Pupikes-Tools" (отделни от лапата — тя е само реклама). МАСТЕР.
// Паролата се пита при ВСЯКО теглене и никъде не се пази; проверява я сървърът — без нея файлът не тръгва.
//   • програма на компютъра: window.PupikesGet от app-get-preload.cjs;
//   • телефон: window.PupikesGetNative от AppGet.java (няма го в изданията за магазините → няма и бутони);
//   • уеб страницата на SendTo: <div data-pupikes-get="web">, тегли самият браузър.
(function () {
  if (window.__pupikesGetUi) return; window.__pupikesGetUi = true;
  // бутон (%), парола, изтегли, тегля, готово-инсталирай, грешна, няма връзка, диск, отвори (%), още не е качено, браузърът тегли, компютър, телефон, отказ, твърде много опити
  var TXT = {
    bg: ['Изтегли %', 'Парола', 'Изтегли', 'Тегля…', 'Инсталирай %', 'Грешна парола.', 'Не се изтегли. Провери интернета и опитай пак.', 'Файлът не се записа. Провери свободното място.', 'Отвори %', 'Файлът още не е качен на сайта.', 'Файлът се тегли. Отвори го, когато е готов, за да се инсталира.', 'За компютър', 'За телефон (Android)', 'Не е инсталирана. Натисни, за да опиташ пак.', 'Много грешни опити. Изчакай 10 минути.'],
    en: ['Download %', 'Password', 'Download', 'Downloading…', 'Install %', 'Wrong password.', 'Not downloaded. Check the internet and try again.', 'The file was not saved. Check the free space.', 'Open %', 'The file is not on the site yet.', 'The file is downloading. Open it when it is ready to install it.', 'For a computer', 'For a phone (Android)', 'Not installed. Press to try again.', 'Too many wrong attempts. Wait 10 minutes.'],
    ru: ['Скачать %', 'Пароль', 'Скачать', 'Скачиваю…', 'Установить %', 'Неверный пароль.', 'Не скачалось. Проверьте интернет и попробуйте ещё раз.', 'Файл не сохранился. Проверьте свободное место.', 'Открыть %', 'Файла ещё нет на сайте.', 'Файл скачивается. Откройте его, когда будет готов, чтобы установить.', 'Для компьютера', 'Для телефона (Android)', 'Не установлено. Нажмите, чтобы повторить.', 'Слишком много неверных попыток. Подождите 10 минут.'],
    uk: ['Завантажити %', 'Пароль', 'Завантажити', 'Завантажую…', 'Встановити %', 'Неправильний пароль.', 'Не завантажилося. Перевірте інтернет і спробуйте ще раз.', 'Файл не зберігся. Перевірте вільне місце.', 'Відкрити %', 'Файлу ще немає на сайті.', 'Файл завантажується. Відкрийте його, коли буде готовий, щоб установити.', 'Для комп’ютера', 'Для телефону (Android)', 'Не встановлено. Натисніть, щоб повторити.', 'Забагато неправильних спроб. Зачекайте 10 хвилин.'],
    ky: ['% жүктөп алуу', 'Сырсөз', 'Жүктөп алуу', 'Жүктөлүүдө…', '% орнотуу', 'Сырсөз туура эмес.', 'Жүктөлгөн жок. Интернетти текшерип, кайра аракет кылыңыз.', 'Файл сакталган жок. Бош орунду текшериңиз.', '% ачуу', 'Файл сайтка али коюла элек.', 'Файл жүктөлүүдө. Даяр болгондо ачып, орнотуңуз.', 'Компьютер үчүн', 'Телефон үчүн (Android)', 'Орнотулган жок. Кайталоо үчүн басыңыз.', 'Туура эмес аракеттер көп. 10 мүнөт күтүңүз.'],
    de: ['% herunterladen', 'Passwort', 'Herunterladen', 'Wird heruntergeladen…', '% installieren', 'Falsches Passwort.', 'Nicht heruntergeladen. Prüfe das Internet und versuche es erneut.', 'Die Datei wurde nicht gespeichert. Prüfe den freien Speicher.', '% öffnen', 'Die Datei ist noch nicht auf der Website.', 'Die Datei wird heruntergeladen. Öffne sie danach, um sie zu installieren.', 'Für den Computer', 'Für das Handy (Android)', 'Nicht installiert. Zum Wiederholen drücken.', 'Zu viele falsche Versuche. Warte 10 Minuten.'],
    fr: ['Télécharger %', 'Mot de passe', 'Télécharger', 'Téléchargement…', 'Installer %', 'Mot de passe incorrect.', 'Échec du téléchargement. Vérifiez la connexion et réessayez.', 'Fichier non enregistré. Vérifiez l’espace libre.', 'Ouvrir %', 'Le fichier n’est pas encore sur le site.', 'Téléchargement en cours. Ouvrez ensuite le fichier pour l’installer.', 'Pour ordinateur', 'Pour téléphone (Android)', 'Non installé. Appuyez pour réessayer.', 'Trop de tentatives. Attendez 10 minutes.'],
    es: ['Descargar %', 'Contraseña', 'Descargar', 'Descargando…', 'Instalar %', 'Contraseña incorrecta.', 'No se descargó. Comprueba internet e inténtalo de nuevo.', 'El archivo no se guardó. Comprueba el espacio libre.', 'Abrir %', 'El archivo aún no está en el sitio.', 'El archivo se está descargando. Ábrelo al terminar para instalarlo.', 'Para ordenador', 'Para teléfono (Android)', 'No se instaló. Pulsa para reintentar.', 'Demasiados intentos. Espera 10 minutos.'],
    it: ['Scarica %', 'Password', 'Scarica', 'Scaricamento…', 'Installa %', 'Password errata.', 'Non scaricato. Controlla internet e riprova.', 'File non salvato. Controlla lo spazio libero.', 'Apri %', 'Il file non è ancora sul sito.', 'Il file è in download. Aprilo al termine per installarlo.', 'Per computer', 'Per telefono (Android)', 'Non installato. Premi per riprovare.', 'Troppi tentativi errati. Attendi 10 minuti.'],
    pt: ['Transferir %', 'Palavra-passe', 'Transferir', 'A transferir…', 'Instalar %', 'Palavra-passe errada.', 'Não foi transferido. Verifique a internet e tente de novo.', 'O ficheiro não foi guardado. Verifique o espaço livre.', 'Abrir %', 'O ficheiro ainda não está no site.', 'O ficheiro está a ser transferido. Abra-o no fim para o instalar.', 'Para computador', 'Para telemóvel (Android)', 'Não instalado. Prima para tentar de novo.', 'Demasiadas tentativas. Aguarde 10 minutos.'],
    ar: ['تنزيل %', 'كلمة المرور', 'تنزيل', 'جارٍ التنزيل…', 'تثبيت %', 'كلمة المرور غير صحيحة.', 'لم يتم التنزيل. تحقق من الإنترنت وحاول مرة أخرى.', 'لم يُحفظ الملف. تحقق من المساحة الفارغة.', 'فتح %', 'الملف غير موجود على الموقع بعد.', 'جارٍ تنزيل الملف. افتحه عند اكتماله لتثبيته.', 'للكمبيوتر', 'للهاتف (Android)', 'لم يتم التثبيت. اضغط للمحاولة مرة أخرى.', 'محاولات خاطئة كثيرة. انتظر 10 دقائق.'],
    hi: ['% डाउनलोड करें', 'पासवर्ड', 'डाउनलोड करें', 'डाउनलोड हो रहा है…', '% इंस्टॉल करें', 'गलत पासवर्ड।', 'डाउनलोड नहीं हुआ। इंटरनेट जाँचकर फिर कोशिश करें।', 'फ़ाइल सहेजी नहीं गई। खाली जगह जाँचें।', '% खोलें', 'फ़ाइल अभी साइट पर नहीं है।', 'फ़ाइल डाउनलोड हो रही है। पूरी होने पर उसे खोलकर इंस्टॉल करें।', 'कंप्यूटर के लिए', 'फ़ोन के लिए (Android)', 'इंस्टॉल नहीं हुआ। फिर कोशिश के लिए दबाएँ।', 'बहुत अधिक गलत प्रयास। 10 मिनट रुकें।'],
    ja: ['%をダウンロード', 'パスワード', 'ダウンロード', 'ダウンロード中…', '%をインストール', 'パスワードが違います。', 'ダウンロードできませんでした。接続を確認して再試行してください。', 'ファイルを保存できませんでした。空き容量を確認してください。', '%を開く', 'ファイルはまだサイトにありません。', 'ダウンロード中です。完了したらファイルを開いてインストールしてください。', 'パソコン用', 'スマホ用 (Android)', 'インストールされていません。押して再試行。', '間違いが多すぎます。10分お待ちください。'],
    zh: ['下載 %', '密碼', '下載', '下載中…', '安裝 %', '密碼錯誤。', '下載失敗。請檢查網路後再試一次。', '檔案未儲存。請檢查可用空間。', '開啟 %', '檔案尚未上傳到網站。', '檔案正在下載。完成後開啟即可安裝。', '電腦版', '手機版 (Android)', '未安裝。按下以重試。', '錯誤次數過多。請等待 10 分鐘。']
  };
  var NAMES = { 'pupikes-manager': 'Pupikes-Manager', 'pupikes-tools': 'Pupikes-Tools' };
  var lang = function () { var l = (document.documentElement.lang || navigator.language || 'en').slice(0, 2); return TXT[l] ? l : 'en'; };

  function host(box) {
    if (window.PupikesGet) return window.PupikesGet;
    var N = window.PupikesGetNative, prog = null, timer = 0;
    if (N) return {                                          // телефон: Java казва докъде е, ние питаме
      offers: function () { return Promise.resolve(JSON.parse(N.offers())); },
      onProgress: function (f) { prog = f; },
      get: function (id, pass) { N.get(id, pass); return wait(); },
      install: function (id) { N.install(id); return wait(); },
      open: function (id) { N.open(id); return Promise.resolve({ ok: true }); }
    };
    function wait() {
      return new Promise(function (ok) {
        clearInterval(timer);
        timer = setInterval(function () { var s = JSON.parse(N.state()); if (s.busy) { if (prog) prog(s.progress); return; } clearInterval(timer); ok(s); }, 300);
      });
    }
    if (box && box.getAttribute('data-pupikes-get') === 'web') return {
      web: true,
      offers: function () { return Promise.resolve([{ id: 'pupikes-manager' }, { id: 'pupikes-tools' }]); },
      onProgress: function () {},
      get: function (id, pass, os) {
        var base = window.PUPIKES_GET_BASE || '';
        return fetch(base + 'api/app-get', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ app: id, os: os, pass: pass }) })
          .then(function (r) { return r.json(); }).then(function (r) { if (r.ok) location.href = base + r.path; return r; });
      }
    };
    return null;
  }

  function css() {
    if (document.getElementById('pg-css')) return;
    var s = document.createElement('style'); s.id = 'pg-css';
    s.textContent = '.pg{margin:16px 0;display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))}.pg[hidden],.pg [hidden]{display:none!important}' +
      '.pg-i{border:1px solid color-mix(in srgb,currentColor 28%,transparent);border-radius:10px;padding:10px;min-width:0}' +
      '.pg button{width:100%;min-height:48px;margin:0;padding:10px 14px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);background:transparent;color:inherit;font-family:inherit;font-size:16px;font-weight:600;line-height:1.3;cursor:pointer}' +
      '.pg button.pg-main{background:#1f6feb;border-color:#1f6feb;color:#fff}.pg button:focus-visible,.pg input:focus-visible{outline:3px solid #4c8bf5;outline-offset:2px}.pg button:disabled{opacity:.55;cursor:progress}' +
      '.pg form{display:grid;gap:8px;margin-top:10px}.pg input{width:100%;min-height:48px;margin:0;padding:10px 12px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 45%,transparent);background:transparent;color:inherit;font-family:inherit;font-size:16px;letter-spacing:normal;text-align:start;box-sizing:border-box}' +
      '.pg-s{margin:8px 2px 0;font-size:14px;line-height:1.4;overflow-wrap:anywhere}.pg-s:empty{display:none}.pg-s.bad{font-weight:600}.pg-b{height:8px;margin-top:10px;border-radius:4px;overflow:hidden;background:color-mix(in srgb,currentColor 18%,transparent)}.pg-b i{display:block;height:100%;width:0;background:#3fb950}';
    document.head.appendChild(s);
  }

  function item(H, o, current) {
    var name = NAMES[o.id] || o.id, step = o.have ? 'open' : o.ready ? 'ready' : 'idle', msg = null;   // msg = номер на текст
    var T = function (i) { return TXT[lang()][i].replace('%', name); };
    var el = function (t, c, p) { var e = document.createElement(t); if (c) e.className = c; if (p) p.appendChild(e); return e; };
    var root = el('div', 'pg-i'), top = el('button', '', root), form = el('form', '', root), inp = el('input', '', form), bar = el('div', 'pg-b', root), fill = el('i', '', bar), say = el('p', 'pg-s', root);
    top.type = 'button'; inp.type = 'password'; inp.autocomplete = 'off'; say.setAttribute('role', 'status');
    var phone = /Android/i.test(navigator.userAgent), kinds = H.web ? (phone ? ['android', 'windows'] : ['windows', 'android']) : [''];
    var go = kinds.map(function (k, i) { var b = el('button', i ? '' : 'pg-main', form); b.type = 'submit'; b.value = k; return b; });
    form.hidden = bar.hidden = true;
    function text() {
      top.textContent = T(step === 'open' ? 8 : step === 'ready' ? 4 : 0);
      top.className = step === 'ready' ? 'pg-main' : '';
      inp.placeholder = T(1); inp.setAttribute('aria-label', T(1) + ' · ' + name);
      go.forEach(function (b) { b.textContent = T(b.value === 'windows' ? 11 : b.value === 'android' ? 12 : 2); });
      if (msg !== null) say.textContent = T(msg);
    }
    function tell(i, bad) { msg = i; say.textContent = i === null ? '' : T(i); say.classList.toggle('bad', !!bad); }
    var lock = function (on) { top.disabled = inp.disabled = on; go.forEach(function (b) { b.disabled = on; }); };
    top.onclick = function () {
      if (step === 'open') return H.open(o.id).then(function (r) { if (!r.ok) { step = 'idle'; text(); } });
      if (step === 'ready') {
        lock(true); tell(null);
        return H.install(o.id).then(function (r) { lock(false); if (r.ok) { if (r.have) step = 'open'; } else { if (r.gone) step = 'idle'; tell(13, true); } text(); });
      }
      form.hidden = !form.hidden; tell(null); if (!form.hidden) inp.focus();
    };
    form.onsubmit = function (e) {
      e.preventDefault(); var pass = inp.value.trim(); if (!pass) return inp.focus();
      var os = (e.submitter && e.submitter.value) || kinds[0];
      lock(true); fill.style.width = '0'; bar.hidden = !!H.web; tell(3); current(function (p) { fill.style.width = p + '%'; });
      H.get(o.id, pass, os).catch(function () { return { error: 'net' }; }).then(function (r) {
        lock(false); bar.hidden = true;
        if (r.ok) { inp.value = ''; form.hidden = true; if (H.web) tell(10); else { step = 'ready'; tell(null); text(); top.focus(); } return; }
        tell({ pass: 5, disk: 7, none: 9, wait: 14 }[r.error] || 6, true);
        if (r.error === 'pass') { inp.focus(); inp.select(); }
      });
    };
    text();
    return { root: root, text: text };
  }

  var all = [];
  function mount(box, H, list) {
    if (!list.length) return; css();
    var wrap = document.createElement('div'), prog = null; wrap.className = 'pg'; wrap.id = 'pupikes-get';
    H.onProgress(function (p) { if (prog) prog(p); });
    list.forEach(function (o) { var i = item(H, o, function (f) { prog = f; }); all.push(i); wrap.appendChild(i.root); });
    return wrap;
  }
  new MutationObserver(function () { all.forEach(function (i) { i.text(); }); }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  function start() {
    var box = document.querySelector('[data-pupikes-get]'), H = host(box); if (!H) return;
    H.offers().then(function (list) {
      var wrap = mount(box, H, list); if (!wrap) return;
      if (box) return box.appendChild(wrap);
      // Manager и Tools: преди решетката с програмите/инструментите. Tools прерисува екрана си → връщаме бутона на мястото му.
      var put = function () {
        var g = document.querySelector('#app .view > #grid') || document.querySelector('main#apps');
        if (g && g.previousElementSibling !== wrap) { if (g.id === 'apps') { if (g.nextElementSibling !== wrap) g.after(wrap); } else g.before(wrap); }
      };
      put(); new MutationObserver(put).observe(document.body, { childList: true, subtree: true });
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
