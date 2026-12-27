// Version: 1.0253
/* Скрийншот с клавиши (Ctrl + Alt + Shift + 9 → 0) в залата и вкъщи: снима екрана, на който е мишката, и го праща на администратора.
   Прави се само когато човекът натисне клавишите. На този компютър не се записва файл: докато няма връзка, снимката чака в паметта. */
'use strict';
const KEYS = ['Control+Alt+Shift+9', 'Control+Alt+Shift+0'], SHOWN = 'Ctrl + Alt + Shift + 9 → 0', MAX = 3.5 * 1024 * 1024, WAIT = 10;

module.exports = ({ code, send, tell, log, t = (k) => k, locked = () => false, capture = grab, now = Date.now }) => {
  const line = []; let n = 0, busy = false, last = 0, on = false;
  const push = (s) => send({ type: 'shot', code, id: s.id, ago: Math.max(0, now() - s.at), data: s.data });
  return {
    // Поискан от администратора: 'ok' | 'LOCKED' | 'FAIL'. Човекът вижда съобщение, че е направен.
    async asked() {
      if (locked()) return 'LOCKED'; for (let i = 0; i < 20 && (busy || now() - last < 1500); i++) await new Promise((r) => setTimeout(r, 200));
      return await this.take(true) ? 'ok' : 'FAIL';
    },
    async take(by) {
      if (busy || locked() || now() - last < 1500) return false;
      if (line.length >= WAIT) { tell(t('full')); return false; }
      busy = true; last = now();
      try { const b = await capture(); if (!b || !b.length || b.length > MAX) throw new Error('размер ' + (b && b.length)); const s = { id: ++n, at: now(), data: b.toString('base64'), by: !!by }; line.push(s); if (!on || !push(s)) tell(t('wait')); return true; }
      catch (e) { log('скрийншот: ' + (e.message || e)); tell(t('fail')); return false; } finally { busy = false; }
    },
    online(v) { on = v; if (v) line.forEach(push); },           // вече познат компютър: праща и чакащите
    onMsg(m) {
      if (m.type !== 'shot-ok') return false;
      const i = line.findIndex((s) => s.id === m.id); if (i >= 0) { const [s] = line.splice(i, 1); tell(t(!m.ok ? 'fail' : s.by ? 'shotBy' : 'sent')); } return true;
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
/* Две стъпки, за да не стане случайно в игра: Ctrl + Alt + Shift + 9 и до 3 секунди 0, без да се пускат другите три.
   Второто съчетание е заето само през тези 3 секунди. → false, ако първото е заето от друга програма. */
module.exports.keys = (G, take, wait = 3000) => {
  let t = null; const off = () => { clearTimeout(t); t = null; G.unregister(KEYS[1]); };
  return G.register(KEYS[0], () => { if (t) off(); if (G.register(KEYS[1], () => { off(); take(); })) t = setTimeout(off, wait); });
};
Object.assign(module.exports, { KEYS, SHOWN });
