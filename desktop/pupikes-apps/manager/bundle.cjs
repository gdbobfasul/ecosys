// Version: 1.0252
// Чантата на Pupikes-Manager: десетте програми в един инсталатор, без никакво теглене после.
// Всички ползват един и същ Electron, затова в manager/bundle/ влизат малки инсталатори само със собствената част на
// всяка програма; двигателя си взимат от инсталирания до тях Manager. Иначе те са истински: същите папка, ярлик,
// деинсталиране и собствен автоматичен ъпдейт като при обикновения инсталатор.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawnSync } = require('child_process');
const HERE = path.join(__dirname, '..'), ROOT = path.join(HERE, '../..'), OUT = path.join(__dirname, 'bundle');
const EB = path.join(HERE, 'node_modules/electron-builder/cli.js');
const APPS = [   // [папка, подпапка на ъпдейтъра, admin = слага се само където е програмата на администратора]; редът е като бутоните
  ['private/pupikes-lock/release/office', 'club'], ['private/pupikes-lock/release/home', 'club'], ['desktop/pupikes-apps/install-n-learn'], ['private/pupikes-desk', 'electron/pupikes-updater'], ['private/pupikes-sendto', 'electron/pupikes-updater'],
  ['desktop/pupikes-apps/authenticator'], ['desktop/pupikes-apps/organizer'], ['desktop/pupikes-apps/chat'], ['desktop/pupikes-apps/ai'], ['desktop/pupikes-apps/accounting', 'pupikes-updater', 'admin']
];
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function eb(dir, args) {
  const r = spawnSync(process.execPath, [EB, '--projectDir', dir, '--win', ...args], { cwd: HERE, encoding: 'utf8' });
  if (r.status !== 0) throw new Error((r.stdout + r.stderr).split('\n').filter((l) => /⨯|rror/.test(l)).slice(0, 6).join('\n') || 'electron-builder ' + r.status);
}
// Двигателят: всичко в папката без resources и без самия .exe на програмата (той е същият electron.exe, но със своето име вътре)
const engine = (u, exe) => fs.readdirSync(u, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(u, path.join(e.parentPath, e.name)).replace(/\\/g, '/'))
  .filter((f) => !f.startsWith('resources/') && f !== exe).map((f) => f + ':' + sha(path.join(u, f))).sort().join('\n');

const RUNTIME = `  SetOverwrite on
  ClearErrors
  CopyFiles /SILENT "$EXEDIR\\..\\..\\*.dll" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\*.pak" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\*.bin" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\*.dat" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\*.json" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\LICENSE*" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\locales" "$INSTDIR"
  CopyFiles /SILENT "$EXEDIR\\..\\..\\Pupikes-Manager.exe" "$INSTDIR\\\${APP_EXECUTABLE_FILENAME}"
  IfErrors 0 +3
  SetErrorLevel 3
  Quit
  ; Взетият .exe носи името на Manager → получава своето. Не стане ли, програмата пак работи.
  Push $0
  System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", t "1")i'
  nsExec::Exec '"$EXEDIR\\..\\..\\Pupikes-Manager.exe" "$EXEDIR\\win-name\\after-pack.cjs" "$INSTDIR\\\${APP_EXECUTABLE_FILENAME}" "\${PRODUCT_NAME}" "\${VERSION}"'
  Pop $0
  System::Call 'kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE", i 0)i'
  Pop $0
`;

