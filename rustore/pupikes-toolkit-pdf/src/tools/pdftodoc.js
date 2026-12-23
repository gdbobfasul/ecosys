// Version: 1.0251
// PDF към Word — извлича текста от PDF (pdf.js, вграден в бандъла) и сглобява
// .docx (минимален WordprocessingML в ZIP „store" — без външни библиотеки).
// Изцяло офлайн: нищо не се качва никъде. Същата логика като портал услугата
// pdf-to-doc.html (таблици по начертаните линии, абзаци, заглавия и списъци; без нова страница → един непрекъснат документ).
// Сканирани PDF-и (снимки на страници) нямат текст → честно съобщение.
import { setStatus, downloadBlob } from '../core/ui.js';
import * as pdfjsLib from 'pdfjs-dist/build/pdf.js';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import { t, tf, register } from '../core/i18n.js';
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

register({
  pdfd_title: { bg:'PDF към Word', ru:'PDF в Word', uk:'PDF у Word', en:'PDF to Word', de:'PDF zu Word', fr:'PDF vers Word', es:'PDF a Word', 'es-MX':'PDF a Word', it:'Da PDF a Word', pt:'PDF para Word', ar:'PDF إلى Word', hi:'PDF से Word', ja:'PDF から Word', ky:'PDF → Word', 'zh-Hant':'PDF 轉 Word' },
  pdfd_pick: { bg:'Избери PDF файл', ru:'Выберите PDF-файл', uk:'Виберіть PDF-файл', en:'Choose a PDF file', de:'PDF-Datei wählen', fr:'Choisir un fichier PDF', es:'Elige un archivo PDF', 'es-MX':'Elige un archivo PDF', it:'Scegli un file PDF', pt:'Escolha um arquivo PDF', ar:'اختر ملف PDF', hi:'PDF फ़ाइल चुनें', ja:'PDFファイルを選択', ky:'PDF файлды тандаңыз', 'zh-Hant':'選擇 PDF 檔案' },
  pdfd_pagebreaks: { bg:'Нова страница в Word за всяка страница от PDF-а', ru:'Новая страница в Word для каждой страницы PDF', uk:'Нова сторінка у Word для кожної сторінки PDF', en:'New Word page for every PDF page', de:'Neue Word-Seite für jede PDF-Seite', fr:'Nouvelle page Word pour chaque page du PDF', es:'Nueva página de Word por cada página del PDF', 'es-MX':'Nueva página de Word por cada página del PDF', it:'Nuova pagina Word per ogni pagina del PDF', pt:'Nova página Word para cada página do PDF', ar:'صفحة Word جديدة لكل صفحة من PDF', hi:'PDF की हर पेज के लिए Word में नया पेज', ja:'PDF の各ページごとに Word で改ページ', ky:'PDF-тин ар бир барагы үчүн Word-до жаңы барак', 'zh-Hant':'PDF 每一頁在 Word 中另起新頁' },
  pdfd_hint: { bg:'Текстът се чете страница по страница и се подрежда в абзаци. Работи за PDF-и с истински текст. Сканирани документи (снимки на страници) нямат текст за извличане. В режим „Редактируем текст“ се запазват таблиците, списъците, размерът и удебеленият/курсивният текст; картинките не се пренасят.', ru:'Текст читается постранично и складывается в абзацы. Работает для PDF с настоящим текстом. Сканированные документы (фото страниц) не содержат текста. В режиме «Редактируемый текст» сохраняются таблицы, списки, размер и жирный/курсив; картинки не переносятся.', uk:'Текст читається посторінково і складається в абзаци. Працює для PDF зі справжнім текстом. Скановані документи (фото сторінок) не мають тексту. У режимі «Редагований текст» зберігаються таблиці, списки, розмір і жирний/курсив; зображення не переносяться.', en:'The text is read page by page and arranged into paragraphs. Works for PDFs with real text. Scanned documents (photos of pages) contain no text. In “Editable text” mode tables, lists, sizes and bold/italic are kept; images are not carried over.', de:'Der Text wird Seite für Seite gelesen und in Absätze gegliedert. Funktioniert bei PDFs mit echtem Text. Gescannte Dokumente (Seitenfotos) enthalten keinen Text. Im Modus „Bearbeitbarer Text“ bleiben Tabellen, Listen, Größen und Fett/Kursiv erhalten; Bilder werden nicht übernommen.', fr:'Le texte est lu page par page et organisé en paragraphes. Fonctionne pour les PDF avec du vrai texte. Les documents scannés (photos de pages) n’ont pas de texte. En mode « Texte modifiable », les tableaux, listes, tailles et gras/italique sont conservés ; les images ne sont pas transférées.', es:'El texto se lee página por página y se organiza en párrafos. Funciona con PDF de texto real. Los documentos escaneados (fotos de páginas) no tienen texto. En el modo «Texto editable» se conservan tablas, listas, tamaños y negrita/cursiva; las imágenes no se transfieren.', 'es-MX':'El texto se lee página por página y se organiza en párrafos. Funciona con PDF de texto real. Los documentos escaneados (fotos de páginas) no tienen texto. En el modo «Texto editable» se conservan tablas, listas, tamaños y negrita/cursiva; las imágenes no se transfieren.', it:'Il testo viene letto pagina per pagina e organizzato in paragrafi. Funziona con PDF con testo reale. I documenti scansionati (foto di pagine) non hanno testo. In modalità «Testo modificabile» si mantengono tabelle, elenchi, dimensioni e grassetto/corsivo; le immagini non vengono trasferite.', pt:'O texto é lido página a página e organizado em parágrafos. Funciona com PDF de texto real. Documentos digitalizados (fotos de páginas) não têm texto. No modo «Texto editável», tabelas, listas, tamanhos e negrito/itálico são mantidos; as imagens não são transferidas.', ar:'يُقرأ النص صفحة صفحة ويُرتب في فقرات. يعمل مع ملفات PDF ذات نص حقيقي. المستندات الممسوحة ضوئيًا (صور صفحات) لا تحتوي نصًا. في وضع «نص قابل للتحرير» تُحفظ الجداول والقوائم والأحجام والخط الغامق/المائل؛ أما الصور فلا تُنقل.', hi:'टेक्स्ट पेज-दर-पेज पढ़ा जाता है और अनुच्छेदों में लगाया जाता है। असली टेक्स्ट वाले PDF के लिए काम करता है। स्कैन किए दस्तावेज़ (पेज की फ़ोटो) में टेक्स्ट नहीं होता। “संपादन योग्य टेक्स्ट” मोड में टेबल, सूचियाँ, आकार और बोल्ड/इटैलिक बने रहते हैं; चित्र नहीं जाते।', ja:'テキストはページごとに読み取られ、段落にまとめられます。実際のテキストを含む PDF で動作します。スキャン文書（ページの画像）にはテキストがありません。「編集可能テキスト」モードでは表・リスト・サイズ・太字/斜体が保持されます。画像は引き継がれません。', ky:'Текст барактап окулуп, абзацтарга жайгаштырылат. Чыныгы тексти бар PDF үчүн иштейт. Сканерленген документтерде (барак сүрөттөрү) текст жок. «Оңдолуучу текст» режиминде таблицалар, тизмелер, өлчөм жана калың/курсив сакталат; сүрөттөр өтпөйт.', 'zh-Hant':'逐頁讀取文字並整理成段落。適用於含真實文字的 PDF。掃描文件（頁面照片）沒有文字。在「可編輯文字」模式下會保留表格、清單、大小與粗體／斜體；圖片不會轉移。' },
  pdfd_go: { bg:'Направи Word файл', ru:'Создать файл Word', uk:'Створити файл Word', en:'Make Word file', de:'Word-Datei erstellen', fr:'Créer le fichier Word', es:'Crear archivo Word', 'es-MX':'Crear archivo Word', it:'Crea file Word', pt:'Criar arquivo Word', ar:'إنشاء ملف Word', hi:'Word फ़ाइल बनाएं', ja:'Word ファイルを作成', ky:'Word файл түзүү', 'zh-Hant':'產生 Word 檔' },
  pdfd_need_file: { bg:'Избери PDF файл.', ru:'Выберите PDF-файл.', uk:'Виберіть PDF-файл.', en:'Choose a PDF file.', de:'PDF-Datei wählen.', fr:'Choisissez un fichier PDF.', es:'Elige un archivo PDF.', 'es-MX':'Elige un archivo PDF.', it:'Scegli un file PDF.', pt:'Escolha um arquivo PDF.', ar:'اختر ملف PDF.', hi:'PDF फ़ाइल चुनें।', ja:'PDFファイルを選択してください。', ky:'PDF файлды тандаңыз.', 'zh-Hant':'請選擇 PDF 檔案。' },
  pdfd_working: { bg:'Обработвам…', ru:'Обрабатываю…', uk:'Обробляю…', en:'Processing…', de:'Verarbeite…', fr:'Traitement…', es:'Procesando…', 'es-MX':'Procesando…', it:'Elaborazione…', pt:'Processando…', ar:'جارٍ المعالجة…', hi:'प्रक्रिया जारी…', ja:'処理中…', ky:'Иштетилүүдө…', 'zh-Hant':'處理中…' },
  pdfd_done: { bg:'Готово! Word файлът (.docx) е свален: {0} стр., {1} абзаца.', ru:'Готово! Файл Word (.docx) скачан: {0} стр., {1} абзацев.', uk:'Готово! Файл Word (.docx) завантажено: {0} стор., {1} абзаців.', en:'Done! The Word file (.docx) was downloaded: {0} pages, {1} paragraphs.', de:'Fertig! Die Word-Datei (.docx) wurde heruntergeladen: {0} Seiten, {1} Absätze.', fr:'Terminé ! Le fichier Word (.docx) a été téléchargé : {0} pages, {1} paragraphes.', es:'¡Listo! El archivo Word (.docx) se descargó: {0} páginas, {1} párrafos.', 'es-MX':'¡Listo! El archivo Word (.docx) se descargó: {0} páginas, {1} párrafos.', it:'Fatto! Il file Word (.docx) è stato scaricato: {0} pagine, {1} paragrafi.', pt:'Pronto! O arquivo Word (.docx) foi baixado: {0} páginas, {1} parágrafos.', ar:'تم! نُزّل ملف Word ‏(.docx): {0} صفحة، {1} فقرة.', hi:'हो गया! Word फ़ाइल (.docx) डाउनलोड हुई: {0} पेज, {1} अनुच्छेद।', ja:'完了！Word ファイル（.docx）をダウンロードしました: {0} ページ、{1} 段落。', ky:'Даяр! Word файл (.docx) жүктөлдү: {0} барак, {1} абзац.', 'zh-Hant':'完成！Word 檔（.docx）已下載：{0} 頁、{1} 段。' },
  pdfd_empty: { bg:'В този PDF няма текст за извличане (вероятно е сканиран — само снимки на страници).', ru:'В этом PDF нет текста для извлечения (вероятно, это скан — только изображения страниц).', uk:'У цьому PDF немає тексту для витягання (ймовірно, це скан — лише зображення сторінок).', en:'This PDF has no extractable text (it is probably scanned — page images only).', de:'Dieses PDF enthält keinen extrahierbaren Text (wahrscheinlich ein Scan — nur Seitenbilder).', fr:'Ce PDF ne contient pas de texte extractible (probablement un scan — images de pages uniquement).', es:'Este PDF no tiene texto extraíble (probablemente es un escaneo — solo imágenes de páginas).', 'es-MX':'Este PDF no tiene texto extraíble (probablemente es un escaneo — solo imágenes de páginas).', it:'Questo PDF non ha testo estraibile (probabilmente è una scansione — solo immagini di pagine).', pt:'Este PDF não tem texto extraível (provavelmente é digitalizado — apenas imagens de páginas).', ar:'لا يحتوي هذا الـPDF على نص قابل للاستخراج (على الأرجح ممسوح ضوئيًا — صور صفحات فقط).', hi:'इस PDF में निकालने लायक टेक्स्ट नहीं है (शायद स्कैन है — सिर्फ़ पेज की छवियां)।', ja:'この PDF には抽出できるテキストがありません（おそらくスキャン — ページ画像のみ）。', ky:'Бул PDF-те алына турган текст жок (кыязы, скан — барак сүрөттөрү гана).', 'zh-Hant':'此 PDF 沒有可擷取的文字（可能是掃描檔 — 僅頁面圖片）。' },
  pdfd_error: { bg:'Грешка: {0}', ru:'Ошибка: {0}', uk:'Помилка: {0}', en:'Error: {0}', de:'Fehler: {0}', fr:'Erreur : {0}', es:'Error: {0}', 'es-MX':'Error: {0}', it:'Errore: {0}', pt:'Erro: {0}', ar:'خطأ: {0}', hi:'त्रुटि: {0}', ja:'エラー: {0}', ky:'Ката: {0}', 'zh-Hant':'錯誤：{0}' },
  pdfd_mode: { bg:'Режим', ru:'Режим', uk:'Режим', en:'Mode', de:'Modus', fr:'Mode', es:'Modo', 'es-MX':'Modo', it:'Modalità', pt:'Modo', ar:'الوضع', hi:'मोड', ja:'モード', ky:'Режим', 'zh-Hant':'模式' },
  pdfd_mode_exact: { bg:'Точно копие — страниците влизат като картинки (пази шрифтове, таблици, знаци 1:1; текстът не се редактира)', ru:'Точная копия — страницы входят как картинки (сохраняет шрифты, таблицы, знаки 1:1; текст не редактируется)', uk:'Точна копія — сторінки входять як зображення (зберігає шрифти, таблиці, знаки 1:1; текст не редагується)', en:'Exact copy — pages go in as images (keeps fonts, tables, symbols 1:1; text is not editable)', de:'Exakte Kopie — Seiten als Bilder (Schriften, Tabellen, Zeichen 1:1; Text nicht bearbeitbar)', fr:'Copie exacte — les pages entrent comme images (polices, tableaux, symboles 1:1 ; texte non modifiable)', es:'Copia exacta — las páginas entran como imágenes (mantiene fuentes, tablas, símbolos 1:1; el texto no es editable)', 'es-MX':'Copia exacta — las páginas entran como imágenes (mantiene fuentes, tablas, símbolos 1:1; el texto no es editable)', it:'Copia esatta — le pagine entrano come immagini (mantiene font, tabelle, simboli 1:1; testo non modificabile)', pt:'Cópia exata — as páginas entram como imagens (mantém fontes, tabelas, símbolos 1:1; o texto não é editável)', ar:'نسخة طبق الأصل — تدخل الصفحات كصور (تحافظ على الخطوط والجداول والرموز 1:1؛ النص غير قابل للتحرير)', hi:'सटीक प्रति — पेज छवियों के रूप में जाते हैं (फ़ॉन्ट, टेबल, चिह्न 1:1; टेक्स्ट संपादन योग्य नहीं)', ja:'完全コピー — ページを画像として挿入（フォント・表・記号を1:1で保持。テキストは編集不可）', ky:'Так көчүрмө — барактар сүрөт катары кирет (шрифт/таблица/белгилер 1:1; текст оңдолбойт)', 'zh-Hant':'精確副本 — 頁面以圖片放入（字型、表格、符號 1:1；文字不可編輯）' },
  pdfd_mode_edit: { bg:'Редактируем текст — запазва размер/удебелен/курсив/шрифт и разпознава таблици (сложните подредби може да се разместят)', ru:'Редактируемый текст — сохраняет размер/жирный/курсив/шрифт и распознаёт таблицы (сложная вёрстка может сместиться)', uk:'Редагований текст — зберігає розмір/жирний/курсив/шрифт і розпізнає таблиці (складна верстка може зміститися)', en:'Editable text — keeps size/bold/italic/font and detects tables (complex layouts may shift)', de:'Bearbeitbarer Text — behält Größe/Fett/Kursiv/Schrift und erkennt Tabellen (komplexe Layouts können verrutschen)', fr:'Texte modifiable — garde taille/gras/italique/police et détecte les tableaux (les mises en page complexes peuvent bouger)', es:'Texto editable — mantiene tamaño/negrita/cursiva/fuente y detecta tablas (los diseños complejos pueden moverse)', 'es-MX':'Texto editable — mantiene tamaño/negrita/cursiva/fuente y detecta tablas (los diseños complejos pueden moverse)', it:'Testo modificabile — mantiene dimensione/grassetto/corsivo/font e rileva tabelle (i layout complessi possono spostarsi)', pt:'Texto editável — mantém tamanho/negrito/itálico/fonte e detecta tabelas (layouts complexos podem se deslocar)', ar:'نص قابل للتحرير — يحافظ على الحجم/الغامق/المائل/الخط ويكتشف الجداول (قد تتزحزح التخطيطات المعقدة)', hi:'संपादन योग्य टेक्स्ट — आकार/बोल्ड/इटैलिक/फ़ॉन्ट रखता है और टेबल पहचानता है (जटिल लेआउट खिसक सकते हैं)', ja:'編集可能テキスト — サイズ・太字・斜体・フォントを保持し、表を検出（複雑なレイアウトはずれる場合あり）', ky:'Оңдолуучу текст — өлчөм/калың/курсив/шрифтти сактайт жана таблицаларды таанайт (татаал жайгашуулар жылышы мүмкүн)', 'zh-Hant':'可編輯文字 — 保留大小／粗體／斜體／字型並偵測表格（複雜版面可能會移位）' },
});

