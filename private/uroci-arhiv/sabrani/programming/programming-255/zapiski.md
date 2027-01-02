# Навигация между екрани

## Основи на навигацията в Compose
- Навигацията в Jetpack Compose се осъществява чрез библиотеката navigation-compose, която позволява преместване между различни екрани (composables).
- Централният компонент е NavController, който отговаря за управлението на навигационния стек и следенето на текущото състояние.
- NavController трябва да се създава на най-високото ниво в йерархията на композаблите, обикновено в кореновия App композабъл, за да е достъпен за всички екрани.
- Функцията rememberNavController() се използва за създаване и запомняне на инстанцията на NavController, като тя преживява промени в конфигурацията.
- Това следва принципа на state hoisting, където NavController служи като единствения източник на истина за навигационните действия.

## Маршрути (Routes) и графове
- Всеки екран в навигационния граф трябва да има уникален маршрут, представен като низ (String).
- Маршрутите дефинират пътя до конкретния композабъл и действат като имплицитни deep links.
- NavHost е контейнерът, който показва текущия екран и автоматично се рекомпозира при навигация.
- Стартовият екран се определя чрез параметъра startDestination при създаването на NavHost.
- Графът на навигацията се дефинира чрез добавяне на composable блокове вътре в NavHost, всеки с конкретен маршрут.

## Прехвърляне на данни чрез аргументи
- Данните между екраните се прехвърлят чрез дефиниране на аргументи в маршрута, например item/{id}.
- Препоръчително е да се предава само минималното количество данни, като обикновено се използва идентификатор (ID), а не целият обект.
- В целевия екран аргументите се извличат чрез backStackEntry.arguments?.getString("id") или подобни методи.
- Поддържаните типове данни включват String, Int, Long, Boolean и други основни типове, както и кастомни Parcelable или Serializable обекти.
- При предаване на сложни обекти е по-добре да се използва ViewModel или база данни, като се предава само ключът за идентификация.

## Типова безопасност (Type-Safe Navigation)
- Вместо низове, могат да се използват сериализуеми класове като маршрути, което осигурява типова безопасност.
- Този подход изисква добавяне на анотацията @Serializable върху класовете, представляващи екраните или аргументите.
- При грешки в сериализацията на сложни структури като List, може да е необходимо дефиниране на кастомен NavType.
- Кастомният NavType позволява на навигацията да разбира как да сериализира и десериализира специфични типове данни.
- Това намалява риска от грешки при runtime, свързани с неправилно форматиране на низовите маршрути.

## Навигация в Kotlin Multiplatform
- Kotlin Multiplatform поддържа навигацията чрез същите API-та на Jetpack Compose Navigation.
- Зависимостта navigation-compose се добавя в commonMain source set за общ код.
- При работа с web приложения, навигацията може да бъде синхронизирана с историята на браузъра.
- Методът bindToBrowserNavigation() позволява на потребителите да използват бутоните Back и Forward в браузъра.
- URL-ът в адресната лента отразява текущия маршрут, което позволява директен достъп до екрани чрез URL.

## Управление на жизнения цикъл
- Всяка навигационна точка (back stack entry) имплементира интерфейса LifecycleOwner.
- При навигация към нов екран, предишният екран променя състоянието си от RESUMED на STARTED.
- Новият екран преминава в състояние RESUMED, което означава, че навигацията е завършена и екранът е активен.
- Това управление на жизнения цикъл е важно за правилното освобождаване на ресурси и запазване на състоянието.
- Разбирането на тези състояния помага при отладка на проблеми с паметта или визуални артефакти при превключване на екрани.

