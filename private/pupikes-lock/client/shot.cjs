// Version: 1.0253
/* Скрийншот с клавиши (Ctrl + Alt + S) в залата и вкъщи: снима екрана, на който е мишката, и го праща на администратора.
   Прави се само когато човекът натисне клавишите. На този компютър не се записва файл: докато няма връзка, снимката чака в паметта. */
'use strict';
const KEYS = 'Control+Alt+S', MAX = 3.5 * 1024 * 1024, WAIT = 10;
const TXT = {
  bg: { sent: 'Скрийншотът е изпратен на администратора на клуба.', wait: 'Скрийншотът е направен. Ще се изпрати, щом има връзка с администратора.', full: 'Администраторът още не е получил предишните скрийншоти. Опитай по-късно.', fail: 'Скрийншотът не стана. Опитай пак.' },
  ru: { sent: 'Скриншот отправлен администратору клуба.', wait: 'Скриншот сделан. Он отправится, когда появится связь с администратором.', full: 'Администратор ещё не получил предыдущие скриншоты. Попробуйте позже.', fail: 'Скриншот не получился. Попробуйте ещё раз.' },
  ky: { sent: 'Скриншот клубдун администраторуна жөнөтүлдү.', wait: 'Скриншот жасалды. Администратор менен байланыш болгондо жөнөтүлөт.', full: 'Администратор мурунку скриншотторду ала элек. Кийинчерээк аракет кылыңыз.', fail: 'Скриншот болгон жок. Кайра аракет кылыңыз.' },
  en: { sent: 'The screenshot was sent to the club administrator.', wait: 'Screenshot taken. It will be sent once the administrator is connected.', full: 'The administrator has not received the earlier screenshots yet. Try later.', fail: 'The screenshot failed. Try again.' } };

module.exports = ({ code, send, tell, log, lang = 'en', locked = () => false, capture = grab, now = Date.now }) => {
  const t = TXT[String(lang).slice(0, 2)] || TXT.en, line = []; let n = 0, busy = false, last = 0, on = false;
  const push = (s) => send({ type: 'shot', code, id: s.id, ago: Math.max(0, now() - s.at), data: s.data });
  return {
    async take() {
      if (busy || locked() || now() - last < 1500) return false;
      if (line.length >= WAIT) { tell(t.full); return false; }
      busy = true; last = now();
      try { const b = await capture(); if (!b || !b.length || b.length > MAX) throw new Error('размер ' + (b && b.length)); const s = { id: ++n, at: now(), data: b.toString('base64') }; line.push(s); if (!on || !push(s)) tell(t.wait); return true; }
      catch (e) { log('скрийншот: ' + (e.message || e)); tell(t.fail); return false; } finally { busy = false; }
    },
    online(v) { on = v; if (v) line.forEach(push); },           // вече познат компютър: праща и чакащите
    onMsg(m) {
      if (m.type !== 'shot-ok') return false;
      const i = line.findIndex((s) => s.id === m.id); if (i >= 0) { line.splice(i, 1); tell(m.ok ? t.sent : t.fail); } return true;
    },
    waiting: () => line.length
  };
};
async function grab() {
  const { desktopCapturer, screen } = require('electron'), d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()), k = d.scaleFactor || 1;
  const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * k), height: Math.round(d.size.height * k) } });
  const s = all.find((x) => x.display_id === String(d.id)) || all[0]; if (!s || s.thumbnail.isEmpty()) throw new Error('празен екран');
  for (const q of [85, 65, 45]) { const b = s.thumbnail.toJPEG(q); if (b.length <= MAX || q === 45) return b; }
}
module.exports.KEYS = KEYS;
