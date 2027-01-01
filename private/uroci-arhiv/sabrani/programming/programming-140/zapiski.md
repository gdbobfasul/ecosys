# Вход с JWT токен

## Основни принципи на JWT
- JWT (JSON Web Token) е стандарт за кодиране на JSON обекти в компактен, URL-безопасен низ.
- Токените не са шифровани, а подписани, което позволява верификация на източника без запазване на сесия в сървъра.
- Структурата на JWT включва три части: Header, Payload и Signature, разделени с точка.
- Подписът гарантира, че токенът не е променен от трета страна след издаването му.
- Токените имат срок на валидност (exp), след като изтича, потребителят трябва да се впише отново.

## Механизъм на Authorization заглавка
- HTTP заглавката Authorization се използва за предоставяне на данни за удостоверяване на клиента.
- При Bearer схемата, токенът се изпраща в заглавката с формат: Authorization: Bearer <токен>.
- Това е стандартният начин за пренасяне на JWT токени в HTTP заявките.
- Сървърът проверява тази заглавка при всяка заявка към защитени ресурси.
- Ако заглавката липсва или е невалидна, сървърът обикновено връща статус 401 Unauthorized.

## Хеширане на пароли
- Паролите никога не трябва да се съхраняват в чист текст в базата данни.
- Хеширането превръща паролата в необратима низ от байтове, който изглежда като случайни символи.
- Алгоритъмът Argon2 е препоръчителен за съвременно и сигурно хеширане на пароли.
- При вписване се сравнява хешът на въведената парола с хеша от базата данни.
- Библиотека pwdlib в Python улеснява управлението на хеширане с различни алгоритми.

## Генериране на токени в Python
- Библиотеката PyJWT се използва за създаване и верификация на JWT токени в Python.
- За генериране на токен се използва функцията jwt.encode с данни, тайна ключка и алгоритъм.
- В payload-а обикновено се включва идентификатор на потребителя (sub) и време на изтичане (exp).
- Тайният ключ (SECRET_KEY) трябва да бъде дълга случайна низ, съхранявана в променлива на средата.
- Алгоритъмът HS256 е стандартен за симетрично подписване с HMAC-SHA256.

## Верификация на токени
- При получаване на токен, сървърът го декодира с jwt.decode, използвайки същия тайен ключ.
- Ако подписът не съвпада или токенът е изтекъл, се хвърля изключение InvalidTokenError.
- Верификацията осигурява, че токенът е издаден от нашия сървър и не е манипулиран.
- След успешна верификация, данните за потребителя се извличат от payload-а.
- Този процес позволява stateless автентикация, където сървърът не трябва да помни сесии.

## Интеграция с FastAPI
- FastAPI използва dependency injection за управление на автентикацията.
- Класът OAuth2PasswordBearer помага за извличане на токена от заглавката Authorization.
- Функцията get_current_user служи като зависимост, която валидира токена преди изпълнение на роутера.
- Ако токенът е невалиден, се връща HTTPException с код 401 и заглавка WWW-Authenticate: Bearer.
- Този подход държи логиката за автентикация отделена от бизнес логиката на ендпоинтите.

## Безопасност и най-добри практики
- Тайният ключ за JWT трябва да се съхранява в променлива на средата, а не в кода.
- Използването на HTTPS е критично, за да се защити токенът при пренасяне по мрежата.
- Срокът на валидност на access токена трябва да бъде кратък (напр. 15-30 минути).
- Добавянето на rate limiting към login ендпоинта помага за защита от brute force атаки.
- Винаги валидирайте входните данни и използвайте сигурни алгоритми за хеширане.

## Термини
- JWT — JSON Web Token, стандарт за пренасяне на данни между двете страни като JSON обект.
- Bearer Token — вид автентикационен токен, който дава право на достъп на този, който го притежава.
- Payload — част от JWT, съдържаща данните за потребителя и метаданните като срок на валидност.
- Signature — криптографски подпис, който гарантира автентичността и целостта на токена.
- HS256 — алгоритъм за подписване, използващ HMAC с SHA-256 хеш функция.
- Argon2 — съвременен алгоритъм за хеширане на пароли, устойчив на brute force атаки.
- Stateless Authentication — метод, при който сървърът не съхранява сесийни данни, а разчита на токена.
- OAuth2PasswordBearer — клас в FastAPI, който помага за извличане на токена от заглавката.
- SECRET_KEY — тайна стойност, използвана за подписване и верификация на JWT токени.
- 401 Unauthorized — HTTP статус код, връщан при липса или невалидност на автентикационни данни.
- Dependency Injection — дизайн модел, използван в FastAPI за управление на зависимости като автентикация.
- Hashing — процес на превръщане на данни в необратима низ, използван за съхранение на пароли.
- Access Token — токен, който дава краткосрочен достъп до ресурси.
- Refresh Token — токен с по-дълъг срок, използван за получаване на нов access token.
- WWW-Authenticate — HTTP заглавка, която указва схемата за автентикация, изисквана от сървъра.

