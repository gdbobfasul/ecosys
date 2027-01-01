# Компютърните програми Pupikes

| Папка | Програма | Какво прави |
|---|---|---|
| `manager` | Pupikes-Manager | Страница с бутони. Носи останалите осем в себе си: един инсталатор слага всичко, без интернет (`manager/bundle.cjs`). Клубните Client-office и Client-home не се слагат сами: човекът натиска бутона на едната. |
| `authenticator` | Pupikes-Authenticator | Същото приложение като на телефона; екранът идва от `rustore/authenticator`. |
| `accounting` | Pupikes-Accounting | Счетоводство на клуба: данните са от `-admin`, поправки, бележки, снимки, отчети в PDF. |
| `organizer` | Pupikes-Organizer | Еднакви и подобни файлове: преглед, местене, връщане. |
| `chat` | Pupikes-Chat | Прозорец към чата. |
| `install-n-learn` | Pupikes-Install-n-Learn | Прави обученията и инсталациите за клуба. Не работи сам: пуска го Client-office или Client-home, а уроците и подписите идват от админската (виж `private/pupikes-lock/docs/SPEC.md`, 1.0.21). Папка `operator/` (стария преподавател) не влиза в билда. |
| `ai` | Pupikes-AI | Инсталира по избор Claude Code или ИИ без ограничения (Ollama): според работата (общо, програмиране, трудни задачи, писане, снимки) предлага най-силния модел, който върви на компютъра (списъкът е в `ai/engine.cjs`), и разговор с него на 4 езика. Същото от старт-менюто: точка 100 (`ai/cli.cjs`). Самите ИИ се теглят от интернет. Как ИИ без ограничения да пипа файлове и да изпълнява команди: `docs/apps/pupikes-ai.md`. |
| `tools` | Pupikes-Tools | Същите инструменти като на телефона; екранът идва от `rustore/services-toolkit`. Не е в Manager — сваля се с отделен бутон. |
| `manager-phone` | Pupikes-Manager за телефон | Същата страница. Носи четирите програми, които работят на телефон; билд: `node app-shared/android-apk/build.cjs desktop/pupikes-apps/manager-phone Pupikes-Manager`. |

Програмите на клуба (Pupikes-Club-Client-office, Pupikes-Club-Client-home; админската Pupikes-Club-Manager-admin не се носи от Manager), Pupikes-Desk и Pupikes-SendTo са в `private/`.

**Телефон и компютър:** SendTo, Desk, Authenticator, Chat и Tools. **Само компютър** (управляват Windows; в телефонния Manager са показани изключени):
Club-Client-office, Club-Client-home, Install-n-Learn, Organizer, AI.

**Бутоните „Изтегли Pupikes-Manager / Pupikes-Tools“** (SendTo → двата, Manager → Tools, Tools → Manager) са отделни от лапата и искат парола
всеки път; проверява я сървърът (`PUPIKES_MANAGER_DL_PASS` в `private/configs/.env`, адреси `/get/…`). Кодът е в `app-shared/auto-update/app-get*`
и `AppGet.java`. Магазинните издания ги нямат: RuStore и AppGallery не допускат приложение да слага други приложения.
Тест на телефонната част без телефон: `app-shared/auto-update/test/run-private.ps1`.

**Ъпдейт:** докато Pupikes-Manager е на компютъра, честотата се избира само в него (`%APPDATA%\Pupikes-Manager\updates-global.json`) и важи за всички
програми в него; „Изключен“ спира всичките. Без Manager всяка програма си има собствена настройка.

**Инсталиране при курсист:** ИИ при преподавателя предлага пакет → преподавателят одобрява → курсистът потвърждава на своя екран. Само winget и choco.

**Билд:** старт-меню, точка 7 (избор 3 или 4). Ръчно: `node build.cjs [име]`; бърза проба без инсталатор: `node build.cjs име --dir`.
**Качване:** точка 8. **Тестове:** `node build.cjs install-n-learn --prepare`, после `node test/run.cjs`.

**Install-n-Learn и клубът:** записванията са в Pupikes-Club-Manager-admin. Старите курсисти от `%APPDATA%\Pupikes-Install-n-Learn\learn.json` на същия компютър още се виждат там.
