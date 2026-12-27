# Шифровани копия в git (пароли, ключове, лични папки)

Хранилището е публично. Затова тайните влизат в git само шифровани. **Паролата не е записана никъде в проекта** — знае я само собственикът. Забравена парола означава, че копието не може да се отвори.

## Какво къде е

| Какво | Оригинал (не е в git) | Шифровано копие (в git) |
|---|---|---|
| Всички пароли и ключове за услуги | `private/configs/.env` | `private/configs/env.vault` |
| Ключове за подписване на телефонните приложения | `keystores/` | `private/configs/vaults/keystores.vault.*` |
| Друга папка | където е на диска | `private/configs/vaults/<име на папката>.vault.*` |

## Точните команди, които ползваме

**Най-лесно:** точка **101** в старт-менюто (накрая пита дали да качи копието в git) или двоен клик върху `ZAKLUCHI-PAROLITE.cmd` в `D:\Pupikes`. Пита за паролата два пъти и заключва всичко. Прави същото като командата отдолу.

Всичко наведнъж (паролите, `keystores` и папката `2026-09-26-p`), с една парола:

```
cd D:\Pupikes
node deploy-scripts/folder-vault.mjs lock keystores D:\z_wrk\2026-09-26-p
```

Само паролите:

```
cd D:\Pupikes
node deploy-scripts/env-vault.mjs lock
```

Проверка, че копията се отварят:

```
node deploy-scripts/env-vault.mjs check
node deploy-scripts/folder-vault.mjs check keystores 2026-09-26-p
```

Връщане на папката на ново място:

```
node deploy-scripts/folder-vault.mjs unlock 2026-09-26-p D:\vazstanoveno-p
```

В cmd първият ред е `cd /d D:\Pupikes`. Заключването се пуска от собственика, защото само той знае паролата.

## Заключване (след всяка промяна)

Пуска се в PowerShell от `D:\Pupikes`. Паролата се пише два пъти и не се вижда.

```
node deploy-scripts/folder-vault.mjs lock keystores "D:\път\до\друга папка"
```

Командата заключва изброените папки **и** `.env` с една и съща парола, проверява, че всичко се отваря, и чак тогава сменя старите копия. Само за паролите: `node deploy-scripts/env-vault.mjs lock`.

После копията се качват:

```
git add private/configs/env.vault private/configs/vaults
git commit -m "Update encrypted copies"
git push
```

## Отключване (нов компютър, загубен диск)

**Най-лесно:** точка **102** в старт-менюто (`node deploy-scripts/folder-vault.mjs unlock-all`). Една парола за всичко:

- `.env` — ако е различен, показва имената на различните пароли и пита, преди да го смени; старият се пази като `.env.replaced-<време>`;
- `keystores` — връща се на мястото си, само ако липсва;
- другите папки (и `keystores`, ако вече я има) отиват в нова папка `D:\Pupikes-otkliucheno\<дата-час>`, извън git. Изтрий я, щом вземеш каквото ти трябва.

По отделно:

```
node deploy-scripts/env-vault.mjs unlock
node deploy-scripts/folder-vault.mjs unlock keystores D:\vazstanoveno
```

- Първата връща `.env` на мястото му; старият се пази като `.env.replaced-<време>`.
- Втората прави **нова** папка и не презаписва съществуваща. Папката `keystores` от нея се премества в `D:\Pupikes`.

Само проверка: `node deploy-scripts/env-vault.mjs check` и `node deploy-scripts/folder-vault.mjs check keystores`.

## Как е шифровано

1. Папката става zip. Той отива направо в шифъра и не се записва на диска незашифрован.
2. От паролата (UTF-8, NFC) се прави 32-байтов ключ: **scrypt**, N = 524288, r = 8, p = 1, със случайна сол от 16 байта.
3. Данните се шифроват с **AES-256-GCM**, случаен iv от 12 байта. Етикетът (tag, 16 байта) хваща грешна парола и повреден файл.
4. При всяко заключване солта и iv са нови.

Файлове на един архив:

- `<име>.vault.json` — настройките: `salt`, `iv`, `tag` (base64), `N`, `r`, `p`, `parts`, `size`, `sha256` на zip-а. В него няма тайни.
- `<име>.vault.001`, `.002`, … — шифрованите данни, нарязани на части до 45 MB (GitHub не приема файл над 100 MB). Частите се слепват по ред. Общо най-много 1 GB.

При `env.vault` всичко е в един JSON файл, а шифрованите данни са в полето `data` (base64), без zip.

Името на папката и размерът ѝ се виждат в git. Имената на файловете вътре и съдържанието — не.

## Отваряне без нашия скрипт

Стига Node.js. Записва се като `open.mjs` до файловете на архива и се пуска `node open.mjs keystores "паролата"`; прави `keystores.zip`:

```js
import fs from 'node:fs';
import crypto from 'node:crypto';
const [name, password] = process.argv.slice(2);
const j = JSON.parse(fs.readFileSync(name + '.vault.json', 'utf8')), b = (k) => Buffer.from(j[k], 'base64');
const key = crypto.scryptSync(password.normalize('NFC'), b('salt'), 32, { N: j.N, r: j.r, p: j.p, maxmem: 2 ** 30 });
const d = crypto.createDecipheriv('aes-256-gcm', key, b('iv')); d.setAuthTag(b('tag'));
const out = [];
for (let i = 1; i <= j.parts; i++) out.push(d.update(fs.readFileSync(`${name}.vault.${String(i).padStart(3, '0')}`)));
out.push(d.final());
fs.writeFileSync(name + '.zip', Buffer.concat(out));
```

## Правила

- Незашифровани `.env`, `keystores/` и лични папки не се добавят в git.
- Паролата не се пише в документ, скрипт, съобщение към commit или `.env`.
- Старите шифровани копия остават в историята на git и се отварят със старата си парола.
