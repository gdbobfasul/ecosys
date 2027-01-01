// Version: 1.0253
/* „Пакети за програмиране“ в ⚙ Команди: какво трябва за уроците. Всеки пакет е отделна команда (master/commands.cjs), за да се вижда кой е станал и да се пуска наново само той.
   Има ли на C: под 15 GB, а на D: поне 30, големите пакети отиват на D:. Вече сложеното се прескача. */
'use strict';
// id: име в winget (Microsoft); loc: папка, която се избира; any: пакетът не казва за кого е; own: слага се само при влезлия потребител; size: колко GB заема; gb: колко свободни GB иска; after: какво още, щом е сложен
const LIST = [
  { key: 'php', title: 'PHP', size: 0.2, gb: 1 },
  { key: 'pascal', title: 'Pascal (Lazarus + Free Pascal)', size: 1.8, id: 'Lazarus.Lazarus', loc: 'lazarus', any: true, gb: 3 },
  { key: 'python', title: 'Python', size: 0.2, id: 'Python.Python.3.14', gb: 1 },
  { key: 'vscode', title: 'Visual Studio Code', size: 0.5, id: 'Microsoft.VisualStudioCode', gb: 1 },
  { key: 'git', title: 'Git + Git Bash', size: 0.4, id: 'Git.Git', gb: 1 },
  { key: 'node', title: 'Node.js (JavaScript, TypeScript)', size: 0.2, id: 'OpenJS.NodeJS.LTS', gb: 1 },
  { key: 'ruby', title: 'Ruby on Rails', size: 1.1, id: 'RubyInstallerTeam.RubyWithDevKit.3.4', loc: 'Ruby34-x64', gb: 3 },
  { key: 'perl', title: 'Perl (Strawberry)', size: 0.8, id: 'StrawberryPerl.StrawberryPerl', gb: 2 },
  { key: 'java', title: 'Java (JDK 21)', size: 0.4, id: 'EclipseAdoptium.Temurin.21.JDK', gb: 1 },
  { key: 'sqlite', title: 'SQLite (DB Browser)', size: 0.1, id: 'DBBrowserForSQLite.DBBrowserForSQLite', gb: 1 },
  { key: 'postgres', title: 'PostgreSQL 18 (postgres / postgres)', size: 1, id: 'PostgreSQL.PostgreSQL.18', custom: '--superpassword postgres', gb: 2 },
  { key: 'postman', title: 'Postman', size: 0.5, id: 'Postman.Postman', own: true, gb: 1 },
  { key: 'android', title: 'Android Studio (Kotlin)', size: 4, id: 'Google.AndroidStudio', gb: 8 },
  { key: 'docker', title: 'Docker Desktop', size: 3, id: 'Docker.DockerDesktop', gb: 8 },
];

