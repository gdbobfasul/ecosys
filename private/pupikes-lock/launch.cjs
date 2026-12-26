/* Единна входна точка. Готовите програми са три (build-variants.cjs) и всяка знае коя е: clubApp = admin | office | home.
   При пускане от кода ролята е „мастер" (администратор) или „клиент", по ред: --role= / PL_ROLE → запомненият избор → по старите данни → въпрос при първото пускане. */
'use strict';
const { app } = require('electron'), fs = require('fs'), path = require('path');
// Програмата се казваше Pupikes-Lock: данните (клиенти, кодове, платено време) остават в старата папка.
app.setPath('userData', path.join(app.getPath('appData'), 'Pupikes-Lock'));
const file = (n) => path.join(app.getPath('userData'), n), json = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return {}; } };
const ok = (r) => (r === 'client' || r === 'master' ? r : null);
if (process.argv.includes('--uninstall-check')) { require('./shared/uninstall-check.cjs').check(app, file('client.json'), require('./package.json').clubApp); return; }
const club = require('./package.json').clubApp || null, own = club ? (club === 'admin' ? 'master' : 'client') : null; global.__plClub = club;
const arg = (process.argv.find((a) => a.startsWith('--role=')) || '').split('=')[1];
const role = own || ok(arg) || ok(process.env.PL_ROLE) || ok(json('role.json').role)
  || (Object.keys(json('clients.json').computers || {}).length ? 'master' : json('client.json').code ? 'client' : null);

function run(r) {
  if (own === 'client' && fs.existsSync(file('access.json'))) {      // компютърът на администратора не бива да стане клиентски
    app.whenReady().then(() => { require('electron').dialog.showErrorBox(app.getName(), 'Това е компютърът на администратора. Клиентската програма се слага на другите компютри.\n\nЭто компьютер администратора. Клиентская программа ставится на другие компьютеры.'); app.quit(); }); return;
  }
  // Автоматичен ъпдейт. На клиента — само през трея (заключващият екран няма бутони) и никога в платено време.
  // Програмата на администратора не е на сайта: нова версия се слага с новия инсталатор.
  if (club !== 'admin' && (r !== 'client' || app.requestSingleInstanceLock())) require('./shared/pupikes-updater/pupikes-updater.cjs').start({
    id: club ? 'pupikes-club-client-' + club : 'pupikes-lock', ui: r !== 'client', busy: () => !!(global.__plBusy && global.__plBusy()) });
  if (r === 'client') require('./client/main.cjs');
  else require('./master/main.cjs');
}
if (role) run(role);
else {
  const stay = () => {}; app.on('window-all-closed', stay);     // затварянето на въпроса да не спре програмата
  app.whenReady().then(() => require('./shared/ask.cjs').ask('role', ok)).then((r) => {
    if (!r) return app.quit();
    try { fs.writeFileSync(file('role.json'), JSON.stringify({ role: r })); } catch {}
    setTimeout(() => { run(r); app.removeListener('window-all-closed', stay); }, 100);
  });
}
