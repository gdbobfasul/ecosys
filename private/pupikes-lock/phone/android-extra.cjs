// Version: 1.0253
// Вика се от app-shared/android-apk/build.cjs. Подписът е общ с Pupikes-Manager за телефон (няма нов ключ за пазене).
'use strict';
const path = require('path'), fs = require('fs');
exports.key = 'pupikes-manager'; exports.icon = path.join(__dirname, '../build/icon.png');
exports.before = () => { for (const f of ['private/pupikes-sendto/web/jsqr.js']) fs.copyFileSync(path.join(__dirname, '../../..', f), path.join(__dirname, 'www', path.basename(f))); };
// „Назад“: първо затваря отвореното прозорче или таб, накрая скрива програмата
exports.after = ({ hook }) => hook('getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) { @Override public void handleOnBackPressed() { getBridge().getWebView().evaluateJavascript("!!(window.phoneBack&&window.phoneBack())", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); } });');