## Примери
### Генериране на JWT токен
```
import jwt
import datetime

SECRET_KEY = "09d25e094faa6ca2556c818166b7a9563b93f7099f6f0f4caa6cf63b88e8d3e7"
ALGORITHM = "HS256"

def create_access_token(data: dict, expires_delta: datetime.timedelta | None = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.datetime.now(datetime.UTC) + expires_delta
    else:
        expire = datetime.datetime.now(datetime.UTC) + datetime.timedelta(minutes=30)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

token = create_access_token({"sub": "johndoe"})
print(token)
```
### Верификация на JWT токен
```
import jwt
from jwt.exceptions import InvalidTokenError

SECRET_KEY = "09d25e094faa6ca2556c818166b7a9563b93f7099f6f0f4caa6cf63b88e8d3e7"
ALGORITHM = "HS256"

def verify_token(token: str):
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if username is None:
            raise ValueError("No subject in token")
        return username
    except InvalidTokenError:
        return None

# Пример за използване
# username = verify_token("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...")
```
### Хеширане на пароли с pwdlib
```
from pwdlib import PasswordHash

password_hash = PasswordHash.recommended()

# Хеширане на нова парола
hashed_password = password_hash.hash("mypass123")
print(hashed_password)

# Верификация на въведена парола
is_valid = password_hash.verify("mypass123", hashed_password)
print(is_valid)  # True

is_invalid = password_hash.verify("wrongpass", hashed_password)
print(is_invalid)  # False
```
### FastAPI ендпоинт за вписване
```
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel
import jwt
import datetime

app = FastAPI()
SECRET_KEY = "your-secret-key"
ALGORITHM = "HS256"
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

class Token(BaseModel):
    access_token: str
    token_type: str

@app.post("/token", response_model=Token)
async def login(form_data: OAuth2PasswordRequestForm = Depends()):
    # Фалшива проверка на потребител
    if form_data.username == "johndoe" and form_data.password == "secret123":
        expire = datetime.datetime.now(datetime.UTC) + datetime.timedelta(minutes=30)
        to_encode = {"sub": form_data.username, "exp": expire}
        access_token = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
        return {"access_token": access_token, "token_type": "bearer"}
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect username or password",
        headers={"WWW-Authenticate": "Bearer"},
    )
```
### Защитен ендпоинт с зависимост
```
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
import jwt
from jwt.exceptions import InvalidTokenError

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")
SECRET_KEY = "your-secret-key"
ALGORITHM = "HS256"

async def get_current_user(token: str = Depends(oauth2_scheme)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username = payload.get("sub")
        if username is None:
            raise credentials_exception
    except InvalidTokenError:
        raise credentials_exception
    return {"username": username}

@app.get("/users/me")
async def read_users_me(current_user: dict = Depends(get_current_user)):
    return current_user
```
### Тестване с curl
```
# 1. Получаване на токен
curl -X POST "http://localhost:8000/token" \
     -H "Content-Type: application/x-www-form-urlencoded" \
     -d "username=johndoe&password=secret123"

# Очакван отговор:
# {"access_token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...","token_type":"bearer"}

# 2. Използване на токена за достъп до защитен ресурс
curl -X GET "http://localhost:8000/users/me" \
     -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

## Чести грешки
- Използване на чист текст за пароли в базата данни — винаги хеширайте паролите с Argon2 или bcrypt.
- Забравяне на срока на валидност (exp) в JWT токена — това води до вечни валидни токени, което е риск за сигурността.
- Съхранение на SECRET_KEY в кода вместо в променлива на средата — ако кодът се изтече, ключът също се изтече.
- Неправилно извличане на токена от заглавката — уверете се, че използвате OAuth2PasswordBearer или ръчно четете Authorization: Bearer <токен>.
- Липса на обработка на InvalidTokenError — ако не хванете изключението при декодиране, сървърът може да върне 500 грешка вместо 401.
- Използване на слаб алгоритъм или кратък тайен ключ — HS256 е добър избор, но ключът трябва да бъде достатъчно дълъг и случаен.

## Задачи
- Напишете функция, която генерира JWT токен с потребителско име и срок на валидност 15 минути.
- Реализирайте ендпоинт /login, който проверява потребителско име и парола и връща JWT токен.
- Създайте зависимост get_current_user, която валидира токена и връща потребителско име.
- Използвайте curl, за да тествате пълния поток: вписване, получаване на токен, достъп до защитен ресурс.
- Добавете хеширане на пароли с pwdlib и Argon2 в вашия код за вписване.
