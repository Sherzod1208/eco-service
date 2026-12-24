export type Lang = "uz" | "ru";

const MONTHS = {
  uz: ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
};
const MONTHS_NOM = {
  uz: ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"],
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
};
const DAYS = {
  uz: ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"],
  ru: ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"],
};

/** "19-dekabr, Juma" / "19 декабря, Пятница" for a YYYY-MM-DD date. */
export function dayLabel(iso: string, lang: Lang) {
  const d = new Date(iso + "T12:00:00Z");
  const day = d.getUTCDate();
  const m = MONTHS[lang][d.getUTCMonth()];
  return `${lang === "uz" ? `${day}-${m}` : `${day} ${m}`}, ${DAYS[lang][d.getUTCDay()]}`;
}
export function shortDate(iso: string | null | undefined, lang: Lang) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso);
  const m = MONTHS[lang][d.getUTCMonth()];
  return lang === "uz" ? `${d.getUTCDate()}-${m.slice(0, 3)}` : `${d.getUTCDate()} ${m.slice(0, 3)}`;
}
export const monthName = (iso: string, lang: Lang) => MONTHS_NOM[lang][Number(iso.slice(5, 7)) - 1];

export const T = {
  uz: {
    close: "Yopish", back: "Orqaga", loading: "Yuklanmoqda…", retry: "Qayta urinish",
    outside: "Bu sahifa Telegram bot ichida ochiladi.", error: "Xatolik yuz berdi",
    heroBadge: "Har kuni 22:00 dan", heroTitle: "Chiqindini eshigingizdan olib ketamiz",
    heroText: "Paketni kechqurun eshik oldiga qo‘ying — xodimimiz olib ketadi va rasm bilan tasdiqlaydi.",
    feat: ["📸 Har xizmat rasm bilan tasdiqlanadi", "📅 Oylik abonement, kunlik xizmat", "💳 Payme / Click orqali to‘lov"],
    sharePhone: "📱 Telefon raqamni ulashish", shareWait: "Raqam tekshirilmoqda…", openBot: "Botda ro‘yxatdan o‘tish",
    whereLive: "Qayerda yashaysiz?", chooseComplex: "Turar-joy majmuasini tanlang", search: "Majmua nomini qidiring",
    building: "Uy", entrance: "Pod’yezd", floor: "Qavat", apartment: "Xonadon", next: "Davom etish",
    noComplex: "Majmuangiz yo‘qmi?", leaveRequest: "Ariza qoldiring", leadAsk: "Manzilingizni yozing (tuman, ko‘cha, uy)",
    leadOk: "Rahmat! Menejerimiz siz bilan bog‘lanadi.", send: "Yuborish",
    search2: "Majmua yoki manzilni yozing", notListed: "Ro‘yxatda yo‘qmi? Manzilingizni o‘zingiz kiriting",
    notListedSub: "Bir marta to‘ldiring — uyingiz tizimga o‘zi qo‘shiladi va darhol tarif tanlaysiz.", district: "Tuman", addrPlaceholder: "Masalan: Yunusobod-19 yoki Amir Temur ko‘chasi",
    addrLabel: "Majmua, mavze yoki ko‘cha", house: "Uy raqami", myLocation: "📍 Joylashuvimni yuborish",
    locationOk: "Joylashuv olindi", locationFail: "Joylashuvni olib bo‘lmadi. Sozlamalarda ruxsat bering yoki manzilni yozing.",
    locating: "Joylashuv aniqlanmoqda…", sendRequest: "Arizani yuborish",
    leadDoneTitle: "Ariza qabul qilindi ✅", leadDoneText: "Menejerimiz uyingizni tizimga qo‘shib, siz bilan bog‘lanadi. Shundan keyin shu yerda tarif tanlab, to‘lov qilasiz.",
    otherAddress: "Boshqa manzil kiritish",
    chooseTariff: "Tarifni tanlang", popular: "Ommabop", perPeriod: (d: number) => `${d} kun`,
    bags: (n: number, kg: number) => `${n} paketgacha, ${kg} kg`,
    tariffType: { one_time: "Bir martalik", every_other_day: "Har 2 kunda", daily: "Har kuni 22:00 dan", premium: "Har kuni, kengaytirilgan", individual: "Individual" } as Record<string, string>,
    perks: ["Rasm bilan tasdiqlash", "Telegram orqali bildirishnoma", "Shikoyatga 24 soatda javob"],
    terms: "Xizmat shartlari bilan tanishdim va roziman", termsTitle: "Xizmat shartlari", toPay: "To‘lovga o‘tish",
    amount: "To‘lanadigan summa", step1: "1. Shu rekvizitga o‘tkazing", step2: "2. Chek rasmini yuklang",
    card: "Karta raqami", account: "Hisob raqami", copy: "Nusxa", copied: "Nusxalandi", openPayApp: "Ilovani ochish",
    noRequisites: "To‘lov rekvizitlari hali kiritilmagan. Yordam uchun operatorga yozing.",
    upload: "Skrinshot yoki rasm", uploadHint: "JPG, PNG yoki PDF · 10 MB gacha", change: "Boshqa fayl",
    sendReceipt: "Chekni yuborish", sending: "Yuborilmoqda…", reviewHint: "⏱ Moliya bo‘limi chekni tekshirib tasdiqlaydi",
    receiptOk: "Chek qabul qilindi! Tasdiqlangach abonement avtomatik yoqiladi.", receiptDup: "Diqqat: bu chek avval yuborilgan. Moliya bo‘limi tekshiradi.",
    hello: "Assalomu alaykum,", daysLeft: "kun qoldi",
    status: { active: "Faol", pending_payment: "To‘lov kutilmoqda", expired: "Muddati tugagan", paused: "To‘xtatilgan", cancelled: "Bekor qilingan" } as Record<string, string>,
    noSub: "Abonement yo‘q", tonight: "Bugun kechqurun", tonightHint: "Paketni 22:00 gacha eshik oldiga qo‘ying",
    task: { pending: "Kutilmoqda", done: "Olib ketildi", not_placed: "Paket qo‘yilmagan", problem: "Muammo", blocked: "Kirib bo‘lmadi" } as Record<string, string>,
    noTaskToday: "Bugun xizmat yo‘q", extend: "Uzaytirish", help: "Yordam", complaint: "Shikoyat",
    lastService: "Oxirgi xizmat", worker: "Xodim", qrOk: "Rasm va joylashuv bilan tasdiqlangan",
    pendingPay: "To‘lov tekshiruvda", pendingPayHint: "Moliya bo‘limi chekni ko‘rib chiqmoqda",
    needReceipt: "Chek yuklanmagan", needReceiptHint: "To‘lovni tasdiqlash uchun chekni yuboring", uploadNow: "Yuklash",
    tabs: { home: "Asosiy", history: "Tarix", payments: "To‘lovlar", profile: "Profil" },
    services: "Xizmatlar", done: "Bajarildi", missed: "Qo‘yilmagan", quality: "Sifat", noHistory: "Hali xizmatlar yo‘q",
    pay: { pending: "Tekshiruvda", approved: "Tasdiqlangan", rejected: "Rad etilgan" } as Record<string, string>,
    method: { payme_transfer: "Payme", click_transfer: "Click", bank_transfer: "Bank o‘tkazmasi" } as Record<string, string>,
    noPayments: "Hali to‘lovlar yo‘q", newPayment: "Yangi to‘lov",
    addresses: "Manzillarim", addAddress: "Manzil qo‘shish", language: "Til", support: "Qo‘llab-quvvatlash",
    complaintTitle: "Shikoyat yoki taklif", complaintAsk: "Nima bo‘ldi? Batafsil yozing", complaintOk: "Shikoyatingiz qabul qilindi. Tez orada javob beramiz.",
    cat: { missed_pickup: "Olib ketilmadi", quality: "Sifat", worker_behavior: "Xodim", payment: "To‘lov", other: "Boshqa" } as Record<string, string>,
    aptShort: (c: string, b: string, n: string) => `${c}, ${b}-uy, ${n}-xonadon`,
  },
  ru: {
    close: "Закрыть", back: "Назад", loading: "Загрузка…", retry: "Повторить",
    outside: "Эта страница открывается внутри Telegram-бота.", error: "Произошла ошибка",
    heroBadge: "Каждый день с 22:00", heroTitle: "Заберём мусор от вашей двери",
    heroText: "Вечером оставьте пакет у двери — сотрудник заберёт его и подтвердит фото.",
    feat: ["📸 Каждая услуга подтверждается фото", "📅 Месячный абонемент, ежедневно", "💳 Оплата через Payme / Click"],
    sharePhone: "📱 Поделиться номером", shareWait: "Проверяем номер…", openBot: "Регистрация в боте",
    whereLive: "Где вы живёте?", chooseComplex: "Выберите жилой комплекс", search: "Поиск комплекса",
    building: "Дом", entrance: "Подъезд", floor: "Этаж", apartment: "Квартира", next: "Продолжить",
    noComplex: "Нет вашего комплекса?", leaveRequest: "Оставить заявку", leadAsk: "Напишите адрес (район, улица, дом)",
    leadOk: "Спасибо! Менеджер свяжется с вами.", send: "Отправить",
    search2: "Введите комплекс или адрес", notListed: "Нет в списке? Введите адрес сами",
    notListedSub: "Заполните один раз — дом добавится в систему автоматически, и вы сразу выберете тариф.", district: "Район", addrPlaceholder: "Например: Юнусабад-19 или ул. Амира Темура",
    addrLabel: "Комплекс, квартал или улица", house: "Номер дома", myLocation: "📍 Отправить геолокацию",
    locationOk: "Геолокация получена", locationFail: "Не удалось получить геолокацию. Разрешите доступ или напишите адрес.",
    locating: "Определяем местоположение…", sendRequest: "Отправить заявку",
    leadDoneTitle: "Заявка принята ✅", leadDoneText: "Менеджер добавит ваш дом в систему и свяжется с вами. После этого здесь можно выбрать тариф и оплатить.",
    otherAddress: "Ввести другой адрес",
    chooseTariff: "Выберите тариф", popular: "Популярный", perPeriod: (d: number) => `${d} дней`,
    bags: (n: number, kg: number) => `до ${n} пакетов, ${kg} кг`,
    tariffType: { one_time: "Разовый", every_other_day: "Через день", daily: "Каждый день с 22:00", premium: "Каждый день, расширенный", individual: "Индивидуальный" } as Record<string, string>,
    perks: ["Подтверждение фото", "Уведомления в Telegram", "Ответ на жалобу за 24 часа"],
    terms: "Я ознакомлен(а) с условиями услуги и согласен(на)", termsTitle: "Условия услуги", toPay: "Перейти к оплате",
    amount: "Сумма к оплате", step1: "1. Переведите по реквизитам", step2: "2. Загрузите чек",
    card: "Номер карты", account: "Расчётный счёт", copy: "Копировать", copied: "Скопировано", openPayApp: "Открыть приложение",
    noRequisites: "Реквизиты ещё не заполнены. Напишите оператору.",
    upload: "Скриншот или фото", uploadHint: "JPG, PNG или PDF · до 10 МБ", change: "Другой файл",
    sendReceipt: "Отправить чек", sending: "Отправляем…", reviewHint: "⏱ Финансовый отдел проверит и подтвердит чек",
    receiptOk: "Чек принят! После подтверждения абонемент включится автоматически.", receiptDup: "Внимание: этот чек уже отправлялся. Финансовый отдел проверит.",
    hello: "Здравствуйте,", daysLeft: "дн. осталось",
    status: { active: "Активен", pending_payment: "Ожидает оплаты", expired: "Истёк", paused: "Приостановлен", cancelled: "Отменён" } as Record<string, string>,
    noSub: "Нет абонемента", tonight: "Сегодня вечером", tonightHint: "Оставьте пакет у двери до 22:00",
    task: { pending: "Ожидается", done: "Забрали", not_placed: "Пакета не было", problem: "Проблема", blocked: "Нет доступа" } as Record<string, string>,
    noTaskToday: "Сегодня услуги нет", extend: "Продлить", help: "Помощь", complaint: "Жалоба",
    lastService: "Последняя услуга", worker: "Сотрудник", qrOk: "Подтверждено фото и геолокацией",
    pendingPay: "Платёж на проверке", pendingPayHint: "Финансовый отдел проверяет чек",
    needReceipt: "Чек не загружен", needReceiptHint: "Отправьте чек, чтобы подтвердить оплату", uploadNow: "Загрузить",
    tabs: { home: "Главная", history: "История", payments: "Платежи", profile: "Профиль" },
    services: "Услуги", done: "Выполнено", missed: "Не выставлен", quality: "Качество", noHistory: "Услуг пока нет",
    pay: { pending: "На проверке", approved: "Подтверждён", rejected: "Отклонён" } as Record<string, string>,
    method: { payme_transfer: "Payme", click_transfer: "Click", bank_transfer: "Банковский перевод" } as Record<string, string>,
    noPayments: "Платежей пока нет", newPayment: "Новый платёж",
    addresses: "Мои адреса", addAddress: "Добавить адрес", language: "Язык", support: "Поддержка",
    complaintTitle: "Жалоба или предложение", complaintAsk: "Что случилось? Опишите подробно", complaintOk: "Жалоба принята. Скоро ответим.",
    cat: { missed_pickup: "Не забрали", quality: "Качество", worker_behavior: "Сотрудник", payment: "Оплата", other: "Другое" } as Record<string, string>,
    aptShort: (c: string, b: string, n: string) => `${c}, дом ${b}, кв. ${n}`,
  },
};
export type Texts = (typeof T)["uz"];