export const title = t('pdfd_title');

let CRC_TABLE = null;
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  const t2 = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t2[n] = c >>> 0; }
  CRC_TABLE = t2; return t2;
}
function crc32(bytes) {
  const t2 = crcTable(); let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = t2[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const parts = [], central = []; let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = f.data, crc = crc32(data), size = data.length;
    const lh = new Uint8Array(30 + nameBytes.length); const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true); lh.set(nameBytes, 30);
    parts.push(lh, data);
    const ch = new Uint8Array(46 + nameBytes.length); const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true); ch.set(nameBytes, 46);
    central.push(ch);
    offset += lh.length + data.length;
  }
  let centralSize = 0; for (const c2 of central) centralSize += c2.length;
  const eocd = new Uint8Array(22); const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eocd], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
// ── Извличане С ФОРМАТ (v4): страница → блокове [ {type:'p',lines} | {type:'grid',rows} | {type:'table',grid} ]
// Таблиците се строят по ЛИНИИТЕ, начертани в PDF-а (клетки, слети клетки, пренесен текст);
// таблици без линии — по подравняването на колоните. Точките на списъците също се разпознават.
var PDFD_FONTS = /^(Arial|Calibri|Cambria|Candara|Consolas|Constantia|Corbel|Courier|Georgia|Helvetica|Impact|Segoe|Tahoma|Times|Trebuchet|Verdana|Garamond|Palatino|Century|Book|Comic|Franklin|Gill)/i;
function wordFont(raw, fam) {
  // Вградените в PDF шрифтове често ги няма на компютъра → най-близкият стандартен (иначе Word смесва заместители)
  var n = String(raw || '').replace(/^[A-Z]{6}\+/, '').replace(/[-,](Bold|Semi|Demi|Italic|Oblique|Regular|Light|Medium|Black|Roman).*$/i, '').replace(/(PS)?MT$/, '');
  if (/^TimesNewRoman/i.test(n)) return 'Times New Roman';
  if (/^CourierNew/i.test(n)) return 'Courier New';
  if (/^SegoeUI/i.test(n)) return 'Segoe UI';
  if (PDFD_FONTS.test(n) && !/^(Helvetica|Courier|Times)$/i.test(n)) return n.replace(/([a-z])([A-Z])/g, '$1 $2');
  var all = n + ' ' + String(fam || '');
  if (/mono|courier|code|consol/i.test(all)) return 'Courier New';
  if (/sans|helvet/i.test(all)) return 'Arial';
  if (/serif|times|roman|garamond/i.test(all)) return 'Times New Roman';
  return 'Arial';
}

