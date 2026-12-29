// Version: 1.0253
/* Прозорчето за допълнителната парола на клуба: при този, който се свързва (компютър, телефон, страница).
   ClubGuard.ask(състояние) → ключ или null при отказ. Паролата не се пази никъде и не напуска прозорчето: тръгва само PBKDF2 от нея.
   Общ файл: app-shared/club-guard; копията ги слага deploy-scripts/desktop-prebuild.cjs. */
(function (root) {
  'use strict';
  var T = {"bg":["Компютър на клуба","За тази връзка е нужна допълнителна парола.","Свържи","Отказ","Грешна парола.","Твърде много грешни опити. Опитай след 5 минути.","Проверявам…"],
    "en":["Club computer","This connection needs an additional password.","Connect","Cancel","Wrong password.","Too many wrong attempts. Try again in 5 minutes.","Checking…"],
    "ru":["Компьютер клуба","Для этого подключения нужен дополнительный пароль.","Подключить","Отмена","Неверный пароль.","Слишком много неверных попыток. Повторите через 5 минут.","Проверяю…"],
    "uk":["Комп’ютер клубу","Для цього з’єднання потрібен додатковий пароль.","Під’єднати","Скасувати","Неправильний пароль.","Забагато невдалих спроб. Спробуйте через 5 хвилин.","Перевіряю…"],
    "de":["Club-Computer","Für diese Verbindung ist ein zusätzliches Passwort nötig.","Verbinden","Abbrechen","Falsches Passwort.","Zu viele Fehlversuche. Versuche es in 5 Minuten erneut.","Wird geprüft…"],
    "fr":["Ordinateur du club","Cette connexion demande un mot de passe supplémentaire.","Se connecter","Annuler","Mot de passe incorrect.","Trop d’essais erronés. Réessayez dans 5 minutes.","Vérification…"],
    "es":["Ordenador del club","Esta conexión necesita una contraseña adicional.","Conectar","Cancelar","Contraseña incorrecta.","Demasiados intentos fallidos. Inténtalo en 5 minutos.","Comprobando…"],
    "es-MX":["Computadora del club","Esta conexión necesita una contraseña adicional.","Conectar","Cancelar","Contraseña incorrecta.","Demasiados intentos fallidos. Intenta de nuevo en 5 minutos.","Verificando…"],
    "it":["Computer del club","Per questa connessione serve una password aggiuntiva.","Connetti","Annulla","Password errata.","Troppi tentativi errati. Riprova tra 5 minuti.","Verifica…"],
    "pt":["Computador do clube","Esta ligação precisa de uma palavra-passe adicional.","Ligar","Cancelar","Palavra-passe errada.","Demasiadas tentativas erradas. Tente dentro de 5 minutos.","A verificar…"],
    "ar":["حاسوب النادي","يتطلب هذا الاتصال كلمة مرور إضافية.","اتصال","إلغاء","كلمة المرور خاطئة.","محاولات خاطئة كثيرة. حاول بعد 5 دقائق.","جارٍ التحقق…"],
    "hi":["क्लब का कंप्यूटर","इस कनेक्शन के लिए अतिरिक्त पासवर्ड चाहिए।","कनेक्ट करें","रद्द करें","गलत पासवर्ड।","बहुत अधिक गलत प्रयास। 5 मिनट बाद फिर कोशिश करें।","जाँच हो रही है…"],
    "ja":["クラブのパソコン","この接続には追加のパスワードが必要です。","接続","キャンセル","パスワードが違います。","間違いが多すぎます。5分後にもう一度お試しください。","確認中…"],
    "ky":["Клубдун компьютери","Бул байланыш үчүн кошумча сырсөз керек.","Туташуу","Жокко чыгаруу","Сырсөз туура эмес.","Туура эмес аракеттер өтө көп. 5 мүнөттөн кийин кайталаңыз.","Текшерилүүдө…"],
    "zh-Hant":["俱樂部電腦","此連線需要額外的密碼。","連線","取消","密碼錯誤。","錯誤次數過多，請於 5 分鐘後再試。","檢查中…"]};
  var SALT = 'pupikes-club-guard-1', ROUNDS = 2000000, open = null;
  function t(i) { var l = document.documentElement.lang || 'en'; return (T[l] || T[l.slice(0, 2)] || T.en)[i]; }
  function el(tag, css, text) { var e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; }
  async function key(pass) {
    var enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    var b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(SALT), iterations: ROUNDS }, k, 256);
    return Array.from(new Uint8Array(b), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  function ask(state) {
    if (open) open(null);
    return new Promise(function (done) {
      var B = 'flex:1;width:auto;margin:0;padding:11px;border:0;border-radius:8px;font:600 14px system-ui,sans-serif;cursor:pointer;color:#fff;';
      var back = el('div', 'position:fixed;inset:0;z-index:100000;background:rgba(8,10,14,.9);display:flex;align-items:center;justify-content:center;padding:16px');
      var box = el('form', 'width:100%;max-width:360px;box-sizing:border-box;background:#171a21;color:#e8eaed;border:1px solid #272b36;border-radius:12px;padding:20px;font:14px system-ui,sans-serif;text-align:start');
      var inp = el('input', 'width:100%;box-sizing:border-box;margin:12px 0 6px;padding:11px;border:1px solid #272b36;border-radius:8px;background:#0d0f14;color:#e8eaed;font-size:16px');
      var msg = el('div', 'min-height:20px;color:#ff8a80;margin-bottom:10px', state === 'bad' ? t(4) : state === 'wait' ? t(5) : ''), row = el('div', 'display:flex;gap:8px');
      var ok = el('button', B + 'background:#4c8dff', t(2)), no = el('button', B + 'background:#2a2f3a', t(3));
      box.dir = /^ar/.test(document.documentElement.lang) ? 'rtl' : 'ltr'; back.id = 'clubGuard'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
      inp.type = 'password'; inp.autocomplete = 'off'; inp.spellcheck = false; inp.setAttribute('autocapitalize', 'off'); inp.setAttribute('aria-label', t(1)); no.type = 'button'; msg.setAttribute('role', 'alert');
      function end(v) { inp.value = ''; back.remove(); open = null; done(v); }
      open = end; no.onclick = function () { end(null); };
      ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup'].forEach(function (n) { back.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'keydown' && e.key === 'Escape') end(null); }); });      // да не отиват към отдалечения екран
      box.onsubmit = function (e) {
        e.preventDefault(); var p = inp.value; if (!p || ok.disabled) return; ok.disabled = true; msg.style.color = '#9aa4b2'; msg.textContent = t(6);
        key(p).then(function (k) { if (open === end) end(k); }).catch(function (x) { ok.disabled = false; msg.style.color = '#ff8a80'; msg.textContent = '✗ ' + x.message; });
      };
      row.append(ok, no); box.append(el('div', 'font-size:17px;font-weight:700;margin-bottom:6px', '🔒 ' + t(0)), el('div', 'color:#b8c0cc', t(1)), inp, msg, row); back.append(box); document.body.append(back); inp.focus();
    });
  }
  root.ClubGuard = { ask: ask, key: key, T: T };
})(window);
