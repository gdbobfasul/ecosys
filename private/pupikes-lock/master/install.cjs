// Version: 1.0253
/* „Инсталирай“ в -admin: търсене (драйвери на NVIDIA с по-старите версии, каталогът на Microsoft — winget), подробности с лиценза и готовата команда.
   Само търси и подготвя. Пуска го човекът от екрана; изпълнява го master/commands.cjs (preset inst или app). */
'use strict';
const { execFile } = require('child_process');
const NV = 'https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php', NVLIST = 'https://www.nvidia.com/Download/API/lookupValueSearch.aspx?TypeID=3';
const NVLIC = 'https://www.nvidia.com/en-us/drivers/geforce-license/';
const APP = /^[A-Za-z0-9][\w+-]*(\.[\w+-]+)+$/, VER = /^[A-Za-z0-9][\w.+-]{0,40}$/, CARD = /^(GeForce|NVIDIA|TITAN|Quadro)[\w .()+-]{2,50}$/i, NVURL = /^https:\/\/([a-z]+\.)?download\.nvidia\.com\/[\w./-]+\.exe$/;
const card = (s) => String(s || '').replace(/\(R\)|\(TM\)/gi, '').replace(/^\s*NVIDIA\s+(?=\S)/i, '').replace(/\s+/g, ' ').trim();
const cache = new Map();      // адрес → { at, v }; отговорът на NVIDIA за дълъг списък идва и за 20 секунди
async function ask(url, json) {
  const c = cache.get(url); if (c && Date.now() - c.at < 1800000) return c.v;
  const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const v = json ? await r.json() : await r.text(); cache.set(url, { at: Date.now(), v }); return v;
}
const un = (s) => { try { return decodeURIComponent(s || ''); } catch { return String(s || ''); } };