// Линии и точки от графиката на страницата, в координатите на текста.
function pageGraphics(ol, OPS) {
  var h = [], v = [], dots = [], m = [1, 0, 0, 1, 0, 0], stack = [], white = false;
  function mul(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }
  function pt(x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  function seg(p, q) {
    var dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]);
    if (dy <= 1 && dx > 4) h.push({ y: (p[1] + q[1]) / 2, a: Math.min(p[0], q[0]), b: Math.max(p[0], q[0]) });
    else if (dx <= 1 && dy > 4) v.push({ x: (p[0] + q[0]) / 2, a: Math.min(p[1], q[1]), b: Math.max(p[1], q[1]) });
  }
  function box(p, q, filled) {
    var x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]);
    var w = x1 - x0, hh = y1 - y0;
    if (filled) {
      if (hh <= 3 && w > 4 && w > hh * 2) h.push({ y: (y0 + y1) / 2, a: x0, b: x1 });
      else if (w <= 3 && hh > 4) v.push({ x: (x0 + x1) / 2, a: y0, b: y1 });
      else if (w >= 1.5 && w <= 7 && hh >= 1.5 && hh <= 7) dots.push({ x: x1, y: (y0 + y1) / 2 });
    } else { seg([x0, y0], [x1, y0]); seg([x0, y1], [x1, y1]); seg([x0, y0], [x0, y1]); seg([x1, y0], [x1, y1]); }
  }
  function draw(ops, c, fill, stroke) {
    var k = 0, cur = null, start = null, xs = [], ys = [], curved = false, add = function (p) { xs.push(p[0]); ys.push(p[1]); };
    var flush = function () {
      if (fill && xs.length > 2) box([Math.min.apply(null, xs), Math.min.apply(null, ys)], [Math.max.apply(null, xs), Math.max.apply(null, ys)], true);
      xs = []; ys = [];
    };
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i], p;
      if (o === OPS.rectangle) {
        var a = pt(c[k], c[k + 1]), b = pt(c[k] + c[k + 2], c[k + 1] + c[k + 3]); k += 4;
        if (fill) box(a, b, true); if (stroke) box(a, b, false);
      } else if (o === OPS.moveTo) { flush(); cur = start = pt(c[k], c[k + 1]); k += 2; add(cur); }
      else if (o === OPS.lineTo) { p = pt(c[k], c[k + 1]); k += 2; if (stroke && cur) seg(cur, p); add(p); cur = p; }
      else if (o === OPS.curveTo) { cur = pt(c[k + 4], c[k + 5]); k += 6; add(cur); }
      else if (o === OPS.curveTo2 || o === OPS.curveTo3) { cur = pt(c[k + 2], c[k + 3]); k += 4; add(cur); }
      else if (o === OPS.closePath) { if (stroke && cur && start) seg(cur, start); cur = start; }
    }
    flush();
  }
  var FILL = [OPS.fill, OPS.eoFill], STROKE = [OPS.stroke, OPS.closeStroke], BOTH = [OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke];
  for (var i = 0; i < ol.fnArray.length; i++) {
    var f = ol.fnArray[i], g = ol.argsArray[i];
    if (f === OPS.save) stack.push([m, white]);
    else if (f === OPS.restore || f === OPS.paintFormXObjectEnd) { var s = stack.pop(); if (s) { m = s[0]; white = s[1]; } }
    else if (f === OPS.transform) m = mul(m, g);
    else if (f === OPS.paintFormXObjectBegin) { stack.push([m, white]); if (g && g[0]) m = mul(m, g[0]); }
    else if (f === OPS.setFillRGBColor) white = g[0] === 255 && g[1] === 255 && g[2] === 255;
    else if (f === OPS.constructPath) {
      var nx = ol.fnArray[i + 1], fl = FILL.indexOf(nx) >= 0 || BOTH.indexOf(nx) >= 0, st = STROKE.indexOf(nx) >= 0 || BOTH.indexOf(nx) >= 0;
      if (fl && white && !st) continue;               // бял фон — не е линия
      if (fl || st) draw(g[0], g[1], fl, st);         // изрязванията (clip) се пропускат
    }
  }
  return { h: h, v: v, dots: dots };
}

