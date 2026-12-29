// Version: 1.0253
/* Частта на Pupikes-Desk, която вижда системните прозорци на Windows („Искате ли да разрешите…“, екрана за вход).
   Тя е услуга и се слага само с администраторски права, а Pupikes-Desk се инсталира без тях. В залата -admin я праща
   сам като подписана команда; самият файл пътува в нея, за да не зависи от нищо, което клиент може да подмени на компютъра. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const FILES = [path.join(__dirname, 'desk-service.b64'), path.join(__dirname, '../../pupikes-desk/electron/service-b64.txt')];
let got;
function load() {
  if (got !== undefined) return got; got = null;
  for (const f of FILES) { try { const b = Buffer.from(fs.readFileSync(f, 'utf8').replace(/\s+/g, ''), 'base64'); if (b.length > 1000 && b[0] === 0x4d && b[1] === 0x5a) { got = { bytes: b, ver: crypto.createHash('sha256').update(b).digest('hex') }; break; } } catch {} }
  return got;
}
const ABOUT = 'Pupikes-Desk: service for the Windows system prompts (PupikesDeskSecure)';
const script = () => { const s = load(); return `$name = 'PupikesDeskSecure'; $dir = "$env:ProgramFiles\\Pupikes-Desk-Service"; $exe = "$dir\\PupikesDeskService.exe"; $data = "$env:ProgramData\\PupikesDesk"
$in = New-Object IO.MemoryStream (,[Convert]::FromBase64String('${zlib.gzipSync(s.bytes, { level: 9 }).toString('base64')}'))
$z = New-Object IO.Compression.GZipStream $in, ([IO.Compression.CompressionMode]::Decompress); $o = New-Object IO.MemoryStream; $z.CopyTo($o); $bytes = $o.ToArray()
$sha = -join ([Security.Cryptography.SHA256]::Create().ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') })
if ($sha -ne '${s.ver}') { 'BAD FILE'; exit 1 }
$sc = "$env:SystemRoot\\System32\\sc.exe"; $svc = Get-Service $name -ErrorAction SilentlyContinue
if ($svc) { & $sc failure $name reset= 0 actions= '""' | Out-Null; if ($svc.Status -ne 'Stopped') { Stop-Service $name -Force -ErrorAction SilentlyContinue } }
Get-Process PupikesDeskService -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $dir, $data | Out-Null
& "$env:SystemRoot\\System32\\icacls.exe" $data /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
for ($i = 0; ; $i++) { try { [IO.File]::WriteAllBytes($exe, $bytes); break } catch { if ($i -ge 20) { throw }; Start-Sleep -Milliseconds 500 } }
$bin = '"' + $exe + '"'
if ($svc) { $r = Get-CimInstance Win32_Service -Filter "Name='$name'" | Invoke-CimMethod -MethodName Change -Arguments @{ PathName = $bin; StartMode = 'Automatic' }; if ($r.ReturnValue -ne 0) { "CHANGE $($r.ReturnValue)"; exit 1 } }
else { New-Service -Name $name -BinaryPathName $bin -DisplayName 'Pupikes-Desk Secure Access' -StartupType Automatic | Out-Null }
& $sc failure $name reset= 60 actions= restart/5000/restart/5000/restart/10000 | Out-Null
Start-Service $name; (Get-Service $name).WaitForStatus('Running', '00:00:20')
'OK: Pupikes-Desk service is running'
exit 0`; };
module.exports = { load, script, ABOUT };
