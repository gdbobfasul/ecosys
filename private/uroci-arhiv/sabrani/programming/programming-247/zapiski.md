# Java: проект „Склад“ — завършване

## Архитектура на складовата система
- Складовата система в Java обикновено се реализира като модулна монолитна архитектура с ясни граници между контекстите.
- Основните модули включват каталог на стоките, нива на наличност, документи за движение и управление на идентичността.
- Бизнес логиката трябва да се държи в application services, а не в контролерите, за да се запази чистотата на кода.
- За по-големи системи може да се използва event-driven подход, където промените в състоянието на документите се публикуват като събития.
- Това позволява на аналитични или известителни системи да консумират данни без да натоварват основната база данни.

## Доменно моделиране на стоките
- Класът за стоката (Item) трябва да съдържа уникален идентификатор като SKU, описание и единици за измерване.
- Местоположенията (Locations) са йерархични и включват сайтове, зони, коридори и конкретни места за съхранение.
- Нивата на наличност (StockLevel) свързват конкретна стока с конкретно местоположение и количество.
- Важно е да се поддържа инвариант, че общите наличности са равни на началните плюс нетните движения от документи.
- За проследимост е препоръчително да се води отделна таблица или колекция с неизменяеми записи за всяко движение на стока.

## Четене и запис на данни в файлове
- В Java 7 и по-късно за четене на текстови файлове се препоръчва използването на java.nio.file.Files.
- Методът Files.readAllLines() е удобен за четене на целия файл като списък от редове.
- За по-големи файлове е по-ефективно да се използва BufferedReader върху FileReader за по-добро управление на паметта.
- Алтернативно, Files.lines() връща Stream от редове, което позволява функционално програмиране и филтриране.
- Записът в файл обикновено се извършва чрез FileWriter или BufferedWriter, за да се осигури ефективност.

## Реализация на клас Inventory
- Класът Inventory трябва да съдържа колекция от обекти от тип Product, обикновено ArrayList.
- Необходими са методи за добавяне (addProduct) и премахване (removeProduct) на продукти от списъка.
- Методът checkLowInventory() обхожда списъка и проверява дали количеството на даден продукт е под определен праг.
- Този подход позволява лесно разширяване на функционалността, като например автоматично поръчване при липса.
- Използването на ArrayList е подходящо за динамични списъци, където броят на продуктите се променя често.

## Клас Product и инкапсулация
- Класът Product трябва да има приватни полета за име (name) и количество (quantity).
- Конструкторът инициализира тези полета при създаването на нов обект.
- Getter и setter методи предоставят контролиран достъп до данните, което е основен принцип на ООП.
- Това гарантира, че вътрешното състояние на обекта не може да бъде променяно директно от външен код.
- Такава структура улеснява поддръжката и предотвратява неочаквани промени в данните.

## Тестове и валидация
- Тестите трябва да покриват сценарии като добавяне, премахване и проверка на нивата на наличност.
- Важно е да се тества граничният случай, когато количеството е точно на прага за минимална наличност.
- След премахване на продукт, проверката за ниска наличност трябва да отразява актуалното състояние на списъка.
- Използването на JUnit е стандартен подход за автоматизирано тестване на Java класове.
- Тестите трябва да бъдат независими един от друг и да не разчитат на глобално състояние.

## Термини
- SKU — уникален код, идентифициращ конкретна стока в складовата система.
- Incapulation — принцип на ООП, при който данните се крият от външен достъп.
- ArrayList — динамичен масив в Java, позволяващ добавяне и премахване на елементи.
- BufferedReader — клас за ефективно четене на текстови данни от потоци.
- StockLevel — обект, който свързва стока с местоположение и количество.
- Domain Model — структура от класове, описваща бизнес логиката на системата.
- Getter — метод за четене на стойността на приватно поле.
- Setter — метод за промяна на стойността на приватно поле.
- Low Inventory — състояние, при което количеството на стоката е под определен праг.
- Modular Monolith — архитектурен стил, при който системата е един бинарен файл, но е разделена на модули.
- Event-Driven — подход, при който компонентите комуникират чрез събития.
- Files API — API в Java за работа с файлова система, включващо четене и запис.

## Примери
### Клас Product
```
public class Product {
    private String name;
    private int quantity;

    public Product(String name, int quantity) {
        this.name = name;
        this.quantity = quantity;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }
}
```
### Клас Inventory
```
import java.util.ArrayList;

public class Inventory {
    private ArrayList<Product> products;

    public Inventory() {
        products = new ArrayList<>();
    }

    public void addProduct(Product product) {
        products.add(product);
    }

    public void removeProduct(Product product) {
        products.remove(product);
    }

    public void checkLowInventory() {
        for (Product product : products) {
            if (product.getQuantity() <= 100) {
                System.out.println(product.getName() + " is running low. Quantity: " + product.getQuantity());
            }
        }
    }
}
```
### Четене на файл
```
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

public class FileReaderExample {
    public static void main(String[] args) {
        try {
            List<String> lines = Files.readAllLines(Paths.get("inventory.txt"));
            for (String line : lines) {
                System.out.println(line);
            }
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
```
### Основна програма
```
public class Main {
    public static void main(String[] args) {
        Inventory inventory = new Inventory();
        Product p1 = new Product("LED TV", 200);
        Product p2 = new Product("Mobile", 80);
        
        inventory.addProduct(p1);
        inventory.addProduct(p2);
        
        System.out.println("Checking low inventory:");
        inventory.checkLowInventory();
        
        inventory.removeProduct(p2);
        System.out.println("After removal:");
        inventory.checkLowInventory();
    }
}
```
### Запис в файл
```
import java.io.FileWriter;
import java.io.IOException;

public class FileWriterExample {
    public static void main(String[] args) {
        try (FileWriter writer = new FileWriter("output.txt")) {
            writer.write("Product: Mobile\n");
            writer.write("Quantity: 80\n");
        } catch (IOException e) {
            e.printStackTrace();
        }
    }
}
```

## Чести грешки
- Използване на публични полета в клас Product вместо приватни с getter/setter, което нарушава инкапсулацията.
- Забравяне да се инициализира ArrayList в конструктора на Inventory, което води до NullPointerException.
- Четене на големи файлове с FileReader без буферизация, което е бавно и неефективно.
- Проверка за ниска наличност с грешен оператор (напр. < вместо <=), което пропуска гранични случаи.
- Неправилно премахване на продукт от списъка, ако обектът не е същият инстанс или не е дефиниран equals().

## Задачи
- Разширете клас Inventory с метод, който връща общата стойност на всички стоки.
- Напишете метод, който сортира продуктите по име в алфаветен ред.
- Добавете функционалност за търсене на продукт по име.
- Реализирайте запис на текущото състояние на склада в текстов файл.
- Напишете тест за проверка дали методът removeProduct коректно премахва продукта.