// Свързаните линии → решетки: { xs, ys, rows:[[{c0,c1,vm,items}]] } (vm: 1 = начало на вертикално сливане, 2 = продължение)
function findGrids(gfx) {
  var T = 3, all = [], i, j;
  if (!gfx) return [];
  gfx.h.forEach(function (l) { all.push({ x0: l.a, x1: l.b, y0: l.y, y1: l.y, h: true, l: l }); });
  gfx.v.forEach(function (l) { all.push({ x0: l.x, x1: l.x, y0: l.a, y1: l.b, h: false, l: l }); });
  var par = all.map(function (_, k) { return k; });
  function root(k) { while (par[k] !== k) k = par[k] = par[par[k]]; return k; }
  for (i = 0; i < all.length; i++) for (j = i + 1; j < all.length; j++) {
    var a = all[i], b = all[j];
    if (a.x0 - T <= b.x1 && b.x0 - T <= a.x1 && a.y0 - T <= b.y1 && b.y0 - T <= a.y1) par[root(i)] = root(j);
  }
  var groups = {};
  all.forEach(function (o, k) { var r = root(k); (groups[r] = groups[r] || []).push(o); });
  function uniq(arr) { arr.sort(function (p, q) { return p - q; }); var out = []; arr.forEach(function (x) { if (!out.length || x - out[out.length - 1] > T + 1) out.push(x); }); return out; }
  var grids = [];
  Object.keys(groups).forEach(function (k) {
    var g = groups[k], H = g.filter(function (o) { return o.h; }), V = g.filter(function (o) { return !o.h; });
    if (!H.length || V.length < 2) return;
    var xs = uniq(V.map(function (o) { return o.x0; }));
    var yy = H.map(function (o) { return o.y0; });
    yy.push(Math.min.apply(null, V.map(function (o) { return o.y0; })), Math.max.apply(null, V.map(function (o) { return o.y1; })));
    var ys = uniq(yy).reverse();                       // отгоре надолу
    if (xs.length < 2 || ys.length < 2 || (xs.length < 3 && ys.length < 3)) return;
    function hasV(x, y) { return V.some(function (o) { return Math.abs(o.x0 - x) <= T + 1 && o.y0 - 1 <= y && o.y1 + 1 >= y; }); }
    function hasH(y, x) { return H.some(function (o) { return Math.abs(o.y0 - y) <= T + 1 && o.x0 - 1 <= x && o.x1 + 1 >= x; }); }
    var rows = [];
    for (var r = 0; r + 1 < ys.length; r++) {
      var mid = (ys[r] + ys[r + 1]) / 2, cells = [], c0 = 0;
      for (var c = 1; c < xs.length; c++) if (c === xs.length - 1 || hasV(xs[c], mid)) { cells.push({ c0: c0, c1: c, vm: 0, items: [] }); c0 = c; }
      if (r > 0) cells.forEach(function (cell) {
        if (hasH(ys[r], (xs[cell.c0] + xs[cell.c1]) / 2)) return;
        var up = rows[r - 1].filter(function (u) { return u.c0 === cell.c0 && u.c1 === cell.c1; })[0];
        if (up) { cell.vm = 2; if (!up.vm) up.vm = 1; }
      });
      rows.push(cells);
    }
    grids.push({ xs: xs, ys: ys, rows: rows });
  });
  return grids;
}

