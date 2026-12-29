// Version: 1.0253
/* Снимките към уроците: пакетът, тегленето (прекъснато, сменено, подправено) и пълните уроци. node test/lesson-pics.test.cjs */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), http = require('http'), CRS = require('../shared/courses.cjs');
const LEARN = path.join(__dirname, '../../../desktop/pupikes-apps/install-n-learn/student'), make = require(path.join(LEARN, 'pictures.cjs'));
let n = 0, bad = 0; const test = async (t, f) => { try { await f(); n++; console.log('  ✓ ' + t); } catch (e) { bad++; console.log('  ✗ ' + t + ' — ' + e.stack); } };
const pack = (o) => { const head = {}, parts = []; let at = 0; for (const [k, b] of Object.entries(o)) { head[k] = [at, b.length, 'Автор', 'CC0']; at += b.length; parts.push(b); } const h = Buffer.from(JSON.stringify(head)), l = Buffer.alloc(4); l.writeUInt32LE(h.length); return Buffer.concat([Buffer.from('PUPICS1\n'), l, h, ...parts]); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pics-')), sha = (b) => crypto.createHash('sha256').update(b).digest('hex'), a = crypto.randomBytes(300000), b = crypto.randomBytes(200000);
  let body = pack({ a, b }), want = null, cut = 0, ranges = [];
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/lesson-pics.json')) return r.end(JSON.stringify({ ai: { file: 'lesson-pics-ai.pack', size: body.length, sha256: want || sha(body), count: 2 }, '../x': { file: 'x' } }));
    const from = Number((/bytes=(\d+)-/.exec(q.headers.range || '') || [])[1] || 0); ranges.push(from); const part = body.subarray(from); r.writeHead(from ? 206 : 200, { 'Content-Length': part.length });
    if (cut) { cut--; r.write(part.subarray(0, 250000)); setTimeout(() => r.destroy(), 80); } else r.end(part);
  }); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const site = 'http://127.0.0.1:' + srv.address().port + '/', P = make({ dir, site });
  await test('преди теглене: казва колко е, снимка няма', async () => { await P.look(); assert.strictEqual(P.state('ai').size, body.length); assert.strictEqual(P.state('ai').have, false); assert.strictEqual(P.pic('ai', 'a'), null); assert.strictEqual(P.state('english').size, 0); });
  await test('прекъснато теглене продължава от същото място', async () => { cut = 1; await P.get('ai'); assert(P.state('ai').have); assert.strictEqual(ranges[0], 0); assert(ranges[1] > 0, 'започна отначало'); const x = P.pic('ai', 'b'); assert(Buffer.from(x.src.split(',')[1], 'base64').equals(b)); assert.strictEqual(x.by, 'Автор'); assert.strictEqual(P.pic('ai', 'constructor'), null); });
  await test('второ натискане и ново пускане не теглят пак, работи и без интернет', async () => { const was = ranges.length; await P.get('ai'); const Q = make({ dir, site: 'http://127.0.0.1:1/' }); assert(Q.state('ai').have); assert(Q.pic('ai', 'a')); assert.strictEqual(ranges.length, was); });
  await test('нови снимки: старите се виждат, докато дойдат новите', async () => { const c = crypto.randomBytes(1000); body = pack({ a, b, c }); const Q = make({ dir, site }); await Q.look(); assert.strictEqual(Q.state('ai').have, false); assert(Q.pic('ai', 'a')); await Q.get('ai'); assert(Q.pic('ai', 'c')); assert.strictEqual(fs.readdirSync(dir).length, 1); });
  await test('списъкът с уроците: всяка снимка я има, с автор и лиценз', async () => { const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, '../../../deploy-scripts/lesson-pics.mjs'), '--check'], { encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stdout); });
  await test('пълните уроци не са кратки и имат въпроси', async () => {
    const DIR = path.join(__dirname, '../shared/lessons-full'), KIND = new Set(['text', 'bullets', 'code', 'image', 'pics', 'diagram', 'check']), DG = { flow: 'items', hub: 'items', bars: 'items', layers: 'items', table: 'rows', keys: 'mark' }; let all = 0;
    for (const c of fs.readdirSync(DIR)) for (const f of fs.readdirSync(path.join(DIR, c))) { const C = CRS.courseByKey(c), part = /^(.+-\d{3})-(sat|sun)\.json$/.exec(f), own = /-w(\d+)-(\d+)\.json$/.exec(f), l = part ? C.parts[C.lessons.find((x) => x.id === part[1]).n][part[2]] : own ? C.weekendLessons[own[1]][own[2] - 1] : C.lessons.find((x) => x.id + '.json' === f); assert(l && l.full, f); all++; const bs = l.slides.flatMap((s) => { assert(s.title && s.blocks.length, f); return s.blocks; });
      for (const x of bs) { assert(KIND.has(x.type), f + ' ' + x.type); if (x.type === 'diagram') assert(Array.isArray(x[DG[x.kind]]), f + ' ' + x.kind); }
      assert(bs.some((x) => x.type === 'check'), f + ' без въпроси'); const words = JSON.stringify(l.slides).split(/\s+/).length; assert(words > (part ? 500 : own ? 1500 : 1800), f + ' само ' + words + ' думи'); }
    assert(all > 0);
  });
  await test('бутонът и съобщенията са на 15-те езика', async () => { const L = require(path.join(LEARN, 'langs.js')), html = fs.readFileSync(path.join(LEARN, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(LEARN, 'blocks.js'), 'utf8'), PX = new Function(/const PX = \{[\s\S]*?\n\};/.exec(html)[0] + 'return PX')(), PT = new Function(/const PT = \{[\s\S]*?\n  \};/.exec(js)[0] + 'return PT')(); for (const l of L.CODES.filter((x) => x !== 'es-MX')) { assert.strictEqual((PX[l] || []).length, 5, l); assert(PX[l][0].includes('{mb}') && PX[l][2].includes('{p}'), l); assert.strictEqual(PT[l].split('|').length, 5, l); } });
  srv.closeAllConnections(); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log(`\n== Общо: ${n} успешни, ${bad} провалени ==`); process.exit(bad ? 1 : 0);
})();