// Версиите за тази карта, най-новата отпред. win11: друг списък при NVIDIA.
async function nvidia(name, win11) {
  const want = card(name).toLowerCase(), xml = await ask(NVLIST); let id = null;
  for (const m of xml.matchAll(/<LookupValue[^>]*ParentID="(\d+)"[^>]*>\s*<Name>([^<]*)<\/Name>\s*<Value>(\d+)/g)) if (card(m[2]).toLowerCase() === want) { id = [m[1], m[3]]; break; }
  if (!id) return [];
  const j = await ask(`${NV}?func=DriverManualLookup&psfid=${id[0]}&pfid=${id[1]}&osID=${win11 ? 135 : 57}&languageCode=1033&beta=0&isWHQL=1&dltype=-1&dch=1&upCRD=0&sort1=0&numberOfResults=20`, true);
  return (j.IDS || []).map((x) => x.downloadInfo || {}).filter((d) => VER.test(d.Version || '') && NVURL.test(d.DownloadURL || ''))
    .map((d) => ({ kind: 'nvidia', card: card(name), ver: d.Version, title: un(d.Name) + ' ' + d.Version, date: un(d.ReleaseDateTime), size: un(d.DownloadURLFileSize), url: d.DownloadURL, page: /^https:\/\/www\.nvidia\.com\//.test(d.DetailsURL || '') ? d.DetailsURL : '' }));
}

const winget = (args) => new Promise((ok, no) => execFile('winget', [...args, '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { windowsHide: true, timeout: 60000, maxBuffer: 8e6, encoding: 'utf8' },
  (e, out) => (e && e.code === 'ENOENT' ? no(new Error('no-winget')) : ok(String(out || '').split(/\r?\n/).map((l) => l.split('\r').pop()).join('\n')))));
// Таблицата на winget е с колони по ширина; източноазиатските знаци заемат две места
const cells = (l) => { const a = []; for (const ch of l) { a.push(ch); if (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/.test(ch)) a.push(''); } return a; };
function table(text) {
  const L = text.split('\n'), i = L.findIndex((l) => /^-{10,}\s*$/.test(l)); if (i < 1) return [];
  const at = [...L[i - 1].matchAll(/\S+(?: \S+)*/g)].map((m) => cells(L[i - 1].slice(0, m.index)).length);
  return L.slice(i + 1).filter((l) => l.trim()).map((l) => { const c = cells(l); return at.map((a, k) => c.slice(a, at[k + 1]).join('').trim()); });
}
async function find(q) {
  q = String(q || '').replace(/[\x00-\x1f"]/g, ' ').trim().replace(/^-+/, '').slice(0, 80); if (!q) return [];
  return table(await winget(['search', '--query', q, '--count', '40'])).filter((r) => APP.test(r[1] || '')).map((r) => ({ kind: 'winget', id: r[1], title: r[0], ver: r[2] }));
}
async function details(id, ver) {
  if (!APP.test(id || '') || (ver && !VER.test(ver))) throw new Error('bad-app');
  const [show, vers] = await Promise.all([winget(['show', '-e', '--id', id, ...(ver ? ['--version', ver] : [])]), ver ? null : winget(['show', '-e', '--id', id, '--versions'])]);
  const get = (k) => { const m = new RegExp('^\\s*' + k + ': *(\\S.*)$', 'mi').exec(show); return m ? m[1].trim() : ''; }, link = (k) => { const u = get(k); return /^https?:\/\/\S+$/.test(u) ? u : ''; };
  return { ver: get('Version'), maker: get('Publisher'), page: link('Homepage'), lic: get('License'), licUrl: link('License Url'), url: link('Installer Url'), text: show.trim().slice(0, 12000),
    ...(vers && { vers: vers.split('\n').slice(vers.split('\n').findIndex((l) => /^-{3,}\s*$/.test(l)) + 1).map((l) => l.trim()).filter((l) => VER.test(l)).slice(0, 60) }) };
}

const q = (s) => "'" + String(s).replace(/['\u2018\u2019\u201a\u201b]/g, "''") + "'";
// Драйвер на NVIDIA: проверява картата и мястото, слага тихо (неподписан файл само дава предупреждение; повреден спира), без рестарт, и сверява версията след това.
// Процентът на свалянето отива в out\<номер>.txt, откъдето го чете client/run.cjs (само в залата).
const driver = (x) => `# ${x.card}: NVIDIA ${x.ver}
# ${x.url}
# License / Лиценз: ${NVLIC}
$url = ${q(x.url)}
$job = Split-Path $PSScriptRoot -Leaf; $base = Split-Path (Split-Path $PSScriptRoot); $note = if ((Split-Path (Split-Path $PSScriptRoot) -Leaf) -eq 'work') { "$base\\out\\$job.txt" }
function Say-Step($t) { if ($note) { try { [IO.File]::WriteAllText($note, $t) } catch {} } }
function Get-Card { Get-CimInstance Win32_VideoController | Where-Object { ($_.Name -replace '^NVIDIA\\s+', '') -eq ${q(x.card)} } | Select-Object -First 1 }
$g = Get-Card; if (-not $g) { throw ${q('This computer does not have ' + x.card)} }
"Before: $($g.Name), driver $($g.DriverVersion)"
$free = [math]::Round((Get-PSDrive ($env:SystemDrive[0])).Free / 1GB, 1); if ($free -lt 5) { throw "Only $free GB free on $env:SystemDrive, 5 GB are needed" }
$f = Join-Path $PSScriptRoot 'driver.exe'
$all = [int64]((& curl.exe -sIL --max-time 60 $url | Select-String '^content-length: *(\\d+)' | Select-Object -Last 1).Matches.Groups[1].Value)
$t0 = [Diagnostics.Stopwatch]::StartNew()
$c = Start-Process curl.exe -ArgumentList ('-fsSL --retry 5 --retry-delay 5 --connect-timeout 30 --speed-limit 1000 --speed-time 120 -o "' + $f + '" ' + $url) -WindowStyle Hidden -PassThru; $null = $c.Handle
while (-not $c.WaitForExit(3000)) { if ((Test-Path $f) -and $all) { $n = (New-Object IO.FileInfo $f).Length; if ($n) { Say-Step ('DOWNLOAD {0} {1} {2} {3}' -f [int]($n / 1MB), [int]($all / 1MB), [int][math]::Floor(100 * $n / $all), [int](($all - $n) * $t0.Elapsed.TotalSeconds / $n)) } } }
if ($c.ExitCode) { throw "Download failed, curl code $($c.ExitCode)" }
$s = Get-AuthenticodeSignature -LiteralPath $f
"Downloaded: $([math]::Round((Get-Item $f).Length / 1MB)) MB"
if ($s.Status -eq 'HashMismatch') { throw 'The file is damaged: it was changed after it was signed. Nothing was installed' }
if ($s.Status -ne 'Valid') { "WARNING: the file is not signed ($($s.Status)). Installing anyway" } elseif ($s.SignerCertificate.Subject -notmatch 'O="?NVIDIA Corporation') { "WARNING: signed by another publisher: $($s.SignerCertificate.Subject)" } else { 'Signed by NVIDIA' }
Say-Step 'INSTALL'
$p = Start-Process $f -ArgumentList '-s${x.clean ? ' -clean' : ''} -noreboot -noeula' -PassThru; $null = $p.Handle
if (-not $p.WaitForExit(2700000)) { throw 'The installer is still running after 45 minutes' }
"Installer finished, code $($p.ExitCode)"
$v = "$((Get-Card).DriverVersion)"; "After: driver $v"
$d = $v -replace '\\D', ''; if ($d.Length -ge 5 -and $d.Substring($d.Length - 5) -eq '${x.ver.replace(/\D/g, '')}') { ${q('OK: NVIDIA ' + x.ver + ' is installed. Restart the computer.')}; exit 3010 }
${q('NVIDIA ' + x.ver + ' is NOT installed')}
exit 1`;

// Какво ще тръгне за избраното. Всичко се проверява и тук: екранът може да е и на телефона.
function build(x) {
  if (!x) return null;
  if (x.kind === 'nvidia') {
    const c = card(x.card); if (!CARD.test(c) || !/^\d{3}\.\d{2}$/.test(x.ver || '') || !NVURL.test(x.url || '')) return null; const v = { card: c, ver: x.ver, url: x.url, clean: !!x.clean };
    return { preset: 'inst', title: 'NVIDIA ' + v.ver + ' · ' + c, as: 'admin', script: driver(v), inst: { name: 'NVIDIA ' + v.ver + ' (' + c + ')', from: v.url, lic: NVLIC } };
  }
  if (x.kind === 'winget') { if (!APP.test(x.id || '') || (x.ver && !VER.test(x.ver))) return null; const lic = /^https?:\/\/[^\s'"]+$/.test(x.licUrl || '') ? x.licUrl : String(x.lic || '').replace(/[\r\n]/g, ' ').slice(0, 80);
    return { app: x.id, appVer: x.ver || null, title: x.id + (x.ver ? ' ' + x.ver : ''), as: 'admin', inst: { name: x.id + (x.ver ? ' ' + x.ver : ''), from: 'winget (Microsoft): ' + x.id, lic } }; }
  return null;
}
module.exports = { nvidia, find, details, build, table, card, NVLIC };