function textItems(textContent) {
  var styles = textContent.styles || {}, out = [], blank = false;
  (textContent.items || []).forEach(function (it) {
    if (!it.str || !it.str.trim()) { if (it.str) blank = true; return; }
    var fam = String((styles[it.fontName] || {}).fontFamily || ''), nm = (it.realFont || '') + ' ' + it.fontName;
    var size = Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 11;
    out.push({
      x: it.transform[4], y: it.transform[5], w: it.width || it.str.length * size * 0.5, str: it.str, size: size, sp: blank,
      bold: /bold|black|heavy/i.test(nm + ' ' + fam), italic: /italic|oblique/i.test(nm + ' ' + fam), font: wordFont(it.realFont, fam)
    });
    blank = false;
  });
  return out;
}
function itemsToLines(items) {
  var lines = [];
  items.slice().sort(function (a, b) { return b.y - a.y; }).forEach(function (t2) {
    var last = lines[lines.length - 1];
    if (last && Math.abs(last.y - t2.y) <= Math.max(2, t2.size * 0.25)) last.items.push(t2);
    else lines.push({ y: t2.y, items: [t2] });
  });
  lines.forEach(function (ln) {
    ln.items.sort(function (a, b) { return a.x - b.x; });
    var f = ln.items[0], e = ln.items[ln.items.length - 1];
    ln.x = f.x; ln.r = e.x + e.w; ln.size = Math.max.apply(null, ln.items.map(function (q) { return q.size; }));
    ln.bold = ln.items.every(function (q) { return q.bold; });
  });
  return lines;
}
function needSpace(prev, cur) {
  if (/\s$/.test(prev.str) || /^\s/.test(cur.str)) return false;
  var gap = cur.x - (prev.x + prev.w);
  return gap > cur.size * 0.12 || (cur.sp && gap > -cur.size * 0.05);
}
function lineText(ln) { var o = '', p = null; ln.items.forEach(function (q) { o += (p && needSpace(p, q) ? ' ' : '') + q.str; p = q; }); return o; }
function gluedToNext(txt) { return /[^\s\-–—][\-]$/.test(txt) || /\d–$/.test(txt); }   // „по-|дълго", „40–|60"

