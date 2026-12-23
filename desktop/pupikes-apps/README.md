# Компютърните програми Pupikes

| Папка | Програма | Какво прави |
|---|---|---|
| `manager` | Pupikes-Manager | Страница с бутони. Носи останалите седем в себе си: един инсталатор слага всичко, без интернет (`manager/bundle.cjs`). |
| `authenticator` | Pupikes-Authenticator | Същото приложение като на телефона; екранът идва от `rustore/authenticator`. |
| `organizer` | Pupikes-Organizer | Еднакви и подобни файлове: преглед, местене, връщане. |
| `chat` | Pupikes-Chat | Прозорец към чата. |
| `install-n-learn` | Pupikes-Install-n-Learn | Обученията и инсталиране/настройване на програми: преподавател и курсист. Правилата и цените са от `private/pupikes-lock`. |

Pupikes-Club-Manager, Pupikes-Desk и Pupikes-SendTo са в `private/`.

**Ъпдейт:** докато Pupikes-Manager е на компютъра, честотата се избира само в него (`%APPDATA%\Pupikes-Manager\updates-global.json`) и важи за всички
програми в него; „Изключен“ спира всичките. Без Manager всяка програма си има собствена настройка.

**Инсталиране при курсист:** ИИ при преподавателя предлага пакет → преподавателят одобрява → курсистът потвърждава на своя екран. Само winget и choco.

**Билд:** старт-меню, точка 97 (избор 3 или 4). Ръчно: `node build.cjs [име]`; бърза проба без инсталатор: `node build.cjs име --dir`.
**Качване:** точка 65. **Тестове:** `node build.cjs install-n-learn --prepare`, после `node test/run.cjs`.

**Install-n-Learn и клубът:** Install-n-Learn (порт 7713) и Club-Manager трябва да са на един и същ компютър на оператора. Клубът чете
`%APPDATA%\Pupikes-Install-n-Learn\learn.json` и не заключва офис машина, докато върви платеният курс на човека на нея.
При първото пускане Install-n-Learn копира записаните курсисти от клуба; старите данни на клуба остават.
