/* Единна входна точка: избира роля „мастер" (администратор) или „клиент".
   Ред: --role= / PL_ROLE → запомненият избор → по старите данни → въпрос при първото пускане. */
'use strict';
const { app } = require('electron'), fs = require('fs'), path = require('path');
// Програмата се казваше Pupikes-Lock: данните (клиенти, кодове, платено време) остават в старата папка.
app.setPath('userData', path.join(app.getPath('appData'), 'Pupikes-Lock'));
const file = (n) => path.join(app.getPath('userData'), n), json = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return {}; } };
const ok = (r) => (r === 'client' || r === 'master' ? r : null);
const arg = (process.argv.find((a) => a.startsWith('--role=')) || '').split('=')[1];
const role = ok(arg) || ok(process.env.PL_ROLE) || ok(json('role.json').role)
  || (Object.keys(json('clients.json').computers || {}).length ? 'master' : json('client.json').code ? 'client' : null);

function run(r) {
  // Автоматичен ъпдейт. На клиента — само през трея (заключващият екран няма бутони) и никога в платено време.
  if (r !== 'client' || app.requestSingleInstanceLock()) require('./shared/pupikes-updater/pupikes-updater.cjs').start({
    id: 'pupikes-lock', ui: r !== 'client', busy: () => !!(global.__plBusy && global.__plBusy()) });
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