function pageToModel(textContent, gfx, skip) {
  var grids = findGrids(gfx), dots = (gfx && gfx.dots) || [], free = [];
  textItems(textContent).forEach(function (t2) {
    var cx = t2.x + t2.w / 2, cy = t2.y + t2.size * 0.3;
    for (var g = 0; g < grids.length; g++) {
      var G = grids[g];
      if (cx < G.xs[0] || cx > G.xs[G.xs.length - 1] || cy > G.ys[0] || cy < G.ys[G.ys.length - 1]) continue;
      for (var r = 0; r + 1 < G.ys.length; r++) if (cy <= G.ys[r] && cy >= G.ys[r + 1]) {
        var cell = G.rows[r].filter(function (c) { return cx >= G.xs[c.c0] && cx <= G.xs[c.c1]; })[0];
        if (cell) { cell.items.push(t2); G.used = true; return; }
      }
    }
    free.push(t2);
  });
  grids = grids.filter(function (G) { return G.used; });
  var lines = itemsToLines(free);
  if (skip) lines = lines.filter(function (ln) { return !skip(ln); });

  // точка на списък: начертана вляво от реда или знак „•" в началото му
  lines.forEach(function (ln) {
    var f = ln.items[0];
    if (/^[•▪◦‣●■○]/.test(f.str)) {
      var rest = f.str.replace(/^[•▪◦‣●■○]\s*/, '');
      if (rest) { f.str = rest; ln.bullet = true; }
      else if (ln.items.length > 1) { ln.items.shift(); ln.x = ln.items[0].x; ln.bullet = true; }
    } else if (dots.some(function (d) { return ln.x - d.x > 2 && ln.x - d.x < 24 && d.y > ln.y - 1 && d.y < ln.y + ln.size; })) ln.bullet = true;
  });

  function lineCells(ln) {
    var cells = [], cur = null, end = null;
    ln.items.forEach(function (t2) {
      if (cur && t2.x - end < Math.max(12, t2.size)) cur.items.push(t2); else { cur = { x: t2.x, items: [t2] }; cells.push(cur); }
      end = t2.x + t2.w;
    });
    return cells;
  }
  var pageLeft = Infinity, pageRight = 0;
  lines.forEach(function (ln) { pageLeft = Math.min(pageLeft, ln.x); pageRight = Math.max(pageRight, ln.r); });
  grids.forEach(function (G) { pageLeft = Math.min(pageLeft, G.xs[0]); pageRight = Math.max(pageRight, G.xs[G.xs.length - 1]); });
  function lineAlign(ln) {
    var lg = ln.x - pageLeft, rg = pageRight - ln.r;
    if (ln.bullet) return null;
    if (lg > 40 && rg > 40 && Math.abs(lg - rg) < Math.max(30, (lg + rg) * 0.1)) return 'center';
    if (rg < 25 && lg > 120) return 'right';
    return null;
  }
  // най-честата стъпка между редовете (за границите на абзаците) и основният размер на текста
  var hist = {}, sizes = {}, step = 0, body = 11, k;
  lines.forEach(function (ln, n) {
    var sk = Math.round(ln.size * 2) / 2; sizes[sk] = (sizes[sk] || 0) + lineText(ln).length;
    if (!n) return; var q = (lines[n - 1].y - ln.y) / ln.size; if (q > 0.8 && q < 2.2) { var kk = Math.round(q * 20) / 20; hist[kk] = (hist[kk] || 0) + 1; }
  });
  for (k in hist) if (!step || hist[k] > hist[step] || (hist[k] === hist[step] && +k < +step)) step = +k;
  for (k in sizes) if (!sizes[body] || sizes[k] > sizes[body]) body = +k;
  step = step || 1.4;

  function newPara(a, b) {
    if (b.bullet || Math.abs(a.size - b.size) > 0.8 || a.bold !== b.bold && (a.bold || b.bold) && (a.y - b.y) / b.size > step * 1.08) return true;
    if ((a.y - b.y) / Math.max(a.size, b.size) > step * 1.2) return true;
    if (Math.abs(a.x - b.x) > 14 && !lineAlign(a)) return true;
    // предният ред свършва рано, а следващата дума е щяла да се събере → нов абзац
    var right = 0; lines.forEach(function (ln) { if (Math.abs(ln.x - a.x) < 4) right = Math.max(right, ln.r); });
    var word = 0; for (var n = 0; n < b.items.length; n++) { if (n && needSpace(b.items[n - 1], b.items[n])) break; var w0 = b.items[n].str.trim().split(/\s/)[0]; word += b.items[n].w * w0.length / b.items[n].str.length; if (w0 !== b.items[n].str.trim()) break; }
    return right - a.r > word + a.size * 1.2;
  }

  var blocks = [], i = 0, gi = 0;
  grids.sort(function (a, b) { return b.ys[0] - a.ys[0]; });
  function gridsAbove(y) { while (gi < grids.length && grids[gi].ys[0] > y) { blocks.push({ type: 'grid', xs: grids[gi].xs, rows: grids[gi].rows }); gi++; } }
  function gridBetween(a, b) { return grids.some(function (G) { return G.ys[0] <= a.y + 2 && G.ys[0] > b.y; }); }
  while (i < lines.length) {
    gridsAbove(lines[i].y);
    var c0 = lines[i].bullet ? [] : lineCells(lines[i]);
    if (c0.length >= 2) {                               // таблица без линии
      var raw = [c0], j = i + 1;
      while (j < lines.length && !lines[j].bullet && !gridBetween(lines[j - 1], lines[j]) && (lines[j - 1].y - lines[j].y) < lines[j].size * 4) {
        var cj = lineCells(lines[j]);
        if (cj.length >= 2 || (j + 1 < lines.length && !lines[j + 1].bullet && lineCells(lines[j + 1]).length >= 2 && cj[0].x > pageLeft + 5)) { raw.push(cj); j++; } else break;
      }
      if (raw.length >= 2) {
        var xs2 = [], cols = [];
        raw.forEach(function (cells) { cells.forEach(function (c) { xs2.push(c.x); }); });
        xs2.sort(function (a, b) { return a - b; });
        xs2.forEach(function (x) { var L = cols[cols.length - 1]; if (!L || x - L.sum / L.n > 22) cols.push({ sum: x, n: 1 }); else { L.sum += x; L.n++; } });
        cols = cols.map(function (c) { return c.sum / c.n; });
        if (cols.length >= 2) {
          blocks.push({ type: 'table', nCols: cols.length, grid: raw.map(function (cells) {
            var row = new Array(cols.length);
            cells.forEach(function (c) {
              var best = 0, bd = Infinity;
              cols.forEach(function (x, ci) { var d = Math.abs(c.x - x); if (d < bd) { bd = d; best = ci; } });
              if (row[best]) row[best].items = row[best].items.concat(c.items); else row[best] = { x: c.x, items: c.items };
            });
            return row;
          }) });
          i = j; continue;
        }
      }
    }
    var first = lines[i], p = { type: 'p', lines: [first], align: lineAlign(first), bullet: !!first.bullet, level: first.size >= body * 1.6 ? 1 : first.size >= body * 1.12 ? 2 : 0 };
    i++;
    while (i < lines.length && !gridBetween(lines[i - 1], lines[i]) && !newPara(lines[i - 1], lines[i]) && lineCells(lines[i]).length < 2) p.lines.push(lines[i++]);
    blocks.push(p);
  }
  gridsAbove(-Infinity);
  return blocks;
}

