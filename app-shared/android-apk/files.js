// Version: 1.0252
// На телефона: <a download href="blob:…">.click() → записва файла през PupikesFiles.java в „Download".
(function () {
  var F = window.PupikesFiles; if (!F || window.__pupikesFiles) return; window.__pupikesFiles = true;
  var STEP = 768 * 1024, line = Promise.resolve(), click = HTMLAnchorElement.prototype.click;
  var TXT = { bg: ['Записано: ', 'Файлът не можа да се запише. Провери дали има свободно място.'], ru: ['Сохранено: ', 'Не удалось сохранить файл. Проверьте свободное место.'], ky: ['Сакталды: ', 'Файл сакталган жок. Бош орунду текшериңиз.'], en: ['Saved: ', 'The file could not be saved. Check the free space.'] };
  var T = TXT[String(document.documentElement.lang || navigator.language).slice(0, 2)] || TXT.en;
  function note(s, bad) {
    var d = document.createElement('div'); d.setAttribute('role', 'status'); d.textContent = s;
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:16px;z-index:2147483647;padding:14px 16px;border-radius:10px;font:600 15px/1.4 system-ui,sans-serif;color:#fff;overflow-wrap:anywhere;background:' + (bad ? '#a32a1c' : '#1f6b3a');
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, bad ? 12000 : 7000);
  }
  function b64(part) {
    return new Promise(function (ok, no) { var r = new FileReader(); r.onerror = no; r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.readAsDataURL(part); });
  }
  async function save(getBlob, name) {
    try {
      var blob = await getBlob;
      if (!F.begin(name, blob.type.split(';')[0])) throw 0;
      for (var o = 0; o < blob.size; o += STEP) if (!F.chunk(await b64(blob.slice(o, o + STEP)))) throw 0;
      var where = F.end(); if (!where) throw 0;
      note(T[0] + where);
    } catch (e) { try { F.abort(); } catch (x) {} note(T[1], true); }
  }
  function take(a) {
    if (!a.hasAttribute('download') || !/^(blob|data):/.test(a.href)) return false;
    var got = fetch(a.href).then(function (r) { return r.blob(); });   // веднага: страницата може да освободи адреса
    got.catch(function () {});
    line = line.then(function () { return save(got, a.download || 'file'); });
    return true;
  }
  HTMLAnchorElement.prototype.click = function () { if (!take(this)) click.call(this); };
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[download]'); if (a && take(a)) e.preventDefault(); }, true);
})();
