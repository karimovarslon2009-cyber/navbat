// Mijoz sahifasi va jonli ekran uchun ruscha tarjima. Doktor va ega oynalari o'zbekcha qoladi.
// To'liq mos matnlar va qolip (raqam, ism, vaqt qo'shilgan) matnlar.
const EXACT = {
  // Yuqori qism
  Mijoz: 'Клиент', Ekran: 'Экран', Operator: 'Оператор', Egasi: 'Владелец',
  'Navbat bilan ishlaydi': 'Работает на Navbat', "Bo'limlar": 'Разделы', "Yorug' yoki qorong'i ko'rinish": 'Светлая или тёмная тема',
  // Bosh sahifa
  '🦷 Tish doktoriga onlayn navbat': '🦷 Онлайн-очередь к стоматологу',
  'Navbatda kutishni': 'Хватит ждать', "to'xtating": 'в очереди',
  "Tish doktoringizni va ishni tanlang: hozir keling yoki o'zingizga qulay kun va vaqtni band qiling. Chaqirilganda \"navbatingiz keldi\" degan ogohlantirish chiqadi.":
    'Выберите стоматолога и услугу: приходите сейчас или запишитесь на удобный день и время. Когда подойдёт очередь, вы получите уведомление «Ваша очередь».',
  'Jonli ekran': 'Живой экран', 'Telegram bot': 'Telegram-бот', "Navbatlarimni ko'rish": 'Мои талоны',
  'Navbat ekrani': 'Экран очереди', 'Hozir xizmatda': 'Сейчас принимают', Kutilmoqda: 'Ожидание', Keyingi: 'Следующий',
  "navbat bo'sh": 'очереди нет', "navbat hozircha bo'sh": 'очереди пока нет',
  'Tish doktorini tanlang': 'Выберите стоматолога', 'Tashhis / xizmat turini tanlang': 'Выберите услугу',
  Doktor: 'Врач', Xizmat: 'Услуга', Kun: 'День', 'Kelish vaqti': 'Время прихода', 'Qachon kelasiz': 'Когда придёте',
  'Tanlangan doktor': 'Выбранный врач', '📍 Xaritada ochish': '📍 Открыть на карте', '📍 Xarita bor': '📍 Есть на карте',
  'Bugun dam olish kuni': 'Сегодня выходной', 'dam olish': 'выходной', 'dam olish kuni': 'выходной',
  'Navbat olish': 'Встать в очередь', 'Yangi navbat olish': 'Взять новый талон',
  'Hozir kelishingiz yoki aniq vaqtni band qilishingiz mumkin.': 'Можно прийти сейчас или записаться на точное время.',
  'Navbat oling': 'Возьмите талон', 'Ism, telefon va kelish vaqtini kiritasiz.': 'Укажите имя, телефон и время прихода.',
  'Kutib turing': 'Ожидайте', "Ekranda raqamingiz va oldingizdagi odamlar soni ko'rinadi.": 'На экране виден ваш номер и сколько людей перед вами.',
  'Chaqirilganda keling': 'Приходите, когда позовут', '"Navbatingiz keldi" degan ogohlantirish chiqadi.': 'Появится уведомление «Ваша очередь».',
  'Biz haqimizda': 'О нас', Doktorlar: 'Врачи', Xizmatlar: 'Услуги',
  "Hozircha qabul qilayotgan doktor yo'q. Klinikaga qo'ng'iroq qiling.": 'Сейчас нет принимающих врачей. Позвоните в клинику.',
  // Navbat olish oynasi
  Ismingiz: 'Ваше имя', 'Telefon raqamingiz': 'Ваш телефон', 'Hozir kelaman': 'Приду сейчас', 'Vaqtni tanlayman': 'Выберу время',
  Bugun: 'Сегодня', Ertaga: 'Завтра', Yakshanba: 'Воскресенье', Dushanba: 'Понедельник', Seshanba: 'Вторник', Chorshanba: 'Среда',
  Payshanba: 'Четверг', Juma: 'Пятница', Shanba: 'Суббота', Yopish: 'Закрыть',
  // Chipta
  Kutmoqda: 'Ожидает', Chaqirildi: 'Вызван', Yakunlandi: 'Завершён', Kelmadi: 'Не пришёл', 'Bekor qilindi': 'Отменён',
  "Muddati o'tgan": 'Просрочен', Yozilgan: 'Записан', 'Chipta raqami': 'Номер талона', Oldingizda: 'Перед вами', Ism: 'Имя',
  'Kiring, sizni chaqirishyapti': 'Заходите, вас вызывают', 'Siz keyingisisiz, tayyor turing': 'Вы следующий, будьте готовы',
  'Siz kechikyapsiz. Kelishingiz bilan sizni birinchi chaqirishadi.': 'Вы опаздываете. Как только придёте, вас вызовут первым.',
  'Yaqinlashganda xabar berish': 'Сообщить, когда подойдёт очередь', 'Yoqildi. Vaqtingiz yaqinlashganda xabar keladi.': 'Включено. Вы получите уведомление, когда очередь подойдёт.',
  Kechikaman: 'Я опоздаю', '🔊 Qayta eshitish': '🔊 Прослушать снова', 'Bekor qilish': 'Отменить', 'Navbat bekor qilinsinmi?': 'Отменить талон?',
  "Joyingiz boshqa mijozga o'tadi.": 'Ваше место перейдёт другому клиенту.', 'Kechikyapsizmi?': 'Опаздываете?',
  "Navbat keyingi odamga o'tadi. Siz oxirga tushmaysiz: navbat boshida turasiz va kelishingiz bilan chaqirilasiz.":
    'Очередь перейдёт следующему. Вы не окажетесь в конце: останетесь первым и вас вызовут, как только придёте.',
  "Navbat keyingi odamga o'tdi. Kelishingiz bilan sizni birinchi chaqirishadi.": 'Очередь перешла следующему. Как только придёте, вас вызовут первым.',
  'Navbatingiz keldi': 'Ваша очередь', Tushunarli: 'Понятно', 'Rahmat!': 'Спасибо!',
  'Shu vaqtda keling, sizni jonli navbatdan oldin chaqirishadi.': 'Приходите к этому времени, вас вызовут раньше живой очереди.',
  "Sahifa ochiq tursin, navbat o'zi yangilanadi. Qisqa ish bilan kelganlar va vaqtga yozilganlar biroz oldinroq chaqirilishi mumkin.":
    'Не закрывайте страницу, очередь обновляется сама. Клиентов с короткими услугами и записавшихся на время могут вызвать чуть раньше.',
  'Brauzer sozlamasidan bildirishnomaga ruxsat bering.': 'Разрешите уведомления в настройках браузера.',
  // Jonli ekran
  'Keyingi navbat': 'Следующие', 'Hozircha hech kim chaqirilmagan': 'Пока никого не вызвали',
  "Navbat hozircha bo'sh — birinchi mijozni kutmoqdamiz": 'Очереди пока нет — ждём первого клиента', "Hozircha navbat bo'sh": 'Очереди пока нет',
  'Raqamingiz ekranda chiqqanda xonaga kiring': 'Заходите в кабинет, когда ваш номер появится на экране',
  "🔔 Qo'ng'iroq ovozi uchun ekranni bir marta bosing": '🔔 Нажмите на экран один раз, чтобы включить звонок',
  // Odatiy tish xizmatlari (doktor o'zi yozgan boshqa nomlar o'zgarmaydi)
  "Ko'rik": 'Осмотр', 'Tish olish': 'Удаление зуба', Plomba: 'Пломба', 'Kanal davolash': 'Лечение каналов', 'Tish tozalash': 'Чистка зубов', 'Tish oqartirish': 'Отбеливание',
  // Telegram bot
  "Faol navbatingiz yo'q. Olish uchun /start yuboring.": 'У вас нет активных талонов. Чтобы взять талон, отправьте /start.',
  "Xo'p. Navbat keyingi odamga o'tdi, siz navbat boshida turibsiz: kelishingiz bilan sizni chaqirishadi.": 'Хорошо. Очередь перешла следующему, вы остаётесь первым: как только придёте, вас вызовут.',
  'Navbat bekor qilindi.': 'Талон отменён.', "O'z raqamingizni pastdagi tugma orqali yuboring.": 'Отправьте свой номер кнопкой ниже.',
  'Sizni chaqirishyapti.': 'Вас вызывают.', 'Tish doktorini tanlang:': 'Выберите стоматолога:', 'Xizmatni tanlang:': 'Выберите услугу:',
  'Xizmatlarni belgilang, bir nechtasi mumkin. Keyin "Davom etish"ni bosing:': 'Отметьте услуги, можно несколько. Затем нажмите «Продолжить»:', 'Davom etish ➡️': 'Продолжить ➡️',
  'Xizmatni tanlang': 'Выберите услугу', 'Bir nechtasini belgilash mumkin': 'Можно отметить несколько',
  'Siz tanladingiz': 'Вы выбрали', 'Hali tanlanmagan': 'Пока не выбрано', Vaqt: 'Время', Narx: 'Цена', Kutayotgan: 'Ожидают', "hech kim yo'q": 'никого',
  'Telefon raqamingizni yuboring:': 'Отправьте номер телефона:', 'Raqamni yuborish': 'Отправить номер',
  "Vaqtingiz yaqinlashganda xabar beramiz. Holatni ko'rish: /holat": 'Сообщим, когда подойдёт очередь. Статус: /holat',
  'Til: ruscha.': 'Язык: русский. Сменить: /uz', "Urinishlar juda ko'p. Birozdan keyin qayta urinib ko'ring.": 'Слишком много попыток. Попробуйте чуть позже.',
  // Server xatolari
  'Bugungi qabul tugadi. Saytda boshqa kunga yozilishingiz mumkin.': 'Приём на сегодня окончен. На сайте можно записаться на другой день.',
  'Bugungi qabul tugadi. Boshqa kunni tanlang.': 'Приём на сегодня окончен. Выберите другой день.',
  'Bugun dam olish kuni. Boshqa kunni tanlang.': 'Сегодня выходной. Выберите другой день.',
  "Aql tishini olish": 'Удаление зуба мудрости', "Milk davolash": 'Лечение дёсен', "Bolalar tishini davolash": 'Лечение детских зубов', "Karonka qo'yish": 'Установка коронки', "Protez": 'Протез', "Breket qo'yish": 'Установка брекетов', "Implant qo'yish": 'Установка импланта', "Rentgen": 'Рентген',
  "Tish doktoriga navbatni uyingizdan turib olasiz. Klinikada uzoq kutib o'tirmaysiz: oldingizda necha kishi borligi telefoningizda ko'rinadi.":
    'Запишитесь к стоматологу не выходя из дома. Не нужно долго ждать в клинике: на телефоне видно, сколько человек перед вами.',
  'Telegram orqali navbat olish': 'Записаться через Telegram', Doktorlarimiz: 'Наши врачи', 'Har kuni ishlaydi': 'Работает каждый день', 'narxi kelishiladi': 'цена по договорённости',
  'Shu doktorga navbat olish': 'Записаться к этому врачу', "Ko'p beriladigan savollar": 'Частые вопросы',
  'Navbatim kelganini qanday bilaman?': 'Как я узнаю, что подошла моя очередь?',
  "Navbat olgan sahifangiz ochiq tursin: navbatingiz kelganda qo'ng'iroq chalinadi va yozuv chiqadi.": 'Держите страницу с талоном открытой: когда подойдёт очередь, прозвучит сигнал и появится сообщение.',
  "Kechiksam nima bo'ladi?": 'Что если я опоздаю?', "Chaqirilganda «Kechikaman» tugmasini bosing. Navbatingiz yo'qolmaydi: kelishingiz bilan sizni birinchi chaqirishadi.": 'Когда вас вызовут, нажмите «Я опоздаю». Очередь не пропадёт: как придёте, вас вызовут первым.',
  'Kela olmasam-chi?': 'А если не смогу прийти?', "Chiptangizdagi «Bekor qilish» tugmasini bosing. Joyingiz boshqa mijozga o'tadi.": 'Нажмите «Отменить» в талоне. Ваше место перейдёт другому.',
  "Narx o'zgarishi mumkinmi?": 'Может ли цена измениться?', "Ha. Aniq narxni doktor tishingizni ko'rgandan keyin aytadi.": 'Да. Точную цену врач назовёт после осмотра.',
  'Qaysi doktorga kelasiz?': 'К какому врачу придёте?', 'Doktor ustiga bosing': 'Нажмите на врача',
  'Nima qildirasiz?': 'Что нужно сделать?', "Keraklisini bosing, bir nechta bo'lsa ham bo'ladi": 'Нажмите нужное, можно несколько',
  'Tekshiring va navbat oling': 'Проверьте и возьмите талон', 'Avval xizmatni tanlang.': 'Сначала выберите услугу.',
  "Tugmani bossangiz ism, telefon va qachon kelishingiz so'raladi.": 'После нажатия спросим имя, телефон и когда вы придёте.',
  'Navbat olgandan keyin': 'Что будет дальше', 'Raqamingizni olasiz': 'Получите номер', 'Chipta raqamingiz shu sahifada chiqadi.': 'Номер талона появится на этой странице.',
  'Kutib turasiz': 'Ожидаете', "Oldingizda necha kishi qolgani ko'rinib turadi.": 'Видно, сколько человек перед вами.', 'Chaqirilganda kirasiz': 'Заходите, когда позовут',
  'Qachon kelasiz?': 'Когда придёте?', 'Navbatga hozir turasiz. Kelib, raqamingiz chaqirilganda kirasiz.': 'Встаёте в очередь сейчас. Приходите и заходите, когда вызовут ваш номер.',
  "Kun va soatni tanlang, o'sha vaqtda kelasiz. Joyingiz band qilinadi.": 'Выберите день и время и приходите к этому часу. Место будет за вами.',
  'boshqa kunga yozilish mumkin': 'можно записаться на другой день', 'bugungi qabul tugadi': 'приём на сегодня окончен', 'Ismingizni yozing.': 'Введите ваше имя.',
  'Doktorni tanlang': 'Выберите врача', 'Doktorni tanlang.': 'Выберите врача.', "Yuqoridagi ro'yxatdan": 'Из списка выше', 'Xodimlar uchun': 'Для сотрудников',
  "Internet aloqasi yo'q. Ulanishni tekshirib, qayta urinib ko'ring.": 'Нет интернета. Проверьте подключение и попробуйте снова.',
  "Baho allaqachon qo'yilgan. Rahmat!": 'Оценка уже поставлена. Спасибо!', "Baho faqat qabuldan keyin qo'yiladi.": 'Оценку можно поставить только после приёма.',
  'Bahoni 1 dan 5 gacha tanlang.': 'Выберите оценку от 1 до 5.', 'Bu navbat allaqachon yopilgan.': 'Этот талон уже закрыт.',
  "Bu navbatni endi bekor qilib bo'lmaydi.": 'Этот талон уже нельзя отменить.', 'Bu raqamga shu doktorga shu kunga navbat olingan.': 'На этот номер уже есть талон к этому врачу на этот день.',
  'Bugun dam olish kuni. Saytda boshqa kunga yozilishingiz mumkin.': 'Сегодня выходной. Можно записаться на другой день.',
  "Doktor topilmadi. Ro'yxatdan qayta tanlang.": 'Врач не найден. Выберите снова из списка.', 'Doktor topilmadi.': 'Врач не найден.',
  'Kelish vaqtini tanlang.': 'Выберите время прихода.', 'Kun va vaqtni tanlang.': 'Выберите день и время.',
  "Klinika xizmati vaqtincha to'xtatilgan.": 'Сервис клиники временно приостановлен.', 'Navbat topilmadi.': 'Талон не найден.',
  'Navbatingiz hozir chaqirilmagan.': 'Ваш талон сейчас не вызван.', 'Xizmatni tanlang.': 'Выберите услугу.',
  "Telefon raqamini to'liq yozing, masalan 90 123 45 67.": 'Введите полный номер телефона, например 90 123 45 67.',
  'Bu brauzerda bildirishnoma ishlamaydi.': 'В этом браузере уведомления не работают.',
};

