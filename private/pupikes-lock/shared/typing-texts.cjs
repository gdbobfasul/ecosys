// Version: 1.0252
// Текстовете за тренажора по машинопис, по номер на урок. Три курса, всеки изцяло на своята подредба:
// typing_bg (българска, БДС), typing (руска, ЙЦУКЕН), typing_en (английска, QWERTY).
// Думите за урок се избират от WORDS според вече научените клавиши (rows), затова в урок няма непознат клавиш.
'use strict';
const mix = (a, r) => a.map((x) => [r(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const drill = (left, right, r, n = 22) => Array.from({ length: n }, () => { const p = (s) => s[Math.floor(r() * s.length)]; return Array.from({ length: 4 }, (_x, i) => p(i % 2 ? right : left)).join(''); }).join(' ');
const pick = (a, r, n = 18) => { const o = []; while (o.length < n) o.push(...mix(a, r)); return o.slice(0, n).join(' '); };
const KB = {
  typing_bg: { lang: 'bg', home: ['ьяао', 'тнвм'], inner: ['ж', 'гч'], top: ['уеиш', 'щксдзц'], bottom: ['юйъэф', 'хпрлб'], weak: 'ьюмчзцб',
    words: 'това мама няма много нова ново мото нога вана тогава мога нямам гама гном тон чанта вятно она яма ' +
      'дете куче кино зима жена есен дъска сито вода козина осем седем девет десет шест мечта сцена цвете щанд сянка звезда език дете тесто място учител човек вестник задача секунда шише цена ' +
      'хляб път град работа приятел книга лято пролет фирма юли юни ябълка борба парк река хора балкон чай филм въздух етаж ефект юнак йога заедно бюро кафе чужбина цъфти чиния бебе мляко билет зърно замък бизнес цимент чубрица',
    long: 'представител благодарност разстояние предварително възможност образование производство правителство непрекъснато изключително',
    syl: ['на', 'то', 'та', 'ен', 'ст', 'пр', 'ов', 'ка', 'ни', 'ра', 'ат', 'ите', 'ост', 'ван'],
    pan: 'Жълтата дюля беше щастлива, че пухът, който цъфна, замръзна като гьон.',
    names: 'София Пловдив Варна Бургас Русе Видин Мария Иван Елена Петър Георги Анна Димитър Бишкек Нурлан Айгерим Добрич Ямбол'.split(' '),
    nameText: 'Мария живее в София. Иван и Елена пътуват за Варна. Петър е роден в Русе.',
    punct: ['Здравей! Как си? Всичко е наред: аз уча, а брат ми работи.', 'Ела утре, каза тя, но не късно! Срещата е в пет.', 'Купихме хляб, мляко, сирене - и тръгнахме към къщи. Кой е там? Никой.'],
    money: ' лева', symbols: ['15% + 5% = 20%; 100/4 = 25; № 17, № 18, № 19', 'Цена: 1200 + 20% = 1440. Час: 10:30; дата: 15/03/2027; код: A_17'.replace('код: A_17', 'поръчка № 45')],
    longText: 'Представителят благодари за доверието. Производството изисква предварително планиране и добро образование.',
    speed: ['Сутрин градът се събужда рано. По улиците тръгват първите автобуси, отварят магазини и кафенета. Хората бързат за работа, а децата отиват на училище. В парка е тихо и само птиците пеят в старите дървета.',
      'Нашият клуб работи всеки ден. Тук можеш да минеш обучение, да поработиш на компютър или да се видиш с приятели. Молим да се записвате предварително, за да има място за всички.',
      'Планината се вижда почти от всеки прозорец. През пролетта снегът се топи и реките стават пълни. През лятото туристите ходят на езерото, а през есента на пазара има много ябълки, грозде и орехи.',
      'За да пишеш бързо, не гледай клавиатурата. Дръж гърба изправен и връщай пръстите на основния ред. Първо е важна точността, а скоростта идва сама след няколко седмици.',
      'Всеки документ започва с прост въпрос: на кого е нужен и защо. Кратките изречения се четат по-лесно. Преди да изпратиш писмото, провери имената, датите и сумите, а после запази копие.',
      'Влакът тръгва в осем часа вечерта. До гарата е по-добре да отидеш с тролей, защото през деня има задръствания. Вземи си вода, топло яке и хубава книга.'],
    note: 'Уважаеми клиенти! В събота клубът работи от 10:00 до 22:00. Молим да се записвате предварително. С уважение, администрацията.',
    doc: 'До управителя на Клуб ЕООД от Анна Иванова, оператор. МОЛБА. Моля да ми бъде разрешен отпуск от 1 до 14 юли. Дата: 20.06.2027. Подпис.',
    table: 'Мария 0888 123 456 1500; Иван 0899 987 654 2300; Анна 0877 456 789 800; Петър 0885 111 222 3200' },
  typing: { lang: 'ru', home: ['фыва', 'олдж'], inner: ['п', 'рэ'], top: ['йцуке', 'нгшщзхъ'], bottom: ['ячсми', 'тьбю'], weak: 'йфязхжэ',
    words: 'вода правда парад пол дар вдова ода лов вал лад пара опора провод жар вывод ' +
      'кол дело жена зов кафе генерал цена окно гнездо голова заказ ваза наука ужин кузов шкаф вилка гнев зонд кеды шуруп эхо хлеб холод поезд щука уехал разъезд ' +
      'мост тема бюст система число мысль место время масть честь работа книга город семья любовь яблоко хозяин зима жизнь фамилия язык явление жёлтый эфир хорошо физика займ экзамен живой мебель юбка чай',
    long: 'представитель благодарность расстояние предварительно возможность образование производство правительство непрерывно исключительно',
    syl: ['ст', 'но', 'то', 'на', 'ен', 'ов', 'ни', 'ра', 'во', 'ко', 'ать', 'ого', 'ост', 'про'],
    pan: 'Съешь же ещё этих мягких французских булок, да выпей чаю.',
    names: 'Бишкек Ош Айгерим Нурлан Каракол Талас Анна Сергей Токмок Нарын Бермет Азамат Москва Алматы Елена Чолпон Иссык-Куль Баткен'.split(' '),
    nameText: 'Айгерим живёт в Бишкеке. Сергей и Анна едут в Ош. Нурлан родился в Нарыне.',
    punct: ['Привет! Как дела? Всё хорошо: я учусь; мой брат работает.', '"Приходи завтра", сказала она, "но не поздно!" (Встреча в пять.)', 'Мы купили хлеб, молоко, сыр - и пошли домой. Кто там? Никого...'],
    money: ' сом', symbols: ['(15% + 5%) = 20%; 12 * 4 = 48; № 17, № 18, № 19', 'Цена: 1200 + 20% = 1440. Время: 10:30; дата: 15.03.2027; заказ № 45'],
    longText: 'Представитель поблагодарил за доверие. Производство требует предварительного планирования и хорошего образования.',
    speed: ['Утром город просыпается рано. На улицах появляются первые автобусы, открываются магазины и кафе. Люди спешат на работу, дети идут в школу. В парке тихо, только птицы поют на старых деревьях.',
      'Наш клуб работает каждый день. Здесь можно пройти обучение, поработать за компьютером или встретиться с друзьями. Мы просим записываться заранее, чтобы всем хватило места.',
      'Горы вокруг Бишкека видны почти из любого окна. Весной снег тает, и реки становятся полными. Летом туристы едут на озеро, а осенью на базаре много яблок, винограда и орехов.',
      'Чтобы печатать быстро, не смотрите на клавиатуру. Держите спину прямо и возвращайте пальцы на основной ряд. Сначала важна точность, а скорость придёт сама через несколько недель.',
      'Каждый документ начинается с простого вопроса: кому он нужен и зачем. Короткие предложения читать легче. Перед отправкой проверьте имена, даты и суммы, а потом сохраните копию.',
      'Поезд отходит в восемь часов вечера. До вокзала лучше ехать на троллейбусе, потому что днём на дорогах пробки. Возьмите с собой воду, тёплую куртку и хорошую книгу.'],
    note: 'Уважаемые клиенты! В субботу клуб работает с 10:00 до 22:00. Просим записываться заранее. С уважением, администрация.',
    doc: 'Директору ОсОО "Клуб" от Ивановой Анны, оператора. ЗАЯВЛЕНИЕ. Прошу предоставить мне отпуск с 1 по 14 июля. Дата: 20.06.2027. Подпись.',
    table: 'Айгерим 0555 123 456 1500; Нурлан 0700 987 654 2300; Анна 0772 456 789 800; Сергей 0550 111 222 3200' },
  typing_en: { lang: 'en', home: ['asdf', 'jkl;'], inner: ['g', 'h'], top: ['qwert', 'yuiop'], bottom: ['zxcvb', 'nm'], weak: 'qazp',
    words: 'sad fall ask glass flask dad salad half gas flag hall dash glad flash lad all add has had shall ' +
      'type water house quiet paper great the that this with your will other people street world first letter speak tired today square report opposite quality upper apple pilot equal require ' +
      'name time book number window computer music summer club money zero size box next mix voice cabin brown quick jazz lazy prize amazing puzzle zebra camera pizza magazine plaza pack',
    long: 'information international development communication responsibility understanding opportunity environment professional administration',
    syl: ['th', 'he', 'in', 'er', 'an', 're', 'on', 'at', 'en', 'nd', 'ing', 'ion', 'ent', 'for'],
    pan: 'The quick brown fox jumps over the lazy dog.',
    names: 'London Boston Emma James Oxford Paris Anna Robert Kate Dublin Berlin Lucy Peter Sydney Madrid Bishkek Nurlan Aigerim'.split(' '),
    nameText: 'Emma lives in London. James and Kate are going to Paris. Robert was born in Boston.',
    punct: ["Hello! How are you? Everything is fine: I'm studying; my brother works.", '"Come tomorrow," she said, "but not too late!" (We meet at five.)', "We bought bread, milk, cheese - and went home. Who's there? Nobody..."],
    money: ' USD', symbols: ['info@shop.com, anna_2027@mail.com, club-office@mail.org, test+1@site.org', '=A1+B1*2; (15%+5%)=20%; 100/4=25; #order_17 & #order_18'],
    longText: 'International communication requires understanding and responsibility. Good information creates new opportunities.',
    speed: ['The city wakes up early in the morning. The first buses appear on the streets, and the shops and cafes open their doors. People hurry to work and children go to school. The park is quiet, and only the birds sing in the old trees.',
      'Our club is open every day. Here you can take a course, work on a computer or meet your friends. Please book in advance so that there is enough room for everyone.',
      'You can see the mountains from almost every window. In spring the snow melts and the rivers become full. In summer tourists go to the lake, and in autumn the market is full of apples, grapes and nuts.',
      'If you want to type fast, do not look at the keyboard. Keep your back straight and return your fingers to the home row. Accuracy comes first, and speed will follow after a few weeks.',
      'Every document starts with a simple question: who needs it and why. Short sentences are easier to read. Before you send it, check the names, dates and amounts, and then save a copy.',
      "The train leaves at eight o'clock in the evening. It is better to go to the station by bus, because the roads are busy during the day. Take some water, a warm jacket and a good book."],
    note: 'Dear customers! On Saturday the club is open from 10:00 to 22:00. Please book in advance. Kind regards, the administration.',
    doc: 'Dear Sir or Madam, I am writing to apply for the position of computer operator. I have two years of experience. I look forward to hearing from you. Yours faithfully, Anna Brown. Date: 20.06.2027.',
    table: 'Emma 0555 123 456 1500; James 0700 987 654 2300; Anna 0772 456 789 800; Robert 0550 111 222 3200' }
};
const cpm = (n) => Math.min(130, 40 + n * 5);
// Думи само от позволените букви; must = поне една от новите
function words(k, known, must, r, n) { const all = [...new Set(k.words.split(' '))].filter((w) => [...w].every((c) => known.includes(c)) && (!must || [...w].some((c) => must.includes(c)))); return pick(all, r, n); }
function lesson(k, n, r) {
  const H = k.home, home = H.join('') + k.inner.join(''), up = home + k.top.join(''), all = up + k.bottom.join('') + 'ё', d = (x) => Array.from({ length: x }, () => Math.floor(r() * 10)).join(''), W = (kn, m, c) => words(k, kn, m, r, c);
  switch (n) {
    case 1: return [drill(H[0], H[1], r), drill(H[0].slice(2), H[1].slice(0, 2), r), drill(H[0].slice(0, 2), H[1].slice(2), r)];
    case 2: return [drill(H[0] + k.inner[0], H[1] + k.inner[1], r, 12), W(home), W(home)];
    case 3: return [drill(k.top[0] + H[0], k.top[1] + H[1], r), drill(k.top[0], k.top[1], r), W(up, k.top.join(''), 12)];
    case 4: return [W(up, k.top.join('')), W(up, k.top.join(''))];
    case 5: return [drill(k.bottom[0], k.bottom[1], r), drill(k.bottom[0] + H[0], k.bottom[1] + H[1], r), W(all, k.bottom.join(''))];
    case 6: return Array(3).fill(k.pan);
    case 7: return [mix(k.names, r).slice(0, 15).join(' '), k.nameText];
    case 8: return k.punct;
    case 9: return [Array.from({ length: 8 }, () => '0' + (550 + Math.floor(r() * 9)) + ' ' + d(3) + ' ' + d(3)).join(', '), Array.from({ length: 12 }, () => 50 * (1 + Math.floor(r() * 90)) + k.money).join(', ')];
    case 10: return k.symbols;
    case 11: return [Array.from({ length: 10 }, () => k.syl[Math.floor(r() * k.syl.length)]).map((s) => (s + ' ').repeat(3).trim()).join(' '), W(all), W(all)];
    case 12: return [W(all, k.weak), W(all, k.weak)];
    case 13: return [mix(k.long.split(' '), r).slice(0, 7).join(' '), k.longText];
    case 15: return [k.note];
    case 16: return [k.doc];
    case 18: return [k.table];
    default: return mix(k.speed, r).slice(0, 3);
  }
}
module.exports = function typing(l, sources, exam, r, tpl, course) {
  const k = KB[course] || KB.typing, ex = (a, n, acc) => ({ type: 'type', q: tpl('copy'), a, acc, cpm: n });
  if (exam) return [...mix(k.speed, r).slice(0, 3).map((a) => ex(a, 150, 98)), ex(k.symbols[1] + ' ' + k.table.split('; ').slice(0, 2).join('; '), 90, 96)];
  if (l.n === 17) return mix(k.speed, r)[0].match(/[^.]+\./g).map((a) => ({ type: 'dict', lang: k.lang, q: tpl(k.lang === 'ru' ? 'dictru' : 'dict'), a: a.trim() })).concat(mix(k.speed, r).slice(1, 2).map((a) => ex(a, 125, 97)));
  if (sources && sources.length) return sources.flatMap((s) => lesson(k, s.n, r).slice(0, 2).map((a) => ex(a, cpm(s.n), 97))).slice(0, 6);
  return lesson(k, l.n || 14, r).map((a) => ex(a, cpm(l.n || 14), 97));
};
module.exports.KB = KB; module.exports.lesson = lesson;
