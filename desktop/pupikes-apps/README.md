# Компютърните програми Pupikes

| Папка | Програма | Какво прави |
|---|---|---|
| `manager` | Pupikes-Manager | Страница с бутони. Носи останалите седем в себе си: един инсталатор слага всичко, без интернет (`manager/bundle.cjs`). |
| `authenticator` | Pupikes-Authenticator | Същото приложение като на телефона; екранът идва от `rustore/authenticator`. |
| `organizer` | Pupikes-Organizer | Еднакви и подобни файлове: преглед, местене, връщане. |
| `chat` | Pupikes-Chat | Прозорец към чата. |
| `learn` | Pupikes-Learn | Обученията: преподавател и курсист. Правилата и цените са от `private/pupikes-lock`. |

Pupikes-Club-Manager, Pupikes-Desk и Pupikes-SendTo са в `private/`.

**Билд:** старт-меню, точка 97 (избор 3 или 4). Ръчно: `node build.cjs [име]`; бърза проба без инсталатор: `node build.cjs име --dir`.
**Качване:** точка 65. **Тестове:** `node build.cjs learn --prepare`, после `node test/run.cjs`.

**Learn и клубът:** Learn (порт 7713) и Club-Manager трябва да са на един и същ компютър на оператора. Клубът чете
`%APPDATA%\Pupikes-Learn\learn.json` и не заключва офис машина, докато върви платеният курс на човека на нея.
При първото пускане Learn копира записаните курсисти от клуба; старите данни на клуба остават.