const HEAD = (p) => `$ProgressPreference = 'SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol = 'Tls12'
function Get-Free($l) { $x = [IO.DriveInfo]::GetDrives() | Where-Object { $_.Name -eq "$($l):\\" -and $_.DriveType -eq 'Fixed' -and $_.IsReady }; if ($x) { $x.AvailableFreeSpace / 1GB } else { 0 } }
$root = 'C:'; if ((Get-Free C) -lt 15 -and (Get-Free D) -ge 30) { $root = 'D:' }
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$admin = (New-Object Security.Principal.WindowsPrincipal $me).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$on = ${p.loc || !p.id ? '$root' : "'C:'"}; $free = [math]::Round((Get-Free $on[0]), 1); if ($free -lt ${p.gb}) { "Only $free GB free on $on, ${p.gb} GB are needed"; exit 1 }
$w = 'winget'
if ($me.IsSystem) { $w = Get-ChildItem "$env:ProgramFiles\\WindowsApps\\Microsoft.DesktopAppInstaller_*_x64__8wekyb3d8bbwe\\winget.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1; if (-not $w) { 'winget: not found for the whole computer'; exit 77 }; $w = $w.FullName }
function Add-Folder($d) { $t = if ($admin) { 'Machine' } else { 'User' }; $was = [Environment]::GetEnvironmentVariable('Path', $t); if (($was -split ';') -notcontains $d) { [Environment]::SetEnvironmentVariable('Path', ($was.TrimEnd(';') + ';' + $d).TrimStart(';'), $t) }; $env:Path = $d + ';' + $env:Path }
`;
// Без права инсталаторът би показал въпроса на Windows на екрана: тогава изобщо не тръгва
const WG = (p) => `${p.own ? '' : "if (-not $admin) { 'Administrator rights are missing. Nothing was started'; exit 1 }\n"}$flags = @('install', '-e', '--id', '${p.id}', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'${p.custom ? `, '--custom', '${p.custom}'` : ''})
${p.loc ? `$dir = "$root\\${p.loc}"; $flags += @('--location', $dir)\n` : ''}${p.any ? '' : "if ($me.IsSystem) { $flags += @('--scope', 'machine') }\n"}& $w @flags | Where-Object { $_ -match '[a-z]{3}' -and $_ -notmatch '\\d ?%|[KM]B /' }
$c = $LASTEXITCODE
if ($c -eq -1978335216) { exit 77 }
if (@(-1978335189, -1978335135) -contains $c) { 'OK: already installed'; $c = 0 }
$restart = $c -eq -1978334967; if ($c -and -not $restart) { "winget code $c"; exit $c }
`;
// PHP: официалният архив с проверка на сумата; php.ini с това, което искат уроците (български букви, SQLite, картинки, https)
const PHP = `$has = [version]'0.0'; try { $has = [version]((Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\VisualStudio\\14.0\\VC\\Runtimes\\x64' -ErrorAction Stop).Version.TrimStart('v')) } catch {}
if ($has -lt [version]'14.44') { if (-not $admin) { 'Administrator rights are missing. Nothing was started'; exit 1 }; & $w install -e --id 'Microsoft.VCRedist.2015+.x64' --source winget --silent --accept-package-agreements --accept-source-agreements --disable-interactivity | Out-Null }
$site = 'https://downloads.php.net/~windows/releases/'
$all = Invoke-RestMethod ($site + 'releases.json') -UseBasicParsing
$v = $all.PSObject.Properties.Name | Sort-Object { [version]$_ } | Select-Object -Last 1; $r = $all.$v
$z = ($r.PSObject.Properties | Where-Object { $_.Name -match '^ts-vs\\d+-x64$' } | Select-Object -First 1).Value.zip
$dir = if ($admin -or $root -eq 'D:') { "$root\\php" } else { "$env:LOCALAPPDATA\\Programs\\php" }; $exe = Join-Path $dir 'php.exe'
$old = if (Test-Path $exe) { (& $exe -n -r 'echo PHP_VERSION;') } else { '' }
if ($old -eq $r.version) { "PHP $old is already here" } else {
  $f = Join-Path $PSScriptRoot 'php.zip'; & curl.exe -fsSL --retry 3 -o $f ($site + $z.path); if ($LASTEXITCODE) { "Download failed, curl code $LASTEXITCODE"; exit 1 }
  if ((Get-FileHash $f -Algorithm SHA256).Hash -ne $z.sha256) { 'The file is damaged. Nothing was installed'; exit 1 }
  New-Item -ItemType Directory -Force $dir | Out-Null; Expand-Archive $f $dir -Force -ErrorAction Stop; Remove-Item $f
}
$ini = Join-Path $dir 'php.ini'
if (-not (Test-Path $ini)) {
  $t = [IO.File]::ReadAllText((Join-Path $dir 'php.ini-development')) -replace '(?m)^;\\s*extension_dir = "ext"', ('extension_dir = "' + ($dir -replace '\\\\', '/') + '/ext"')
  foreach ($e in 'curl', 'fileinfo', 'gd', 'intl', 'mbstring', 'mysqli', 'openssl', 'pdo_mysql', 'pdo_pgsql', 'pdo_sqlite', 'pgsql', 'sqlite3', 'zip') { $t = $t -replace "(?m)^;extension=$e\\b", "extension=$e" }
  [IO.File]::WriteAllText($ini, $t, (New-Object Text.UTF8Encoding $false))
}
Add-Folder $dir
$out = & $exe -r "echo PHP_VERSION, extension_loaded('mbstring') && extension_loaded('pdo_sqlite') ? ' ok' : ' extensions are missing';"
"PHP $out · $dir"; if ("$out" -notmatch ' ok$') { exit 1 }
`;
const AFTER = {
  pascal: `$fpc = Get-ChildItem "$dir\\fpc\\*\\bin\\*\\fpc.exe", 'C:\\lazarus\\fpc\\*\\bin\\*\\fpc.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $fpc) { 'Free Pascal was not found after the installation'; exit 1 }; Add-Folder $fpc.DirectoryName; "Free Pascal $(& $fpc.FullName -iV) · $($fpc.FullName)"
`,
  ruby: `$gem = @("$dir\\bin\\gem.cmd", 'C:\\Ruby34-x64\\bin\\gem.cmd') | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $gem) { 'Ruby was not found after the installation'; exit 1 }; $bin = Split-Path $gem; Add-Folder $bin
& "$bin\\ruby.exe" -S gem install rails sqlite3 --no-document --conservative | Select-Object -Last 3; if ($LASTEXITCODE) { "Rails was not installed, code $LASTEXITCODE"; exit 1 }
"Ruby $(& "$bin\\ruby.exe" -e 'print RUBY_VERSION') · $(& "$bin\\ruby.exe" -S rails --version)"
`,
};
const script = (p) => `# ${p.title}${p.id ? ' (winget: ' + p.id + ')' : ' (https://www.php.net)'}\n` + HEAD(p) + (p.id ? WG(p) : PHP) + (AFTER[p.key] || '') + "'OK: ready. Open a new terminal window'" + (p.id ? '\nif ($restart) { exit 3010 }' : '') + '\nexit 0';
const pick = (keys) => LIST.filter((p) => (Array.isArray(keys) ? keys : []).includes(p.key)).map((p) => ({ app: p.id || 'PHP.PHP', title: p.title, as: 'admin', script: script(p) }));
module.exports = { LIST, pick };