const MONTHS = { yanvar: 'января', fevral: 'февраля', mart: 'марта', aprel: 'апреля', may: 'мая', iyun: 'июня', iyul: 'июля', avgust: 'августа', sentabr: 'сентября', oktabr: 'октября', noyabr: 'ноября', dekabr: 'декабря' };
const date = (s) => s.replace(/(\d{1,2})-(yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr)\b/g, (_, d, m) => `${d} ${MONTHS[m]}`);

const PATTERNS = [
  [/^Navbat raqami: (\d+)$/, (n) => `Номер талона: ${n}`],
  [/^Doktor: (.+)$/, (d) => `Врач: ${d}`],
  [/^Xizmat: (.+)$/, (s) => `Услуга: ${tr(s)}`],
  [/^Kelish vaqti: (.+)$/, (w) => `Время прихода: ${date(w)}`],
  [/^Oldingizda: (\d+) kishi$/, (n) => `Перед вами: ${n} чел.`],
  [/^Rahmat! Bahoyingiz: (\d) ⭐$/, (n) => `Спасибо! Ваша оценка: ${n} ⭐`],
  [/^(.+), navbatingiz keldi! (\d+)-navbat\. (.+) yoniga kiring\.$/, (n, k, d) => `${n}, ваша очередь! Талон ${k}. Проходите к врачу: ${d}.`],
  [/^(.+), navbatingiz keldi! (\d+)-navbat\. Kiring\.$/, (n, k) => `${n}, ваша очередь! Талон ${k}. Заходите.`],
  [/^(.+) qanday xizmat qildi\? Baho bering:$/, (d) => `Как вас обслужил(а) ${d}? Поставьте оценку:`],
  [/^Keyingi qabulingiz: (.+?)\. (.+)\. Vaqtidan oldin eslatamiz\.$/, (w, x) => `Следующий приём: ${date(w)}. ${x.split(', ').map(tr).join(', ')}. Мы напомним заранее.`],
  [/^(\d+)-navbat: vaqtingiz yaqin\. Oldingizda (\d+) kishi qoldi\.$/, (k, n) => `Талон ${k}: ваша очередь близко. Перед вами осталось: ${n}.`],
  [/^(\d+)-navbat: soat (.+) ga yozilgansiz\. Vaqtingiz yaqin\.$/, (k, s) => `Талон ${k}: вы записаны на ${s}. Время подходит.`],
  [/^(\d+) kishi kutmoqda$/, (n) => `Ждут: ${n}`],
  [/^(\d+) kishi$/, (n) => `${n} чел.`],
  [/^(\d+) ta tish doktori$/, (n) => `Стоматологов: ${n}`],
  [/^Taxminan (\d+) daqiqadan keyin chaqirishadi$/, (n) => `Вызовут примерно через ${n} мин`],
  [/^(.+), kiring, sizni chaqirishyapti\.$/, (n) => `${n}, заходите, вас вызывают.`],
  [/^([^,]+), (.+) yoniga kiring\.$/, (n, d) => `${n}, проходите к врачу: ${d}.`],
  [/^(.+) yoniga kiring\.?$/, (d) => `Проходите к врачу: ${d}`],
  [/^Keyingi qabullaringiz \((\d+) ta\):$/, (n) => `Ваши следующие приёмы (${n}):`],
  [/^(.+)\. Har biridan oldin eslatamiz\.$/, (x) => `${x.split(', ').map(tr).join(', ')}. Перед каждым мы напомним.`],
  [/^Eslatma: ertaga soat (\S+) da (.+) qabuliga yozilgansiz\.( Qarzingiz: (.+)\.)?$/, (t, doc, _q, debt) => `Напоминание: завтра в ${t} вы записаны к врачу ${doc}.${debt ? ` Ваш долг: ${debt}.` : ''}`],
  [/^Eslatma: (.+)da (.+) qarzingiz qolgan\.$/, (doc, debt) => `Напоминание: у вас остался долг ${debt} у врача ${doc}.`],
  [/^Keyingi qabulingiz: (.+)$/, (w) => `Следующий приём: ${date(w)}`],
  [/^Bahoyingiz: (\d) ⭐\. Rahmat!$/, (n) => `Ваша оценка: ${n} ⭐. Спасибо!`],
  [/^(.+) qanday xizmat qildi\?$/, (d) => `Как вас обслужил(а) ${d}?`],
  [/^(.+): (\d+) ta bo'sh vaqt bor\.$/, (d, n) => `${date(d)}: свободно ${n}`],
  [/^(.+): dam olish kuni\. Boshqa kunni tanlang\.$/, (d) => `${date(d)}: выходной. Выберите другой день.`],
  [/^(.+): bo'sh vaqt qolmadi\. Boshqa kunni tanlang\.$/, (d) => `${date(d)}: свободного времени нет. Выберите другой день.`],
  [/^Ish vaqti: (.+)$/, (x) => `Время работы: ${x}`],
  [/^Dam olish: (.+)$/, (x) => `Выходной: ${x.split(', ').map(tr).join(', ')}`],
  [/^Xizmatlar va narxlar \((\d+) ta\)$/, (n) => `Услуги и цены (${n})`],
  [/^Hamma xizmatlar \((\d+) ta\)$/, (n) => `Все услуги (${n})`],
  [/^✓ (.+)$/, (s) => `✓ ${tr(s)}`],
  [/^(\d+) ta xizmat$/, (n) => `Услуг: ${n}`],
  [/^(\d+) daqiqa$/, (n) => `${n} мин`],
  [/^(\d+) daq$/, (n) => `${n} мин`],
  [/^(.+) yozilmagan\.$/, (l) => `Не заполнено: ${tr(l)}`],
  [/^(\d+) daq · (.+)$/, (n, p) => `${n} мин · ${p}`],
  [/^(.+), (\d+) (daq|daqiqa)(, .+)?$/, (s, n, _u, p = '') => `${tr(s)}, ${n} мин${p}`],
  [/^(\d{1,2})-(yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr)(, .+)?$/, (d, mo, rest = '') => `${d} ${MONTHS[mo]}${rest}`],
];

export function tr(text) {
  if (text.includes('\n')) return text.split('\n').map(tr).join('\n');
  const s = text.trim();
  if (!s) return text;
  if (EXACT[s]) return text.replace(s, EXACT[s]);
  if (s.includes(' · ')) return text.replace(s, s.split(' · ').map(tr).join(' · '));
  for (const [re, fn] of PATTERNS) {
    const m = re.exec(s);
    if (m) return text.replace(s, fn(...m.slice(1)).replace(/ so'm/g, ' сум'));
  }
  // Bir nechta xizmat: "Plomba + Tish olish"
  if (s.includes(' + ')) return text.replace(s, s.split(' + ').map(tr).join(' + '));
  // Vergul bilan sanalgan ro'yxat: har bo'lagi alohida (ism va doktor nomlari o'zgarmaydi)
  if (s.includes(', ')) return text.replace(s, s.split(', ').map(tr).join(', '));
  return text.replace(/ so'm\b/g, ' сум');
}

// Chaqiruv ovozi uchun ruscha matn
export const calledRu = (t) => `${t.name}, ваша очередь! Талон ${t.number}. ${t.doctor ? `Проходите к врачу: ${t.doctor}.` : 'Заходите.'}`;

// Sahifaga qo'shilgan har bir matn va yorliqni tarjima qiladi (dialoglar, xabarlar ham)
export function translatePage(root, active) {
  const fix = (node) => {
    if (!active()) return;
    if (node.nodeType === 3) {
      if (node.parentElement?.closest('[data-no-tr]')) return;
      const t = tr(node.data);
      if (t !== node.data) node.data = t;
      return;
    }
    if (node.nodeType !== 1 || node.closest?.('[data-no-tr]')) return;
    for (const a of ['placeholder', 'aria-label', 'title']) {
      if (node.hasAttribute(a)) node.setAttribute(a, tr(node.getAttribute(a)));
    }
    node.childNodes.forEach(fix);
  };
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(fix))).observe(root, { childList: true, subtree: true });
}
