# SQLAlchemy ORM

## Какво е ORM и защо се използва
- ORM (Object-Relational Mapping) е техника за преобразуване на данни между релационна база данни и обекти в програмен език.
- Това позволява на разработчиците да работят с обекти и класове, вместо да пишат ръчно SQL запитвания за всяка операция.
- ORM автоматизира създаването, четенето, актуализирането и изтриването на записи в базата данни.
- Той решава проблема с несъответствието между обектно-ориентираната програмиране и релационните бази данни.
- Използването на ORM намалява количеството код, който трябва да се напише за управление на данните.
- В Python SQLAlchemy е един от най-популярните библиотеки за ORM.

## Дефиниране на модели с SQLAlchemy 2.0
- В SQLAlchemy 2.0 се използва клас Base, който наследява от DeclarativeBase.
- Всеки модел трябва да наследява от този Base клас.
- Атрибутът __tablename__ задава името на таблицата в базата данни.
- Полята на модела се дефинират чрез mapped_column, което определя типа и свойствата на колоната.
- Анотациите на типа (като Mapped[int] или Mapped[str]) помагат на Python да разпознае типа на данните.
- Този подход е по-съвременен и по-чист от стария стил с Column и declarative_base().

## Интеграция с FastAPI
- FastAPI не включва вградена ORM, но се интегрира лесно с SQLAlchemy.
- Създава се отделен модул за конфигурация на базата данни, където се дефинира engine и Session.
- Функцията get_db се използва като зависимост (dependency) в FastAPI маршрутите, за да се предостави сесия към базата данни.
- Моделите на базата данни (SQLAlchemy) са отделни от Pydantic схемите, които се използват за валидация и сериализация.
- Това разделяне позволява по-добра организация на кода и по-лесно поддържане.
- Създаването на таблица се извършва чрез Base.metadata.create_all(bind=engine).

## Работа с сесии и транзакции
- Сесията (Session) представлява транзакция и е основният интерфейс за взаимодействие с базата данни.
- Обектите се добавят към сесията чрез метода add.
- Промените се записват в базата данни чрез метода commit.
- Ако възникне грешка, сесията може да бъде отменена чрез rollback.
- След commit, обектът трябва да бъде обновен чрез refresh, за да се синхронизират данните с базата.
- Сесията трябва да се затваря, за да се освободят ресурсите.

## Връзки между таблица (Relationships)
- Връзките между таблица се дефинират чрез функцията relationship.
- Тя позволява да се създадат връзки от тип 'един към много' или 'много към много'.
- Аргументът back_populates задава името на атрибута в другия модел, който сочи обратно към този.
- Това позволява навигация между свързаните обекти директно от Python кода.
- Връзките се използват за автоматично зареждане на свързаните данни при необходимост.
- Това е по-удобно от ръчно написани JOIN запитвания в SQL.

## Най-добри практики
- Използвайте dependency injection за предоставяне на сесията към базата данни в FastAPI.
- Организирайте голямо приложение в отделни модули: database.py, models.py, schemas.py.
- Използвайте Alembic за управление на миграциите на базата данни.
- Въведете пагинация при връщане на големи списъци от данни.
- Винаги затваряйте сесията, за да избегнете течове на памет.
- Разделяйте моделите на базата данни от Pydantic схемите.

## Термини
- ORM — Object-Relational Mapping, техника за преобразуване на данни между обекти и релационни бази данни.
- DeclarativeBase — базов клас в SQLAlchemy 2.0, от който наследяват всички модели.
- mapped_column — функция за дефиниране на колони в таблица с типове и свойства.
- Session — обект, който представлява транзакция и позволява работа с базата данни.
- relationship — функция за дефиниране на връзки между таблица.
- back_populates — аргумент в relationship, който задава името на атрибута в другия модел.
- engine — обект, който представлява връзка с базата данни.
- metadata — събира информация за всички таблица, дефинирани в приложението.
- commit — метод за записване на промените в базата данни.
- rollback — метод за отмяна на промените в текущата транзакция.
- refresh — метод за обновяване на обекта от базата данни след commit.
- Pydantic — библиотека за валидация и сериализация на данни в Python.
- dependency injection — техника за предоставяне на зависимости (като сесия) на функциите.
- Alembic — инструмент за управление на миграциите на базата данни.

## Примери
### Дефиниране на модел Student
```
from sqlalchemy import create_engine, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

class Base(DeclarativeBase):
    pass

class Student(Base):
    __tablename__ = "students"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    age: Mapped[int]
```
### Конфигурация на базата данни
```
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

SQLALCHEMY_DATABASE_URL = "postgresql://postgres@localhost/school"
engine = create_engine(SQLALCHEMY_DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
```
### Създаване на таблица
```
from . import models
from .database import engine

models.Base.metadata.create_all(bind=engine)
```
### Създаване на запис чрез FastAPI
```
@app.post("/students/")
def create_student(student: StudentCreate, db: Session = Depends(get_db)):
    db_student = models.Student(**student.dict())
    db.add(db_student)
    db.commit()
    db.refresh(db_student)
    return db_student
```
### Дефиниране на връзка между User и Item
```
class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    items: Mapped[List["Item"]] = relationship(back_populates="owner")

class Item(Base):
    __tablename__ = "items"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    owner: Mapped["User"] = relationship(back_populates="items")
```

## Чести грешки
- Забравяне да се затвори сесията след работа с нея, което води до течове на памет. Оправя се с използване на try-finally блок или context manager.
- Използване на стария стил declarative_base() вместо DeclarativeBase в SQLAlchemy 2.0. Оправя се с преход към новия стил.
- Забравяне да се извика refresh след commit, което води до неактуални данни в обекта. Оправя се с извикване на db.refresh(obj).
- Смесване на моделите на базата данни и Pydantic схемите в един файл. Оправя се с разделяне в отделни модули.
- Използване на името на класа вместо името на таблицата в ForeignKey. Оправя се с използване на името на таблицата (напр. "users.id").

## Задачи
- Дефинирайте модел Book с полета id, title, author и year. Използвайте Mapped и mapped_column.
- Създайте функция за добавяне на нов запис в таблицата students, като използвате сесия и commit.
- Дефинирайте връзка между моделите User и Post, където един потребител може да има много публикации.
- Напишете FastAPI маршрут, който връща списък от всички записи в таблицата items с пагинация.
- Обяснете разликата между commit и rollback в контекста на транзакции.
