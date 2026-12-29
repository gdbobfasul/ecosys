// Version: 1.0253
// „Прочети повече“ и последните 4 учебни дни, на 15 езика.
'use strict';
(function () {
  const W = {
    bg: ['Прочети повече', 'Предишни уроци', 'Днешният урок', 'Предишен урок: само за четене. Отговори не се изпращат.'],
    en: ['Read more', 'Previous lessons', 'Today’s lesson', 'Previous lesson: for reading only. Answers are not sent.'],
    ru: ['Читать дальше', 'Предыдущие уроки', 'Сегодняшний урок', 'Предыдущий урок: только для чтения. Ответы не отправляются.'],
    uk: ['Читати далі', 'Попередні уроки', 'Сьогоднішній урок', 'Попередній урок: лише для читання. Відповіді не надсилаються.'],
    de: ['Mehr lesen', 'Frühere Lektionen', 'Heutige Lektion', 'Frühere Lektion: nur zum Lesen. Antworten werden nicht gesendet.'],
    fr: ['Lire la suite', 'Leçons précédentes', 'Leçon du jour', 'Leçon précédente : lecture seule. Les réponses ne sont pas envoyées.'],
    es: ['Leer más', 'Lecciones anteriores', 'Lección de hoy', 'Lección anterior: solo lectura. Las respuestas no se envían.'],
    it: ['Leggi di più', 'Lezioni precedenti', 'Lezione di oggi', 'Lezione precedente: solo lettura. Le risposte non vengono inviate.'],
    pt: ['Ler mais', 'Aulas anteriores', 'Aula de hoje', 'Aula anterior: só para leitura. As respostas não são enviadas.'],
    ar: ['اقرأ المزيد', 'الدروس السابقة', 'درس اليوم', 'درس سابق: للقراءة فقط. لا تُرسل الإجابات.'],
    hi: ['और पढ़ें', 'पिछले पाठ', 'आज का पाठ', 'पिछला पाठ: केवल पढ़ने के लिए। उत्तर नहीं भेजे जाते।'],
    ja: ['もっと読む', '前のレッスン', '今日のレッスン', '前のレッスン：閲覧のみです。解答は送信されません。'],
    ky: ['Дагы окуу', 'Мурунку сабактар', 'Бүгүнкү сабак', 'Мурунку сабак: окуу үчүн гана. Жооптор жөнөтүлбөйт.'],
    'zh-Hant': ['閱讀更多', '先前的課程', '今天的課程', '先前的課程：僅供閱讀，答案不會送出。']
  };
  W['es-MX'] = W.es; const K = { more: 0, back: 1, today: 2, note: 3 };
  const api = { W, t: (lang, k) => (W[lang] || W[String(lang).slice(0, 2)] || W.en)[K[k]] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else window.BACK = api;
})();