## Термини
- NavController — Централен компонент, който управлява навигационния стек и следенето на екраните.
- NavHost — Контейнер, който показва текущия екран и дефинира графа на навигацията.
- Route — Уникален низ, който идентифицира конкретен екран в навигационния граф.
- StartDestination — Първият екран, който се показва при стартиране на приложението.
- Back Stack — Стек от екрани, които потребителят е посетил, позволяващ връщане назад.
- Arguments — Данни, които се предават от един екран към друг при навигация.
- Type-Safe Navigation — Подход, при който маршрутите се дефинират чрез класове, а не низове, за по-голяма сигурност.
- NavType — Интерфейс, който дефинира как да се сериализират и десериализират конкретни типове данни за навигация.
- Deep Link — Връзка, която води директно до конкретен екран в приложението, независимо от текущото състояние.
- State Hoisting — Принцип, при който състоянието (като NavController) се държи на по-високо ниво в йерархията.
- LifecycleOwner — Интерфейс, който позволява на компонентите да следят за своето жизнено състояние.
- Recomposition — Процес, при който Compose пресмята и обновява UI-то при промяна на състоянието.

## Примери
### Базова навигация с низови маршрути
```
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController

@Composable
fun App() {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = "list") {
        composable("list") {
            ListScreen(onOpen = { id -> navController.navigate("item/$id") })
        }
        composable("item/{id}") { backStackEntry ->
            val id = backStackEntry.arguments?.getString("id")
            ItemScreen(id)
        }
    }
}
```
### Дефиниране на кастомен NavType
```
inline fun <reified T> navTypeOf(
    isNullableAllowed: Boolean = false,
    json: Json = Json,
) = object : NavType<T>(isNullableAllowed = isNullableAllowed) {
    override fun get(bundle: Bundle, key: String): T? =
        bundle.getString(key)?.let(json::decodeFromString)
    override fun parseValue(value: String): T = json.decodeFromString(Uri.decode(value))
    override fun serializeAsValue(value: T): String = Uri.encode(json.encodeToString(value))
    override fun put(bundle: Bundle, key: String, value: T) =
        bundle.putString(key, json.encodeToString(value))
}
```
### Използване на кастомен NavType в графа
```
composable<Screen.Note>(
    typeMap = mapOf(typeOf<LinkedHashSet<LabelUi>>() to navTypeOf<LinkedHashSet<LabelUi>>()),
) {
    // Съдържанието на екрана
}
```
### Навигация в Kotlin Multiplatform (Web)
```
@OptIn(ExperimentalComposeUiApi::class)
@ExperimentalBrowserHistoryApi
fun main() {
    val body = document.body ?: return
    ComposeViewport(body) {
        App(
            onNavHostReady = { navController ->
                navController.bindToBrowserNavigation()
            }
        )
    }
}
```
### Сериализуем маршрут за типова безопасност
```
@Serializable
@SerialName("start")
data object StartScreen

@Serializable
data class Id(val id: Long)

// Използване в навигацията:
// navController.navigate(Id(222))
```

## Чести грешки
- Създаване на NavController вътре в екран, вместо на кореново ниво. Оправяне: Създайте го в App() и го предавайте надолу или го използвайте директно, ако е в обхвата.
- Предаване на големи обекти като аргументи за навигация. Оправяне: Предавайте само ID и зареждайте данните в целевия екран чрез ViewModel или репозиторий.
- Използване на не-сериализуеми типове в type-safe navigation без кастомен NavType. Оправяне: Дефинирайте кастомен NavType или опростете структурата на данните.
- Забравяне на уникалността на маршрутите. Оправяне: Уверете се, че всеки route string е уникален в рамките на приложението.
- Опит за навигация преди NavController да бъде готов. Оправяне: Използвайте LaunchedEffect или проверете състоянието на NavController преди да извикате navigate().

## Задачи
- Създайте приложение с два екрана: списък и детайл. Навигирайте от списъка към детайла, като предавате ID на елемента.
- Имплементирайте бутон за връщане назад в детайлния екран, който използва popBackStack() метода на NavController.
- Дефинирайте кастомен NavType за предаване на обект List<String> между екрани и го тествайте.
- Конвертирайте съществуваща навигация с низови маршрути към type-safe navigation, използвайки @Serializable класове.
- Добавете deep link към приложението, който позволява директно отваряне на конкретен екран чрез URL.
