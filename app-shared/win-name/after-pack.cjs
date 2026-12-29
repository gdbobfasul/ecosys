// Version: 1.0253
// electron-builder, след опаковането: Windows показва името, записано вътре в .exe (Диспечер на задачите, автостарт, „Отвори с“,
// защитна стена). Без това там пише „Electron“. Вика се от всички наши програми: afterPack в package.json или -c.afterPack=<път>.
'use strict';
const fs = require('fs'), path = require('path'), { execSync } = require('child_process'), { pathToFileURL } = require('url');
async function rename(exe, name, version) {
  const lib = path.join(__dirname, 'node_modules/resedit'); if (!fs.existsSync(lib)) execSync('npm ci --no-audit --no-fund', { cwd: __dirname, stdio: 'ignore' });
  const j = JSON.parse(fs.readFileSync(path.join(lib, 'package.json'), 'utf8')), e = j.main || [].concat(j.exports['.'] || j.exports).map((x) => (typeof x === 'string' ? x : x.default || x.import)).map((x) => (typeof x === 'string' ? x : x.default))[0];
  const R = await import(pathToFileURL(path.join(lib, e)).href), pe = R.NtExecutable.from(fs.readFileSync(exe)), res = R.NtExecutableResource.from(pe);
  const all = R.Resource.VersionInfo.fromEntries(res.entries); if (!all.length) throw new Error('няма запис за версията в ' + exe);
  const v = (String(version).split('-')[0] + '.0.0.0').split('.').slice(0, 4).map(Number);
  for (const i of all) {
    i.setFileVersion(...v); i.setProductVersion(...v);
    for (const lang of i.getAllLanguagesForStringValues()) i.setStringValues(lang, { FileDescription: name, ProductName: name, InternalName: name, OriginalFilename: path.basename(exe), CompanyName: 'DAI GROUP', LegalCopyright: '© DAI GROUP' });
    i.outputToResourceEntries(res.entries);
  }
  res.outputResource(pe); fs.writeFileSync(exe + '.new', Buffer.from(pe.generate())); fs.renameSync(exe + '.new', exe);
}
exports.rename = rename;
// При инсталиране от Pupikes-Manager: after-pack.cjs <файл.exe> <име> <версия>
if (require.main === module) rename(...process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
exports.default = async (c) => { if (c.electronPlatformName !== 'win32') return; const a = c.packager.appInfo; await rename(path.join(c.appOutDir, a.productFilename + '.exe'), a.productName, a.version); };