// pages = [{tc, gfx}] → блокове по страници. flow=true (без нова страница): маха повтарящите се
// колонтитули и съединява таблиците и абзаците, прекъснати от края на страницата.
function pagesToModel(pages, flow) {
  var skip = null;
  if (flow && pages.length > 2) {
    var seen = {}, norm = function (ln) { return lineText(ln).replace(/\d+/g, '#').trim() + '@' + Math.round(ln.y / 6); };
    pages.forEach(function (pg) {
      var L = itemsToLines(textItems(pg.tc)); if (!L.length) return;
      [L[0], L[L.length - 1]].forEach(function (ln) { var n = norm(ln); seen[n] = (seen[n] || 0) + 1; });
    });
    skip = function (ln) { return seen[norm(ln)] >= Math.max(3, pages.length * 0.6); };
  }
  var out = pages.map(function (pg) { return pageToModel(pg.tc, pg.gfx, skip); });
  if (!flow) return out;
  var cellTxt = function (row) { return row.map(function (c) { return itemsToLines(c.items).map(lineText).join(' '); }).join('|'); };
  var all = [];
  out.forEach(function (blocks) {
    blocks.forEach(function (b, n) {
      var a = all[all.length - 1];
      if (!n && a && a.type === 'grid' && b.type === 'grid' && a.xs.length === b.xs.length && a.xs.every(function (x, q) { return Math.abs(x - b.xs[q]) < 5; })) {
        a.rows = a.rows.concat(cellTxt(a.rows[0]) === cellTxt(b.rows[0]) ? b.rows.slice(1) : b.rows); return;
      }
      if (!n && a && a.type === 'p' && b.type === 'p' && !b.bullet && !a.level && !b.level) {
        var tail = lineText(a.lines[a.lines.length - 1]), head = lineText(b.lines[0]);
        if (!/[.!?:;…]\s*$/.test(tail) && head[0] === head[0].toLowerCase()) { a.lines = a.lines.concat(b.lines); return; }
      }
      all.push(b);
    });
  });
  return [all];
}

// ── WordprocessingML ──
function xmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
function linesToRuns(lines) {
  // един шрифт за целия абзац (PDF-ите сменят вградения шрифт между букви и цифри)
  var fonts = {}, main = 'Arial', most = 0;
  lines.forEach(function (ln) { ln.items.forEach(function (q) { fonts[q.font] = (fonts[q.font] || 0) + (q.str.match(/[^\s\d.,:;()\-–—]/g) || []).length + 0.01; }); });
  Object.keys(fonts).forEach(function (n) { if (fonts[n] > most) { most = fonts[n]; main = n; } });
  // съседни парчета с еднакъв вид → един пас, за да се редактира и търси нормално
  var runs = [];
  function push(str, q) {
    var L = runs[runs.length - 1], sz = Math.max(2, Math.round(q.size * 2));
    if (L && L.bold === q.bold && L.italic === q.italic && L.sz === sz) L.str += str;
    else runs.push({ str: str, bold: q.bold, italic: q.italic, sz: sz });
  }
  lines.forEach(function (ln, n) {
    var prev = null;
    ln.items.forEach(function (q) {
      if (!prev && n && runs.length && !gluedToNext(lineText(lines[n - 1]))) runs[runs.length - 1].str += ' ';
      if (prev && needSpace(prev, q)) runs[runs.length - 1].str += ' ';
      push(q.str, q); prev = q;
    });
  });
  return runs.map(function (r) {
    var f = xmlEsc(main);
    return '<w:r><w:rPr><w:rFonts w:ascii="' + f + '" w:hAnsi="' + f + '" w:cs="' + f + '"/>' + (r.bold ? '<w:b/>' : '') + (r.italic ? '<w:i/>' : '') +
      '<w:sz w:val="' + r.sz + '"/><w:szCs w:val="' + r.sz + '"/></w:rPr><w:t xml:space="preserve">' + xmlEsc(r.str) + '</w:t></w:r>';
  }).join('');
}
function paraXml(b) {
  var pr = (b.level ? '<w:keepNext/>' : '') + (b.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '') +
    '<w:spacing w:before="' + (b.level ? 240 : 0) + '" w:after="' + (b.bullet ? 60 : 120) + '"/>' +
    (b.align ? '<w:jc w:val="' + b.align + '"/>' : '') + (b.level ? '<w:outlineLvl w:val="' + (b.level - 1) + '"/>' : '');
  return '<w:p><w:pPr>' + pr + '</w:pPr>' + linesToRuns(b.lines) + '</w:p>';
}
function tableXml(widths, rows) {
  var side = function (n) { return '<w:' + n + ' w:val="single" w:sz="4" w:space="0" w:color="999999"/>'; };
  var sum = widths.reduce(function (a, b) { return a + b; }, 0);
  var xml = '<w:tbl><w:tblPr><w:tblW w:w="' + sum + '" w:type="dxa"/><w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('') +
    '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>' +
    widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
  rows.forEach(function (row, n) {
    xml += '<w:tr><w:trPr><w:cantSplit/>' + (n || rows.length < 4 ? '' : '<w:tblHeader/>') + '</w:trPr>';
    row.forEach(function (c) {
      var w = 0; for (var q = c.c0; q < c.c1; q++) w += widths[q];
      xml += '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (c.c1 - c.c0 > 1 ? '<w:gridSpan w:val="' + (c.c1 - c.c0) + '"/>' : '') +
        (c.vm ? '<w:vMerge' + (c.vm === 1 ? ' w:val="restart"' : '') + '/>' : '') + '</w:tcPr><w:p>' + linesToRuns(itemsToLines(c.items)) + '</w:p></w:tc>';
    });
    xml += '</w:tr>';
  });
  return xml + '</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>';
}
function blockXml(b, pageW) {
  if (b.type === 'p') return paraXml(b);
  if (b.type === 'grid') {
    var span = b.xs[b.xs.length - 1] - b.xs[0], total = Math.min(pageW, Math.round(span * 20));
    return tableXml(b.xs.slice(1).map(function (x, n) { return Math.round((x - b.xs[n]) / span * total); }), b.rows);
  }
  var widths = [], rows = b.grid.map(function (row) {
    var o = []; for (var c = 0; c < b.nCols; c++) o.push({ c0: c, c1: c + 1, vm: 0, items: row[c] ? row[c].items : [] }); return o;
  });
  for (var n = 0; n < b.nCols; n++) widths.push(Math.floor(pageW / b.nCols));
  return tableXml(widths, rows);
}
// ── Сглобяване на .docx (двата режима). images = [{data:Uint8Array,wPx,hPx}] при 'exact'.
function buildDocx2(opts) {
  var enc = new TextEncoder();
  var files = [];
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  var docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
  var body = '';
  var pw = Math.round((opts.width || 595.3) * 20), ph = Math.round((opts.height || 841.9) * 20);   // размерът на листа от PDF-а
  if (opts.mode === 'exact') {
    for (var p5 = 0; p5 < opts.images.length; p5++) {
      var img = opts.images[p5];
      var rid = 'rImg' + (p5 + 1);
      docRels += '<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page' + (p5 + 1) + '.png"/>';
      files.push({ name: 'word/media/page' + (p5 + 1) + '.png', data: img.data });
      // ~16.5cm печатна ширина → EMU (9525 на пиксел при 96dpi мащабираме към ширината)
      var maxW = 5940000;   // ~15.7 см
      var scale = maxW / (img.wPx * 9525);
      var cx = Math.round(img.wPx * 9525 * Math.min(1, scale));
      var cy = Math.round(img.hPx * 9525 * Math.min(1, scale));
      if (p5 > 0) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      body += '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
        '<wp:extent cx="' + cx + '" cy="' + cy + '"/><wp:docPr id="' + (p5 + 1) + '" name="page' + (p5 + 1) + '"/>' +
        '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
        '<pic:nvPicPr><pic:cNvPr id="' + (p5 + 1) + '" name="page' + (p5 + 1) + '"/><pic:cNvPicPr/></pic:nvPicPr>' +
        '<pic:blipFill><a:blip r:embed="' + rid + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
        '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    }
  } else {
    for (var p6 = 0; p6 < opts.pages.length; p6++) {
      if (p6 > 0 && opts.pageBreaks) body += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      var blocks = opts.pages[p6];
      for (var b6 = 0; b6 < blocks.length; b6++) {
        var blk = blocks[b6];
        body += blockXml(blk, pw - 2268);
      }
    }
  }
  if (!body) body = '<w:p/>';
  docRels += '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>';
  var numbering = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="567" w:hanging="283"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>';
  var documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<w:body>' + body + '<w:sectPr><w:pgSz w:w="' + pw + '" w:h="' + ph + '"' + (pw > ph ? ' w:orient="landscape"' : '') + '/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>';
  var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '</Types>';
  files.unshift({ name: '[Content_Types].xml', data: enc.encode(contentTypes) });
  files.push({ name: '_rels/.rels', data: enc.encode(rels) });
  files.push({ name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) });
  files.push({ name: 'word/document.xml', data: enc.encode(documentXml) });
  files.push({ name: 'word/numbering.xml', data: enc.encode(numbering) });
  return files;   // подава се на zipStore(...)
}

