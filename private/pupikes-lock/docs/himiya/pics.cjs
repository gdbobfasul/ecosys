// Рисува всички картинки (SVG → PNG през Edge)
const { chromium } = require('D:/Pupikes/desktop/selflearning-friend/node_modules/playwright'), fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'him'); fs.mkdirSync(OUT, { recursive: true });
const C = { ink: '#1D2B36', teal: '#0F5C6E', teal2: '#3E8E9E', sky: '#CFE6EA', cream: '#FBF4E6', sand: '#EAD9B8', amber: '#F2A541', coral: '#D9583B', wood: '#B98352', wood2: '#8F6038', white: '#FFFFFF', green: '#5C9A6B', skin: '#E9B98F', grey: '#8896A0' };
const r = (x, y, w, h, f, q = 0, o = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${q}" fill="${f}" ${o}/>`;
const c = (x, y, q, f, o = '') => `<circle cx="${x}" cy="${y}" r="${q}" fill="${f}" ${o}/>`;
const p = (d, f, o = '') => `<path d="${d}" fill="${f}" ${o}/>`;
const t = (x, y, s, f, txt, o = '') => `<text x="${x}" y="${y}" font-size="${s}" fill="${f}" ${o}>${txt}</text>`;
const mid = 'text-anchor="middle"', bold = 'font-weight="700"';
const g = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;

// екранът: 360×220
const SCREEN = {
  chemistry: () => r(0, 0, 360, 220, C.white, 8) + p('M92 34h56v56l48 92a12 12 0 0 1-11 18H55a12 12 0 0 1-11-18l48-92z', C.sky) + p('M66 140h108l22 42a12 12 0 0 1-11 18H55a12 12 0 0 1-11-18z', '#6A4C93') + r(84, 26, 72, 12, C.ink, 6) + c(104, 168, 9, C.white) + c(134, 156, 6, C.white) + c(140, 180, 7, C.white) + t(270, 110, 48, '#6A4C93', 'H₂O', mid + bold) + r(214, 140, 112, 10, C.teal2, 5) + r(214, 162, 76, 10, C.amber, 5),
  english: () => r(0, 0, 360, 220, C.white, 8) + p('M40 40h200a16 16 0 0 1 16 16v60a16 16 0 0 1-16 16h-140l-30 28v-28h-30a16 16 0 0 1-16-16v-60a16 16 0 0 1 16-16z', C.teal) + t(140, 103, 48, C.white, 'Hello!', mid + bold) + r(190, 160, 140, 34, C.sky, 17) + r(206, 173, 90, 8, C.teal2, 4),
  italian: () => r(0, 0, 360, 220, C.white, 8) + p('M40 40h200a16 16 0 0 1 16 16v60a16 16 0 0 1-16 16h-140l-30 28v-28h-30a16 16 0 0 1-16-16v-60a16 16 0 0 1 16-16z', C.green) + t(140, 103, 48, C.white, 'Ciao!', mid + bold) + r(190, 160, 140, 34, C.sky, 17) + r(206, 173, 90, 8, C.teal2, 4),
  bulgarian: () => r(0, 0, 360, 220, C.white, 8) + p('M40 40h232a16 16 0 0 1 16 16v60a16 16 0 0 1-16 16h-172l-30 28v-28h-30a16 16 0 0 1-16-16v-60a16 16 0 0 1 16-16z', C.coral) + t(156, 101, 42, C.white, 'Здравей!', mid + bold) + r(190, 160, 140, 34, C.sky, 17) + r(206, 173, 90, 8, C.teal2, 4),
  programming: () => r(0, 0, 360, 220, C.ink, 8) + [[24, 70, C.amber, 90, C.sky], [48, 110, C.green, 60, C.white], [48, 60, C.coral, 130, C.sky], [72, 90, C.sky, 70, C.amber], [48, 40, C.green, 100, C.white], [24, 50, C.amber, 0, C.sky]].map(([x, w, f, w2, f2], i) => r(x, 26 + i * 30, w, 12, f, 6) + (w2 ? r(x + w + 12, 26 + i * 30, w2, 12, f2, 6) : '')).join(''),
  typing: () => r(0, 0, 360, 220, C.white, 8) + t(180, 90, 52, C.teal, 'фыва олдж', mid + bold) + r(50, 125, 260, 18, C.sky, 9) + r(50, 125, 170, 18, C.amber, 9) + t(180, 190, 28, C.ink, '150 знака/мин', mid),
  ai: () => r(0, 0, 360, 220, C.white, 8) + r(24, 24, 190, 44, C.sky, 14) + r(42, 42, 130, 8, C.teal2, 4) + r(120, 84, 216, 76, C.teal, 14) + r(140, 102, 160, 9, C.white, 4) + r(140, 120, 176, 9, C.white, 4) + r(140, 138, 100, 9, C.white, 4) + star(70, 122, 34, C.amber) + r(24, 178, 312, 26, C.cream, 13),
  hall: () => r(0, 0, 360, 220, C.teal2, 8) + r(30, 30, 90, 60, C.sky, 6) + r(140, 30, 190, 60, C.white, 6) + r(30, 110, 300, 80, C.cream, 6)
};
function star(x, y, q, f) { const k = q * 0.24; return p(`M${x} ${y - q}Q${x + k} ${y - k} ${x + q} ${y}Q${x + k} ${y + k} ${x} ${y + q}Q${x - k} ${y + k} ${x - q} ${y}Q${x - k} ${y - k} ${x} ${y - q}z`, f); }
// работно място: компютър и човек откъм гърба; (0,0) = горе вляво на екрана
const monitor = (scr) => r(-14, -14, 388, 248, C.ink, 14) + g(0, 0, 1, SCREEN[scr]()) + r(160, 234, 40, 30, C.grey) + r(110, 262, 140, 14, C.grey, 7);
const person = (x, y, s, shirt, hair, long) => g(x, y, s, p('M-120 210C-120 90 -70 62 0 62S120 90 120 210z', shirt) + r(-22, 34, 44, 44, C.skin, 14) + (long ? p('M-62 -4C-62 -84 62 -84 62 -4C70 50 60 84 40 90H-40C-60 84 -70 50 -62 -4z', hair) : p('M-58 -6C-58 -84 58 -84 58 -6C58 34 36 52 0 52S-58 34 -58 -6z', hair)) + c(-60, 6, 11, C.skin) + c(60, 6, 11, C.skin));
const clock = (x, y, q, h, m) => { const a = (h % 12 + m / 60) * 30 * Math.PI / 180, b = m * 6 * Math.PI / 180; return c(x, y, q, C.ink) + c(x, y, q * 0.86, C.white) + `<path d="M${x} ${y}L${x + Math.sin(a) * q * 0.45} ${y - Math.cos(a) * q * 0.45}M${x} ${y}L${x + Math.sin(b) * q * 0.66} ${y - Math.cos(b) * q * 0.66}" stroke="${C.coral}" stroke-width="${q * 0.13}" stroke-linecap="round"/>`; };
const plant = (x, y, s) => g(x, y, s, p('M0 0C-50 -40 -60 -110 -20 -150C0 -100 10 -60 0 0z', C.green) + p('M0 0C50 -50 70 -90 60 -140C20 -110 0 -60 0 0z', '#7DB488') + p('M0 0C-10 -70 0 -140 20 -180C40 -120 30 -50 0 0z', C.green) + p('M-40 0H40L30 64H-30z', C.coral));

// сцена „вкъщи“ и „в клуба“: 780×560
const home = (scr, hair) => r(0, 0, 780, 560, C.cream) + r(0, 470, 780, 90, C.sand) +
  r(40, 60, 170, 200, C.wood2, 6) + r(52, 72, 146, 176, '#27476B') + c(150, 120, 24, '#F7E7B0') + c(160, 112, 22, '#27476B') + c(84, 110, 3, C.white) + c(100, 170, 3, C.white) + c(170, 200, 3, C.white) + r(120, 72, 8, 176, C.wood2) + r(28, 256, 194, 14, C.wood2, 4) +
  r(600, 110, 150, 12, C.wood2, 3) + r(612, 54, 18, 56, C.teal) + r(634, 46, 22, 64, C.amber) + r(660, 60, 16, 50, C.coral) + r(680, 50, 24, 60, C.teal2) + plant(105, 400, 0.95) + r(40, 460, 130, 12, C.wood, 4) + r(56, 472, 12, 70, C.wood2) + r(142, 472, 12, 70, C.wood2) +
  g(250, 96, 0.85, monitor(scr)) + r(200, 330, 520, 22, C.wood, 5) + r(222, 352, 20, 180, C.wood2) + r(678, 352, 20, 180, C.wood2) + r(600, 288, 34, 42, C.white, 6) + p('M634 298h10a10 10 0 0 1 0 20h-10', 'none', `stroke="${C.white}" stroke-width="6"`) + r(660, 318, 46, 12, C.ink, 5) + p('M680 318L664 240L640 252L620 210L676 200L672 236z', C.amber) +
  person(404, 330, 1.05, C.teal2, '#5A3A28', hair);
const club = (scr) => r(0, 0, 780, 560, C.sky) + r(0, 470, 780, 90, C.teal2) + clock(390, 52, 38, 18, 0) + r(60, 30, 230, 44, C.teal, 8) + t(175, 60, 24, C.white, 'Ойно-Ойлон', mid + bold) + r(520, 34, 200, 36, C.white, 8) + t(620, 59, 20, C.teal, '6 компютъра', mid + bold) +
  [30, 285, 540].map((x) => g(x, 120, 0.58, monitor(scr))).join('') + r(10, 278, 760, 20, C.wood, 5) + [24, 262, 508, 740].map((x) => r(x, 298, 14, 200, C.wood2)).join('') +
  person(134, 330, 0.86, C.coral, '#2B211C', true) + person(389, 330, 0.86, C.amber, '#6B4630') + person(644, 330, 0.86, C.teal, '#3A2A20', true);
const label = (x, w, head, l1, l2, col) => r(x, 560, w, 150, col) + t(x + w / 2, 612, 42, C.white, head, mid + bold) + t(x + w / 2, 654, 29, C.white, l1, mid) + t(x + w / 2, 692, 25, C.white, l2, mid);
const W = 1600, pics = {}, add = (n, h, body) => { pics[n] = [h, body]; };
const two = (n, scr, h1, h2, c1, c2) => add(n, 710, `<clipPath id="l"><rect width="790" height="710" rx="18"/></clipPath><clipPath id="q"><rect x="810" width="790" height="710" rx="18"/></clipPath><g clip-path="url(#l)">` + r(0, 0, 790, 710, C.cream) + home(scr) + r(779, 0, 12, 560, C.cream) + label(0, 790, 'ВКЪЩИ', h1, h2, C.teal) + '</g><g clip-path="url(#q)">' + r(810, 0, 790, 710, C.sky) + g(815, 0, 1, club(scr)) + label(810, 790, 'В КЛУБА', c1, c2, C.coral) + '</g>');
two('mqsto-chemistry', 'chemistry', '3 месеца, 6 месеца или 1 година', 'в учебния ден, в удобен за теб час', 'само курсът за 1 година', '16:00–17:00, ако има свободни места');
// срокове: ленти по време
function periods(n, total, rows) {
  const H = 60 + rows.length * 150, x0 = 330, w = 1210;
  add(n, H, r(0, 0, W, H, C.cream, 18) + rows.map(([lab, m, col, where, start], i) => { const y = 42 + i * 150, bw = Math.max(w * m / total, 120), inside = bw > 700; return t(300, y + 62, 44, C.ink, lab, 'text-anchor="end" ' + bold) + r(x0, y, w, 100, C.white, 14) + r(x0, y, bw, 100, col, 14) + t(inside ? x0 + 28 : x0 + bw + 24, y + 42, 31, inside ? C.white : C.ink, where, bold) + t(inside ? x0 + 28 : x0 + bw + 24, y + 80, 27, inside ? C.white : C.ink, start); }).join(''));
}
const D13 = 'начало 13 януари, 13 април, 13 юли или 13 октомври, при 6 души';
const card = (n, bg, body) => add(n, 400, `<clipPath id="k"><rect width="1600" height="400" rx="18"/></clipPath><g clip-path="url(#k)">` + r(0, 0, 1600, 400, bg) + body + '</g>');
const flask = (x, f) => g(x, 60, 1.5, p('M92 34h56v56l48 92a12 12 0 0 1-11 18H55a12 12 0 0 1-11-18l48-92z', C.white) + p('M66 140h108l22 42a12 12 0 0 1-11 18H55a12 12 0 0 1-11-18z', f) + r(84, 26, 72, 12, C.ink, 6) + c(104, 168, 9, C.white) + c(134, 156, 6, C.white)), el = (x, no, sym, name, f) => r(x, 60, 170, 190, f, 16) + t(x + 18, 98, 26, C.ink, no) + t(x + 85, 178, 72, C.ink, sym, mid + bold) + t(x + 85, 228, 25, C.ink, name, mid);
card('vid-chemistry', '#4B3A78', flask(20, C.amber) + el(420, 1, 'H', 'водород', C.sky) + el(610, 6, 'C', 'въглерод', C.white) + el(800, 7, 'N', 'азот', C.amber) + el(990, 8, 'O', 'кислород', C.sky) + t(790, 335, 50, C.white, '2H₂ + O₂ → 2H₂O', mid + bold) + flask(1220, C.green));
(async () => {
  const b = await chromium.launch({ channel: 'msedge' }), all = Object.entries(pics);
  await Promise.all([0, 1, 2].map(async (k) => { const pg = await b.newPage({ viewport: { width: W, height: 800 } }); for (let i = k; i < all.length; i += 3) { const [n, [h, body]] = all[i]; await pg.setViewportSize({ width: W, height: h }); await pg.setContent(`<body style="margin:0;background:#fff"><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" font-family="Segoe UI, Arial">${body}</svg>`); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } }));
  // общ лист за преглед
  const pg = await b.newPage({ viewport: { width: 1640, height: 1000 } }); await pg.setContent('<body style="margin:8px;display:grid;grid-template-columns:1fr 1fr;gap:10px;font:14px Arial">' + all.map(([n]) => `<div>${n}<br><img style="width:100%" src="data:image/png;base64,${fs.readFileSync(path.join(OUT, n + '.png')).toString('base64')}"></div>`).join('')); await pg.screenshot({ path: path.join(__dirname, 'him/sheet.png'), fullPage: true }); await b.close();
  fs.writeFileSync(path.join(OUT, 'sizes.json'), JSON.stringify(Object.fromEntries(all.map(([n, [h]]) => [n, h])))); console.log(all.length, 'картинки');
})();
