// Version: 1.0252
// Инсталиране на програма на компютъра на курсиста по искане на преподавателя.
// Компютърът е чужд, затова: само winget/choco от проверени части (без свободен текст и без обвивка) и само след съгласие на място.
'use strict';
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const T = {
  bg: { title: 'Инсталиране', q: 'Преподавателят иска да инсталира „{app}“ на този компютър. Съгласен ли си?', yes: 'Инсталирай', no: 'Откажи', refused: 'отказано на компютъра', bad: 'непозволена команда', place: 'няма място на диск {d}', key: 'Ключът е записан в {f}' },
  ru: { title: 'Установка', q: 'Преподаватель хочет установить «{app}» на этот компьютер. Вы согласны?', yes: 'Установить', no: 'Отказаться', refused: 'отклонено на компьютере', bad: 'недопустимая команда', place: 'нет места на диске {d}', key: 'Ключ записан в {f}' },
  ky: { title: 'Орнотуу', q: 'Мугалим бул компьютерге «{app}» программасын орноткусу келет. Макулсузбу?', yes: 'Орнотуу', no: 'Баш тартуу', refused: 'компьютерде четке кагылды', bad: 'уруксат берилбеген буйрук', place: '{d} дискинде орун жок', key: 'Ачкыч {f} файлына жазылды' },
  en: { title: 'Install', q: 'The teacher wants to install “{app}” on this computer. Do you agree?', yes: 'Install', no: 'Refuse', refused: 'refused on the computer', bad: 'command not allowed', place: 'not enough space on drive {d}', key: 'The key was saved to {f}' }
};
// Съгласието вкъщи се иска на езика на човека; останалото отива при администратора
for (const [l, title, q, yes, no] of [
  ['uk', 'Встановлення', 'Викладач хоче встановити «{app}» на цей комп’ютер. Ви згодні?', 'Встановити', 'Відмовитися'],
  ['de', 'Installation', 'Die Lehrkraft möchte „{app}“ auf diesem Computer installieren. Bist du einverstanden?', 'Installieren', 'Ablehnen'],
  ['fr', 'Installation', 'Le professeur veut installer « {app} » sur cet ordinateur. Es-tu d’accord ?', 'Installer', 'Refuser'],
  ['es', 'Instalación', 'El profesor quiere instalar «{app}» en este ordenador. ¿Estás de acuerdo?', 'Instalar', 'Rechazar'],
  ['it', 'Installazione', 'L’insegnante vuole installare «{app}» su questo computer. Sei d’accordo?', 'Installa', 'Rifiuta'],
  ['pt', 'Instalação', 'O professor quer instalar «{app}» neste computador. Concordas?', 'Instalar', 'Recusar'],
  ['ar', 'تثبيت', 'يريد المعلّم تثبيت «{app}» على هذا الحاسوب. هل توافق؟', 'تثبيت', 'رفض'],
  ['hi', 'इंस्टॉल', 'शिक्षक इस कंप्यूटर पर «{app}» इंस्टॉल करना चाहते हैं। क्या आप सहमत हैं?', 'इंस्टॉल करें', 'मना करें'],
  ['ja', 'インストール', '先生がこのPCに「{app}」をインストールしようとしています。同意しますか？', 'インストール', '断る'],
  ['zh', '安裝', '老師想在這台電腦上安裝「{app}」。你同意嗎？', '安裝', '拒絕']]) T[l] = { ...T.en, title, q, yes, no };
const ONLY = ['winget', 'choco'];
const NAME = /^[A-Za-z0-9][\w.+-]{0,127}$/;

// { file, args } или null. Папка се подава само на winget и само ако дискът съществува на ТОЗИ компютър.
function command(p, disks) {
  const id = String((p && (p.id || p.app)) || '');
  if (!p || !ONLY.includes(p.method) || !NAME.test(id) || (p.version && !NAME.test(p.version))) return null;
  if (p.method === 'choco') return { file: 'choco', args: ['install', id, '-y', '--no-progress', ...(p.version ? ['--version', p.version] : [])] };
  const dir = /^[A-Za-z]:\\[^"<>|?*\r\n]{1,200}$/.test(p.dir || '') && (disks || []).some((d) => d.drive.toUpperCase() === p.dir.slice(0, 2).toUpperCase()) ? p.dir : null;
  return { file: 'winget', args: ['install', '-e', '--id', id, '--silent', '--disable-interactivity', '--accept-package-agreements', '--accept-source-agreements', ...(p.version ? ['--version', p.version] : []), ...(dir ? ['--location', dir] : [])], dir };
}
// При преподавателя: предложения, които компютърът на курсиста така или иначе ще откаже, не стигат до одобряване.
const limit = (bridge) => Object.assign({}, bridge, {
  propose: async (name, o) => { const r = await bridge.propose(name, o); return r.ok && !command(r.proposal, []) ? { ok: false, status: 'rejected', reasons: ['winget/choco: —'] } : r; }
});
const tail = (s) => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split(/[\r\n]+/).map((x) => x.trim()).filter((x) => /[A-Za-zА-Яа-я]{3}/.test(x)).slice(-3).join(' · ').slice(0, 300);
const HAVE = [0x8A15002B, 0x8A150061];                    // winget: вече е инсталирана (няма по-нова)

async function run({ proposal, licenseKey, disks, lang, documents, ask }) {
  const t = T[String(lang).slice(0, 2)] || T.en, c = command(proposal, disks);
  if (!c) return { status: 'rejected', log: t.bad };
  const name = String(proposal.app || proposal.id).slice(0, 80);
  const d = c.dir && disks.find((x) => x.drive.toUpperCase() === c.dir.slice(0, 2).toUpperCase());
  if (d && d.freeGB < (proposal.minFreeGB || 2)) return { status: 'failed', log: t.place.replace('{d}', d.drive) };
  if (!(await ask({ type: 'question', title: t.title, message: t.q.replace('{app}', name), detail: c.file + ' ' + c.args.join(' '), buttons: [t.no, t.yes], defaultId: 0, cancelId: 0, noLink: true }))) return { status: 'rejected', log: t.refused };
  const r = await new Promise((ok) => cp.execFile(c.file, c.args, { windowsHide: true, maxBuffer: 16 << 20 }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code >>> 0 : e.code) : 0, out: out + '\n' + err })));
  if (r.code !== 0 && !HAVE.includes(r.code)) return { status: 'failed', log: r.code === 'ENOENT' ? c.file + ': —' : tail(r.out) || 'код ' + r.code };
  let log = '';
  if (licenseKey) { const f = path.join(c.dir && fs.existsSync(c.dir) ? c.dir : documents, name.replace(/[^\w.-]+/g, '_') + '.license.txt'); fs.writeFileSync(f, String(licenseKey)); log = t.key.replace('{f}', f); }
  return { status: 'done', log };
}
// Вътрешните дискове: буква и ГБ (виждат се при преподавателя)
const disks = () => new Promise((ok) => cp.execFile('powershell', ['-NoProfile', '-Command', 'ConvertTo-Json -Compress @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object DeviceID,Size,FreeSpace)'], { windowsHide: true, timeout: 15000 }, (_e, out) => {
  try { ok([].concat(JSON.parse(out)).map((d) => ({ drive: d.DeviceID, totalGB: Math.round(d.Size / 1073741824), freeGB: Math.round(d.FreeSpace / 1073741824) }))); } catch { ok([]); }
}));
module.exports = { command, limit, run, disks };
