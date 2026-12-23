/* Единна входна точка: избира роля „мастер" или „клиент" според --role= или PL_ROLE. */
'use strict';
const arg = (process.argv.find(a => a.startsWith('--role=')) || '').split('=')[1];
const role = arg || process.env.PL_ROLE || 'master';
// Програмата се казваше Pupikes-Lock: данните (клиенти, кодове, платено време) остават в старата папка.
const { app } = require('electron');
app.setPath('userData', require('path').join(app.getPath('appData'), 'Pupikes-Lock'));
// Автоматичен ъпдейт. На клиента — само през трея (заключващият екран няма бутони) и никога в платено време.
if (role !== 'client' || app.requestSingleInstanceLock()) require('./shared/pupikes-updater/pupikes-updater.cjs').start({
  id: 'pupikes-lock', ui: role !== 'client', busy: () => !!(global.__plBusy && global.__plBusy()) });
if (role === 'client') require('./client/main.cjs');
else require('./master/main.cjs');
