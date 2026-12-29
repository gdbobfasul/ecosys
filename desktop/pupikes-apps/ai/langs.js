// Version: 1.0253
// Останалите езици на Pupikes-AI (bg, ru, ky, en са в index.html). По един текст на ред, редът е в KEYS; es-MX ползва es.
'use strict';
const KEYS = 'lang use uses.general uses.code uses.think uses.write uses.see slow heavy deep photo off what cDesc lTitle lDesc model drive install open talk stop back fresh send ask best here free noGpu memory done look thinking claude ollama verify setup start modelS check test cDone e.net e.stopped e.space e.disk e.signature e.setup e.start e.gone e.run e.windows e.region e.drive e.old e.busy'.split(' ');
const W = {
  uk: `Мова
Для чого використовуватимете
Загальне: розмова, запитання, переклад
Програмування
Складні задачі: математика, логіка
Тексти й оповідання
Розпізнавання знімків
тут буде повільною
не вміщується в пам’ять
Думати довше
Знімок
Прибрати знімок
Що на знімку?
Помічник Anthropic для програмування й роботи з файлами. Потрібні інтернет і платний акаунт Claude.
Штучний інтелект без обмежень
Працює на самому комп’ютері: без акаунта, без оплати й без інтернету після встановлення. Не відмовляється від тем і може помилятися.
Модель
Диск для моделі
Встановити
Відкрити
Розмова
Зупинити
← Назад
Нова розмова
Надіслати
Напишіть запитання…
найкраща для цього комп’ютера
встановлена
вільно
без окремої відеокарти
пам’яті
Готово. Працює.
Перевіряю комп’ютер…
Думає…
Встановлюю Claude Code… Це може тривати кілька хвилин.
Завантажую програму
Перевіряю підпис…
Встановлюю програму…
Запускаю…
Завантажую модель
Перевіряю завантажене…
Перевіряю, чи відповідає…
Готово. На робочому столі є значок «Claude Code». Під час першого запуску потрібно ввійти в акаунт.
Інтернет перервався. Натисніть «Встановити» ще раз — продовжиться з того самого місця.
Зупинено. Завантажене збережено, продовжиться з того самого місця.
Не вистачає місця на диску.
Не вдалося записати файл на диск.
Завантажений файл не від виробника, його не було запущено.
Встановлення не вдалося.
Програма не запустилася. Перезавантажте комп’ютер і спробуйте ще раз.
Цю модель більше не пропонують. Виберіть іншу.
Модель не запустилася. Виберіть меншу.
Потрібна новіша версія Windows.
Claude недоступний у цій країні.
Виберіть диск.
Програма застаріла й не оновилася.
Уже виконується інша операція. Зачекайте.`,
  de: `Sprache
Wofür möchtest du es nutzen
Allgemeines: Gespräche, Fragen, Übersetzung
Programmieren
Schwierige Aufgaben: Mathematik, Logik
Schreiben: Texte, Geschichten
Bilder erkennen
wird hier langsam sein
passt nicht in den Speicher
Länger nachdenken
Bild
Bild entfernen
Was ist auf dem Bild?
Der Assistent von Anthropic zum Programmieren und Arbeiten mit Dateien. Braucht Internet und ein kostenpflichtiges Claude-Konto.
Künstliche Intelligenz ohne Einschränkungen
Läuft direkt auf dem Computer: ohne Konto, ohne Gebühr und nach der Installation ohne Internet. Lehnt keine Themen ab und kann sich irren.
Modell
Laufwerk für das Modell
Installieren
Öffnen
Gespräch
Stopp
← Zurück
Neues Gespräch
Senden
Frage eingeben…
das beste für diesen Computer
installiert
frei
ohne eigene Grafikkarte
Speicher
Fertig. Es funktioniert.
Computer wird geprüft…
Denkt nach…
Claude Code wird installiert… Das kann einige Minuten dauern.
Programm wird heruntergeladen
Signatur wird geprüft…
Programm wird installiert…
Wird gestartet…
Modell wird heruntergeladen
Download wird geprüft…
Prüfe, ob es antwortet…
Fertig. Auf dem Desktop liegt das Symbol „Claude Code“. Beim ersten Start musst du dich anmelden.
Die Internetverbindung wurde unterbrochen. Drücke noch einmal „Installieren“, es geht an derselben Stelle weiter.
Angehalten. Das Heruntergeladene bleibt erhalten und wird an derselben Stelle fortgesetzt.
Nicht genug Platz auf dem Laufwerk.
Die Datei konnte nicht auf das Laufwerk geschrieben werden.
Die heruntergeladene Datei stammt nicht vom Hersteller und wurde nicht gestartet.
Die Installation ist fehlgeschlagen.
Das Programm ist nicht gestartet. Starte den Computer neu und versuche es noch einmal.
Dieses Modell wird nicht mehr angeboten. Wähle ein anderes.
Das Modell ist nicht gestartet. Wähle ein kleineres.
Eine neuere Windows-Version ist nötig.
Claude ist in diesem Land nicht verfügbar.
Wähle ein Laufwerk.
Das Programm ist veraltet und wurde nicht aktualisiert.
Es läuft bereits etwas anderes. Bitte warten.`,
  fr: `Langue
À quoi va-t-il vous servir
Général : conversation, questions, traduction
Programmation
Problèmes difficiles : maths, logique
Écriture : textes, histoires
Reconnaissance d’images
sera lent ici
ne tient pas dans la mémoire
Réfléchir plus longtemps
Image
Retirer l’image
Qu’y a-t-il sur l’image ?
L’assistant d’Anthropic pour programmer et travailler avec des fichiers. Nécessite Internet et un compte Claude payant.
Intelligence artificielle sans restrictions
Fonctionne sur l’ordinateur même : sans compte, sans frais et sans Internet une fois installée. Elle ne refuse aucun sujet et peut se tromper.
Modèle
Disque pour le modèle
Installer
Ouvrir
Conversation
Arrêter
← Retour
Nouvelle conversation
Envoyer
Écrivez une question…
le meilleur pour cet ordinateur
installé
libres
sans carte graphique dédiée
de mémoire
Terminé. Ça fonctionne.
Vérification de l’ordinateur…
Réflexion…
Installation de Claude Code… Cela peut prendre quelques minutes.
Téléchargement du programme
Vérification de la signature…
Installation du programme…
Démarrage…
Téléchargement du modèle
Vérification du téléchargement…
Vérification de la réponse…
Terminé. L’icône « Claude Code » est sur le bureau. Au premier lancement, il faudra se connecter au compte.
La connexion Internet a été coupée. Appuyez de nouveau sur « Installer » : cela reprendra au même endroit.
Arrêté. Ce qui est téléchargé est conservé et reprendra au même endroit.
Pas assez de place sur le disque.
Impossible d’écrire le fichier sur le disque.
Le fichier téléchargé ne vient pas de son éditeur et n’a pas été lancé.
L’installation a échoué.
Le programme n’a pas démarré. Redémarrez l’ordinateur et réessayez.
Ce modèle n’est plus proposé. Choisissez-en un autre.
Le modèle n’a pas démarré. Choisissez-en un plus petit.
Une version plus récente de Windows est nécessaire.
Claude n’est pas disponible dans ce pays.
Choisissez un disque.
Le programme est ancien et n’a pas pu être mis à jour.
Une autre opération est en cours. Patientez.`,
  es: `Idioma
Para qué lo vas a usar
General: conversación, preguntas, traducción
Programación
Problemas difíciles: matemáticas, lógica
Escritura: textos, historias
Reconocer imágenes
aquí será lento
no cabe en la memoria
Pensar más tiempo
Imagen
Quitar la imagen
¿Qué hay en la imagen?
El asistente de Anthropic para programar y trabajar con archivos. Necesita internet y una cuenta de pago de Claude.
Inteligencia artificial sin restricciones
Funciona en el propio equipo: sin cuenta, sin cuota y sin internet una vez instalada. No rechaza temas y puede equivocarse.
Modelo
Disco para el modelo
Instalar
Abrir
Conversación
Detener
← Atrás
Nueva conversación
Enviar
Escribe una pregunta…
el mejor para este equipo
instalado
libres
sin tarjeta gráfica dedicada
de memoria
Listo. Funciona.
Comprobando el equipo…
Pensando…
Instalando Claude Code… Puede tardar unos minutos.
Descargando el programa
Comprobando la firma…
Instalando el programa…
Iniciando…
Descargando el modelo
Comprobando lo descargado…
Comprobando que responde…
Listo. En el escritorio está el icono «Claude Code». La primera vez pedirá iniciar sesión con la cuenta.
Se cortó internet. Pulsa «Instalar» otra vez y seguirá desde el mismo punto.
Detenido. Lo descargado se conserva y seguirá desde el mismo punto.
No hay espacio suficiente en el disco.
No se pudo escribir el archivo en el disco.
El archivo descargado no es del fabricante y no se ejecutó.
La instalación ha fallado.
El programa no arrancó. Reinicia el equipo e inténtalo de nuevo.
Este modelo ya no se ofrece. Elige otro.
El modelo no arrancó. Elige uno más pequeño.
Hace falta una versión más nueva de Windows.
Claude no está disponible en este país.
Elige un disco.
El programa es antiguo y no se actualizó.
Ya hay otra operación en marcha. Espera.`,
  it: `Lingua
Per che cosa lo userai
Generale: conversazione, domande, traduzione
Programmazione
Problemi difficili: matematica, logica
Scrittura: testi, storie
Riconoscimento di immagini
qui sarà lento
non entra nella memoria
Pensa più a lungo
Immagine
Togli l’immagine
Che cosa c’è nell’immagine?
L’assistente di Anthropic per programmare e lavorare con i file. Servono internet e un account Claude a pagamento.
Intelligenza artificiale senza restrizioni
Funziona sul computer stesso: senza account, senza costi e senza internet dopo l’installazione. Non rifiuta argomenti e può sbagliare.
Modello
Disco per il modello
Installa
Apri
Conversazione
Ferma
← Indietro
Nuova conversazione
Invia
Scrivi una domanda…
il migliore per questo computer
installato
liberi
senza scheda video dedicata
di memoria
Fatto. Funziona.
Controllo il computer…
Sta pensando…
Installo Claude Code… Può richiedere alcuni minuti.
Scarico il programma
Controllo la firma…
Installo il programma…
Avvio…
Scarico il modello
Controllo il file scaricato…
Controllo che risponda…
Fatto. Sul desktop c’è l’icona «Claude Code». Al primo avvio chiederà di accedere con l’account.
La connessione si è interrotta. Premi di nuovo «Installa»: riprende dallo stesso punto.
Fermato. Quanto scaricato resta salvato e riprenderà dallo stesso punto.
Spazio insufficiente sul disco.
Impossibile scrivere il file sul disco.
Il file scaricato non proviene dal produttore e non è stato avviato.
Installazione non riuscita.
Il programma non si è avviato. Riavvia il computer e riprova.
Questo modello non è più disponibile. Scegline un altro.
Il modello non si è avviato. Scegline uno più piccolo.
Serve una versione più recente di Windows.
Claude non è disponibile in questo paese.
Scegli un disco.
Il programma è vecchio e non si è aggiornato.
È già in corso un’altra operazione. Attendi.`,
  pt: `Idioma
Para que o vai usar
Geral: conversa, perguntas, tradução
Programação
Problemas difíceis: matemática, lógica
Escrita: textos, histórias
Reconhecer imagens
aqui será lento
não cabe na memória
Pensar mais tempo
Imagem
Remover a imagem
O que há na imagem?
O assistente da Anthropic para programar e trabalhar com ficheiros. Precisa de internet e de uma conta Claude paga.
Inteligência artificial sem restrições
Funciona no próprio computador: sem conta, sem custos e sem internet depois de instalada. Não recusa temas e pode errar.
Modelo
Disco para o modelo
Instalar
Abrir
Conversa
Parar
← Voltar
Nova conversa
Enviar
Escreva uma pergunta…
o melhor para este computador
instalado
livres
sem placa gráfica dedicada
de memória
Pronto. Funciona.
A verificar o computador…
A pensar…
A instalar o Claude Code… Pode demorar alguns minutos.
A transferir o programa
A verificar a assinatura…
A instalar o programa…
A iniciar…
A transferir o modelo
A verificar a transferência…
A verificar se responde…
Pronto. No ambiente de trabalho está o ícone «Claude Code». Na primeira vez pede para iniciar sessão com a conta.
A internet falhou. Prima «Instalar» outra vez e continua no mesmo ponto.
Parado. O que foi transferido fica guardado e continua no mesmo ponto.
Não há espaço suficiente no disco.
Não foi possível gravar o ficheiro no disco.
O ficheiro transferido não é do fabricante e não foi executado.
A instalação falhou.
O programa não arrancou. Reinicie o computador e tente de novo.
Este modelo já não está disponível. Escolha outro.
O modelo não arrancou. Escolha um mais pequeno.
É necessária uma versão mais recente do Windows.
O Claude não está disponível neste país.
Escolha um disco.
O programa é antigo e não foi atualizado.
Já está outra operação em curso. Aguarde.`,
  ar: `اللغة
فيمَ ستستخدمه
أمور عامة: محادثة وأسئلة وترجمة
البرمجة
مسائل صعبة: رياضيات ومنطق
الكتابة: نصوص وقصص
التعرّف على الصور
سيكون بطيئًا هنا
لا تتسع له الذاكرة
فكّر مدة أطول
صورة
إزالة الصورة
ماذا يوجد في الصورة؟
مساعد Anthropic للبرمجة والعمل مع الملفات. يحتاج إلى الإنترنت وحساب Claude مدفوع.
ذكاء اصطناعي بلا قيود
يعمل على الحاسوب نفسه: بلا حساب ولا رسوم ولا إنترنت بعد التثبيت. لا يرفض المواضيع وقد يخطئ.
النموذج
القرص المخصص للنموذج
تثبيت
فتح
محادثة
إيقاف
→ رجوع
محادثة جديدة
إرسال
اكتب سؤالًا…
الأفضل لهذا الحاسوب
مثبّت
متاحة
بلا بطاقة رسوميات منفصلة
ذاكرة
تم. إنه يعمل.
جارٍ فحص الحاسوب…
يفكّر…
جارٍ تثبيت Claude Code… قد يستغرق بضع دقائق.
جارٍ تنزيل البرنامج
جارٍ التحقق من التوقيع…
جارٍ تثبيت البرنامج…
جارٍ التشغيل…
جارٍ تنزيل النموذج
جارٍ فحص ما تم تنزيله…
جارٍ التأكد من أنه يجيب…
تم. توجد أيقونة «Claude Code» على سطح المكتب. سيطلب تسجيل الدخول عند أول تشغيل.
انقطع الإنترنت. اضغط «تثبيت» مرة أخرى وسيتابع من المكان نفسه.
تم الإيقاف. ما نُزّل محفوظ وسيتابع من المكان نفسه.
لا توجد مساحة كافية على القرص.
تعذّرت كتابة الملف على القرص.
الملف الذي نُزّل ليس من الشركة المنتجة ولم يتم تشغيله.
فشل التثبيت.
لم يبدأ البرنامج. أعد تشغيل الحاسوب وحاول مرة أخرى.
هذا النموذج لم يعد متاحًا. اختر غيره.
لم يبدأ النموذج. اختر نموذجًا أصغر.
يلزم إصدار أحدث من Windows.
خدمة Claude غير متاحة في هذا البلد.
اختر قرصًا.
البرنامج قديم ولم يتم تحديثه.
هناك عملية أخرى جارية. انتظر.`,
  hi: `भाषा
आप इसे किस काम के लिए इस्तेमाल करेंगे
सामान्य: बातचीत, सवाल, अनुवाद
प्रोग्रामिंग
कठिन सवाल: गणित, तर्क
लेखन: लेख, कहानियाँ
तस्वीरें पहचानना
यहाँ धीमा चलेगा
मेमोरी में नहीं समाता
ज़्यादा देर सोचे
तस्वीर
तस्वीर हटाएँ
तस्वीर में क्या है?
प्रोग्रामिंग और फ़ाइलों के काम के लिए Anthropic का सहायक। इंटरनेट और Claude का सशुल्क खाता चाहिए।
बिना पाबंदी वाली कृत्रिम बुद्धिमत्ता
इसी कंप्यूटर पर चलती है: बिना खाते, बिना शुल्क और इंस्टॉल होने के बाद बिना इंटरनेट। किसी विषय से मना नहीं करती और गलती कर सकती है।
मॉडल
मॉडल के लिए डिस्क
इंस्टॉल करें
खोलें
बातचीत
रोकें
← वापस
नई बातचीत
भेजें
सवाल लिखें…
इस कंप्यूटर के लिए सबसे अच्छा
इंस्टॉल है
खाली
अलग ग्राफ़िक्स कार्ड नहीं है
मेमोरी
हो गया। काम कर रहा है।
कंप्यूटर की जाँच हो रही है…
सोच रहा है…
Claude Code इंस्टॉल हो रहा है… इसमें कुछ मिनट लग सकते हैं।
प्रोग्राम डाउनलोड हो रहा है
हस्ताक्षर की जाँच हो रही है…
प्रोग्राम इंस्टॉल हो रहा है…
शुरू हो रहा है…
मॉडल डाउनलोड हो रहा है
डाउनलोड की जाँच हो रही है…
देख रहे हैं कि जवाब देता है या नहीं…
हो गया। डेस्कटॉप पर “Claude Code” का आइकन है। पहली बार खोलने पर खाते से साइन इन करना होगा।
इंटरनेट टूट गया। “इंस्टॉल करें” फिर दबाएँ — वहीं से आगे चलेगा।
रोक दिया गया। डाउनलोड किया हुआ सुरक्षित है और वहीं से आगे चलेगा।
डिस्क पर पर्याप्त जगह नहीं है।
फ़ाइल डिस्क पर नहीं लिखी जा सकी।
डाउनलोड की गई फ़ाइल निर्माता की नहीं है, इसलिए नहीं चलाई गई।
इंस्टॉल नहीं हो सका।
प्रोग्राम शुरू नहीं हुआ। कंप्यूटर रीस्टार्ट करके फिर कोशिश करें।
यह मॉडल अब उपलब्ध नहीं है। दूसरा चुनें।
मॉडल शुरू नहीं हुआ। छोटा मॉडल चुनें।
Windows का नया संस्करण चाहिए।
Claude इस देश में उपलब्ध नहीं है।
डिस्क चुनें।
प्रोग्राम पुराना है और अपडेट नहीं हुआ।
दूसरा काम पहले से चल रहा है। इंतज़ार करें।`,
  ja: `言語
何に使いますか
一般：会話、質問、翻訳
プログラミング
難しい問題：数学、論理
文章：テキスト、物語
画像の認識
このパソコンでは遅くなります
メモリーに収まりません
長く考える
画像
画像を外す
この画像には何が写っていますか？
プログラミングとファイル作業のための Anthropic のアシスタントです。インターネットと Claude の有料アカウントが必要です。
制限のない人工知能
このパソコンの中で動きます。アカウントも料金も不要で、インストール後はインターネットも不要です。話題を断らず、間違えることもあります。
モデル
モデルを置くドライブ
インストール
開く
会話
停止
← 戻る
新しい会話
送信
質問を入力…
このパソコンに最適
インストール済み
空き
専用グラフィックカードなし
メモリー
完了しました。動いています。
パソコンを確認しています…
考えています…
Claude Code をインストールしています… 数分かかることがあります。
プログラムをダウンロードしています
署名を確認しています…
プログラムをインストールしています…
起動しています…
モデルをダウンロードしています
ダウンロードを確認しています…
応答するか確認しています…
完了しました。デスクトップに「Claude Code」のアイコンがあります。初回はアカウントへのサインインが必要です。
インターネットが切れました。もう一度「インストール」を押すと、続きから再開します。
停止しました。ダウンロード済みの分は残り、続きから再開します。
ドライブの空き容量が足りません。
ファイルをドライブに書き込めませんでした。
ダウンロードしたファイルは製造元のものではないため、実行しませんでした。
インストールに失敗しました。
プログラムが起動しませんでした。パソコンを再起動して、もう一度試してください。
このモデルは提供が終了しました。別のモデルを選んでください。
モデルが起動しませんでした。小さいモデルを選んでください。
新しいバージョンの Windows が必要です。
Claude はこの国では利用できません。
ドライブを選んでください。
プログラムが古く、更新できませんでした。
別の作業が進行中です。お待ちください。`,
  'zh-Hant': `語言
您要用它做什麼
一般：聊天、提問、翻譯
程式設計
難題：數學、邏輯
寫作：文章、故事
辨識圖片
在這台電腦上會很慢
記憶體放不下
思考久一點
圖片
移除圖片
圖片裡有什麼？
Anthropic 的程式設計與檔案處理助手。需要網路和付費的 Claude 帳號。
沒有限制的人工智慧
直接在這台電腦上執行：不用帳號、不用付費，安裝後也不用網路。不會拒絕話題，也可能出錯。
模型
存放模型的磁碟
安裝
開啟
對話
停止
← 返回
新對話
傳送
輸入問題…
最適合這台電腦
已安裝
可用
沒有獨立顯示卡
記憶體
完成，可以使用了。
正在檢查電腦…
思考中…
正在安裝 Claude Code… 可能需要幾分鐘。
正在下載程式
正在檢查簽章…
正在安裝程式…
正在啟動…
正在下載模型
正在檢查下載的檔案…
正在確認能否回答…
完成。桌面上有「Claude Code」圖示。第一次開啟時需要登入帳號。
網路中斷了。請再按一次「安裝」，會從同一個地方繼續。
已停止。已下載的部分會保留，並從同一個地方繼續。
磁碟空間不足。
無法將檔案寫入磁碟。
下載的檔案不是來自原廠，因此沒有執行。
安裝失敗。
程式沒有啟動。請重新啟動電腦後再試一次。
這個模型已不再提供。請選擇其他模型。
模型沒有啟動。請選擇較小的模型。
需要較新版本的 Windows。
Claude 在這個國家無法使用。
請選擇磁碟。
程式版本太舊，而且沒有更新成功。
已有其他工作正在進行，請稍候。`
};
const NAMES = { bg: 'Български', en: 'English', ru: 'Русский', uk: 'Українська', de: 'Deutsch', fr: 'Français', es: 'Español', 'es-MX': 'Español (México)', it: 'Italiano', pt: 'Português', ar: 'العربية', hi: 'हिन्दी', ja: '日本語', ky: 'Кыргызча', 'zh-Hant': '繁體中文' };
const MORE = {};
for (const [l, x] of Object.entries(W)) { const o = MORE[l] = { uses: {}, e: {} }, v = x.split('\n'); KEYS.forEach((k, i) => { const [a, b] = k.split('.'); if (b) o[a][b] = v[i]; else o[a] = v[i]; }); }
MORE['es-MX'] = MORE.es;
// Езикът на Windows → един от 15-те; непознат → английски
const pickLang = (x) => { const l = String(x || ''); return Object.keys(NAMES).find((c) => c.toLowerCase() === l.toLowerCase()) || (/^zh/i.test(l) ? 'zh-Hant' : /^es-(?!ES)/i.test(l) ? 'es-MX' : NAMES[l.slice(0, 2).toLowerCase()] ? l.slice(0, 2).toLowerCase() : 'en'); };
if (typeof module !== 'undefined') module.exports = { KEYS, W, NAMES, MORE, pickLang };