// built = папките, вече билднати в това пускане (техният win-unpacked е пресен)
// Услугата на Pupikes-Desk за системните прозорци иска администраторски права: при ръчна инсталация Windows пита веднъж, при тиха не пита.
const DESK_SVC = `  IfSilent desk_svc_end 0
  ReadRegStr $1 HKLM "SYSTEM\\CurrentControlSet\\Services\\PupikesDeskSecure" "ImagePath"
  StrCmp $1 "" 0 desk_svc_end
  StrCpy $1 "$LOCALAPPDATA\\Programs\\pupikes-desk\\resources\\app.asar.unpacked\\electron\\service\\PupikesDeskService.exe"
  IfFileExists "$1" 0 desk_svc_end
  ExecShellWait "runas" "$1" "--setup" SW_HIDE
  desk_svc_end:
  ClearErrors
`;
module.exports = function bundle(built) {
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
  const W = path.join(ROOT, 'app-shared/win-name'), wn = path.join(OUT, 'win-name'); fs.cpSync(path.join(W, 'after-pack.cjs'), path.join(wn, 'after-pack.cjs'));
  for (const m of ['resedit', 'pe-library']) for (const f of ['package.json', 'dist', 'LICENSE']) if (fs.existsSync(path.join(W, 'node_modules', m, f))) fs.cpSync(path.join(W, 'node_modules', m, f), path.join(wn, 'node_modules', m, f), { recursive: true, filter: (x) => !/\.(d\.ts|map)$/.test(x) });
  const tmp = path.join(__dirname, 'release/slim'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
  let same = '', nsh = '!define PL_OWN\n!include "' + path.join(ROOT, 'app-shared/installer/setup.nsh') + '"\n!macro customInstall\n  Push $0\n  Push $1\n  Push $2\n  FileOpen $2 "$INSTDIR\\resources\\bundle\\install.log" w\n';
  for (const [rel, upd, who] of APPS) {
    const dir = path.join(ROOT, rel);
    if (upd === 'club') {                                    // двете клиентски програми на клуба; админската не се носи
      if (rel.endsWith('/office')) {
        const club = path.join(ROOT, 'private/pupikes-lock'); if (!fs.existsSync(path.join(club, 'node_modules'))) execFileSync('npm install --no-audit --no-fund', { cwd: club, stdio: 'inherit', shell: true });
        execFileSync(process.execPath, ['deploy-scripts/desktop-prebuild.cjs', 'private/pupikes-lock', 'shared/pupikes-updater'], { cwd: ROOT, stdio: 'inherit' });
        execFileSync(process.execPath, ['build-variants.cjs', 'office', 'home', '--dir'], { cwd: club, stdio: 'inherit' });
      }
    } else if (!built.includes(rel)) {
      if (rel.startsWith('private/')) {
        if (!fs.existsSync(path.join(dir, 'node_modules'))) execFileSync('npm install --no-audit --no-fund', { cwd: dir, stdio: 'inherit', shell: true });
        if (fs.existsSync(path.join(dir, 'build-tools/stamp-version.cjs'))) execFileSync(process.execPath, ['build-tools/stamp-version.cjs'], { cwd: dir, stdio: 'inherit' });
      }
      execFileSync(process.execPath, ['deploy-scripts/desktop-prebuild.cjs', rel, upd || 'pupikes-updater'], { cwd: ROOT, stdio: 'inherit' });
      eb(dir, ['--dir', '-c.afterPack=' + path.join(ROOT, 'app-shared/win-name/after-pack.cjs')]);
    }
    const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')), name = p.build.productName, exe = name + '.exe';
    const unpacked = path.join(dir, 'release/win-unpacked'), e = engine(unpacked, exe);
    if (same && e !== same) throw new Error(name + ' ползва друга версия на Electron — всички трябва да са с една и съща');
    same = e;
    const pre = path.join(tmp, p.name); fs.cpSync(path.join(unpacked, 'resources'), path.join(pre, 'resources'), { recursive: true });
    // собствените стъпки на програмата (автостарт, услуга) остават; преди тях идва двигателят
    const own = p.build.nsis.include ? fs.readFileSync(path.join(dir, p.build.nsis.include), 'utf8') : '!macro customInstall\n!macroend\n';
    const inc = own.replace(/!macro customInstall\s*\r?\n/, () => '!macro customInstall\n' + RUNTIME); if (inc === own) throw new Error(name + ': няма customInstall');
    const incFile = path.join(tmp, p.name + '.nsh'); fs.writeFileSync(incFile, '\ufeff' + inc.replace(/^\ufeff/, ''));
    eb(dir, ['nsis', '--prepackaged', pre, '-c.directories.output=' + path.join(tmp, 'out'), '-c.nsis.include=' + incFile, '-c.nsis.artifactName=' + name + '.exe', '-c.nsis.createDesktopShortcut=false', '-c.nsis.differentialPackage=false']);
    fs.copyFileSync(path.join(tmp, 'out', exe), path.join(OUT, exe));
    console.log('  + ' + name + ' ' + p.version + ' (' + (fs.statSync(path.join(OUT, exe)).size / 1048576).toFixed(1) + ' MB)');
    // при ъпдейт на Manager вече инсталираните не се пипат: те се обновяват сами и може точно тогава да работят
    // Антивирусът понякога държи току-що записан файл и инсталаторът се проваля → до 5 опита; резултатът е в install.log
    if (upd === 'club') continue;                            // office или home: човекът избира с бутона в Manager
    const l = p.name.replace(/\W/g, '_');
    if (who === 'admin') nsh += `  IfFileExists "$APPDATA\\Pupikes-Lock\\access.json" 0 done_${l}\n`;
    nsh += `  IfFileExists "$LOCALAPPDATA\\Programs\\${p.name}\\${exe}" done_${l}
  StrCpy $1 0
  try_${l}:
  IntOp $1 $1 + 1
  nsExec::Exec '"$INSTDIR\\resources\\bundle\\${exe}" /S'
  Pop $0
  FileWrite $2 "${name}: try $1, result $0$\\r$\\n"
  StrCmp $0 "0" 0 +2
  IfFileExists "$LOCALAPPDATA\\Programs\\${p.name}\\${exe}" done_${l}
  IntCmp $1 5 done_${l}
  Sleep 2000
  Goto try_${l}
  done_${l}:
`;
  }
  fs.writeFileSync(path.join(__dirname, 'bundle.nsh'), '\ufeff' + nsh + DESK_SVC + '  FileClose $2\n  Pop $2\n  Pop $1\n  Pop $0\n  !insertmacro plInstalled\n!macroend\n!macro customUnInstall\n  !insertmacro plRemoved\n!macroend\n');
  fs.rmSync(tmp, { recursive: true, force: true });
  return { engine: same };
};
module.exports.engine = engine;
