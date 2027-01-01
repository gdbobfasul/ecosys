// Version: 1.0253
'use strict';
// Общ буфер за копиране през Pupikes-Desk: текст, файлове и папки в двете посоки. Работи само докато има връзка с пълен достъп.
// Буфера го държи малка програма (clip.cs, PowerShell я събира при пускане). Имената и размерите отиват веднага, съдържанието — чак при поставяне.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const MAX = 60000, MANY = 20000, PART = 256 * 1024;
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\.|$)/i;
// Имената идват от другия компютър: само чисти имена вътре в папката, в която човекът поставя — без „..“, дискове и забранени знаци
const nameOk = (p) => typeof p === 'string' && p.length > 0 && p.length < 260 && p.split('\\').every((x) => x && x !== '.' && x !== '..' && !/[<>:"/|?*\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(x) && !/[. ]$/.test(x) && !RESERVED.test(x));
const num = (n) => Number.isSafeInteger(n) && n >= 0;
function clean(items) { const out = []; let skip = 0; (Array.isArray(items) ? items : []).slice(0, MANY).forEach((x, i) => { if (x && nameOk(x.p) && num(x.s)) out.push({ i, d: !!x.d, s: x.d ? 0 : x.s, m: num(x.m) && x.m < 4e12 ? x.m : 0, p: x.p }); else skip++; }); return { out, skip }; }
/** Избраните файлове и папки → [{abs, p, d, s, m}]. Преки пътища към други папки не се следват. */
async function scan(list, alive = () => true) {
  const out = []; let skip = 0;
  const add = async (abs, p) => {
    if (!alive()) return; if (out.length >= MANY) throw new Error('many'); let st; try { st = await fs.promises.lstat(abs); } catch (_) { skip++; return; }
    if (st.isSymbolicLink() || !(st.isFile() || st.isDirectory()) || !nameOk(p)) { skip++; return; }
    out.push({ abs, p, d: st.isDirectory(), s: st.isDirectory() ? 0 : st.size, m: Math.max(0, Math.round(st.mtimeMs)) });
    if (st.isDirectory()) { let l = []; try { l = await fs.promises.readdir(abs); } catch (_) { skip++; } for (const n of l) await add(path.join(abs, n), p + '\\' + n); }
  };
  for (const f of list) await add(f, path.basename(f) || f.replace(/[^a-z]/gi, '') || 'disk'); return { items: out, skip };
}
function clip({ send, run = spawn }) {
  let ps = null, turn = 0, offers = new Map(), wanted = new Map();
  const put = (kind, ...b) => { if (!ps || !ps.stdin.writable) return false; const d = Buffer.concat(b), h = Buffer.alloc(5); h[0] = kind; h.writeInt32LE(d.length, 1); ps.stdin.write(h); ps.stdin.write(d); return true; }, n4 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
   const line = async (l) => {
    const [k, a, b, c, d] = l.trim().split(' '), dec = () => Buffer.from(a, 'base64').toString('utf8');
    if (k === 'T') { turn++; send({ t: 'text', text: dec() }); }
    else if (k === 'B') { turn++; send({ t: 'big' }); }
    else if (k === 'F') { const my = ++turn; let r; try { r = await scan(dec().split('\n'), () => my === turn); } catch (_) { if (my === turn) send({ t: 'many' }); return; } if (my !== turn || !ps || !r.items.length) return;
      const id = crypto.randomBytes(8).toString('hex'); offers.set(id, r.items); while (offers.size > 4) offers.delete(offers.keys().next().value); send({ t: 'list', id, skip: r.skip, items: r.items.map(({ p, d: dir, s, m }) => ({ p, d: dir ? 1 : 0, s, m })) }); }
    else if (k === 'G') send({ t: 'get', req: +a, id: b, i: wanted.has(b) ? wanted.get(b)[+c] : -1, o: +d });
    else if (k === 'P') send({ t: 'pos', req: +a, pos: +b });
    else if (k === 'C') send({ t: 'close', req: +a });
    else if (k === 'O' || k === 'X') send({ t: 'put', id: a, ok: k === 'O' });
  };
  const start = () => {
    if (ps || process.platform !== 'win32') return;
    const src = fs.readFileSync(path.join(__dirname, 'clip.cs'), 'utf8'), boot = "$ErrorActionPreference='Stop';$n=[int][Console]::In.ReadLine();$b=New-Object char[] $n;$k=0;while($k -lt $n){$k+=[Console]::In.Read($b,$k,$n-$k)};$s=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((New-Object string (,$b))));Add-Type -TypeDefinition $s -ReferencedAssemblies System.Windows.Forms;[PkClip.App]::Run()";
    const p = ps = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', boot], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); let buf = '', queue = [], ready = false; const code = Buffer.from(src).toString('base64');
    // Докато програмата се събира, нищо двоично не влиза във входа ѝ — чака на опашка
    const raw = p.stdin.write.bind(p.stdin); raw(code.length + '\n' + code); p.stdin.write = (d) => (ready ? raw(d) : (queue.push(d), true)); p.stdin.on('error', () => {});
    p.on('error', () => { if (ps === p) ps = null; }); p.on('exit', () => { if (ps === p) ps = null; });
    p.stdout.on('data', (d) => { buf += d; const l = buf.split('\n'); buf = l.pop(); for (const x of l) { if (x.trim() === 'R') { ready = true; for (const q of queue) raw(q); queue = []; continue; } if (ps === p) line(x).catch(() => {}); } });
  };
  const stop = () => { const p = ps; ps = null; turn++; offers = new Map(); wanted = new Map(); if (!p) return; try { p.stdin.end(); } catch (_) {} const t = setTimeout(() => { try { p.kill(); } catch (_) {} }, 2500); p.on('exit', () => clearTimeout(t)); if (t.unref) t.unref(); };
  const text = (t) => typeof t === 'string' && t.length > 0 && t.length <= MAX && put(5, Buffer.from(t));
  const offer = (id, items) => { if (!/^[0-9a-f]{16}$/.test(id)) return null; const r = clean(items); if (!r.out.length) return null; wanted.set(id, r.out.map((x) => x.i)); while (wanted.size > 4) wanted.delete(wanted.keys().next().value); return put(2, Buffer.from([id, ...r.out.map((x) => `${x.d ? 1 : 0} ${x.s} ${x.m} ${x.p}`)].join('\n'))) ? { skip: r.skip } : null; };
  const data = (req, b) => num(req) && put(3, n4(req), Buffer.from(b)), fail = (req) => num(req) && put(4, n4(req));
  /** Парче от файл, който АЗ съм копирал: само от обявените. null = не може, празно = край. */
  const read = async (id, i, at) => {
    const o = offers.get(id), x = o && o[i]; if (!x || x.d || !num(at)) return null; if (at >= x.s) return Buffer.alloc(0); let h;
    try { h = await fs.promises.open(x.abs, 'r'); const b = Buffer.alloc(Math.min(PART, x.s - at)), r = await h.read(b, 0, b.length, at); return r.bytesRead ? b.subarray(0, r.bytesRead) : null; } catch (_) { return null; } finally { if (h) await h.close().catch(() => {}); }
  };
  return { start, stop, text, offer, data, fail, read };
}
module.exports = { clip, clean, scan, nameOk, MAX, MANY };