export function render(root) {
  root.innerHTML = `
    <div class="tool-card">
      <label>${t('pdfd_pick')}</label>
      <input type="file" id="pdfFile" accept="application/pdf" />
      <label>${t('pdfd_mode')}</label>
      <select id="pdfMode">
        <option value="exact">${t('pdfd_mode_exact')}</option>
        <option value="editable">${t('pdfd_mode_edit')}</option>
      </select>
      <label id="pbWrap" style="display:none;align-items:center;gap:8px;font-weight:400">
        <input type="checkbox" id="pageBreaks" checked style="width:18px;height:18px" /> ${t('pdfd_pagebreaks')}
      </label>
      <p class="hint">${t('pdfd_hint')}</p>
      <button class="btn" id="go">${t('pdfd_go')}</button>
      <div class="bar" id="barWrap" style="display:none"><div id="bar"></div></div>
      <div class="status" id="status"></div>
    </div>`;

  const status = root.querySelector('#status');
  const modeSel = root.querySelector('#pdfMode');
  modeSel.addEventListener('change', () => {
    root.querySelector('#pbWrap').style.display = modeSel.value === 'editable' ? 'flex' : 'none';
  });
  const btn = root.querySelector('#go');
  btn.addEventListener('click', async () => {
    const f = root.querySelector('#pdfFile').files[0];
    if (!f) { setStatus(status, 'err', t('pdfd_need_file')); return; }
    const mode = modeSel.value;
    const pageBreaks = root.querySelector('#pageBreaks').checked;
    btn.disabled = true;
    const barWrap = root.querySelector('#barWrap'); const bar = root.querySelector('#bar');
    barWrap.style.display = '';
    setStatus(status, 'work', t('pdfd_working'));
    try {
      const buf = await f.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
      let filesOut;
      if (mode === 'exact') {
        // всяка страница → картинка (пази шрифтове/таблици/знаци 1:1)
        const images = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const vp = page.getViewport({ scale: 2 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
          images.push({ data: new Uint8Array(await blob.arrayBuffer()), wPx: canvas.width, hPx: canvas.height });
          bar.style.width = Math.round(i / pdf.numPages * 100) + '%';
        }
        filesOut = buildDocx2({ mode: 'exact', images });
      } else {
        // редактируем текст С ФОРМАТ (размер/удебелен/курсив/шрифт) + таблици
        const pages = [];
        let total = 0, size = {};
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const tc = await page.getTextContent();
          let gfx = null;
          try { gfx = pageGraphics(await page.getOperatorList(), pdfjsLib.OPS); } catch (e) {}   // зарежда шрифтовете в commonObjs (за bold/името)
          try { for (const it of tc.items) { if (it.fontName && page.commonObjs.has(it.fontName)) { const fo = page.commonObjs.get(it.fontName); if (fo && fo.name) it.realFont = fo.name; } } } catch (e) {}
          total += tc.items.filter((it) => it.str && it.str.trim()).length;
          pages.push({ tc, gfx });
          if (i === 1) { const vp = page.getViewport({ scale: 1 }); size = { width: vp.width, height: vp.height }; }
          bar.style.width = Math.round(i / pdf.numPages * 100) + '%';
        }
        if (!total) { setStatus(status, 'err', t('pdfd_empty')); return; }
        filesOut = buildDocx2({ mode: 'editable', pages: pagesToModel(pages, !pageBreaks), pageBreaks, ...size });
      }
      const blob = zipStore(filesOut);
      downloadBlob(blob, (f.name.replace(/\.pdf$/i, '') || 'document') + '.docx');
      setStatus(status, 'ok', tf('pdfd_done', pdf.numPages, mode === 'exact' ? pdf.numPages : '~'));
    } catch (e) {
      setStatus(status, 'err', tf('pdfd_error', (e && e.message) || e));
    } finally {
      btn.disabled = false;
    }
  });
}
