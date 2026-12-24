const messages: Record<string, { uz: string; ru: string }> = {
  forbidden: { uz: "Ruxsat yo‘q", ru: "Нет доступа" },
  already_processed: { uz: "Bu yozuv allaqachon ko‘rib chiqilgan", ru: "Запись уже обработана" },
  duplicate_transaction: { uz: "Bu tranzaksiya raqami avval tasdiqlangan", ru: "Эта транзакция уже подтверждена" },
  transaction_ref_required: { uz: "Bank tranzaksiya raqamini kiriting (kamida 4 belgi)", ru: "Введите номер банковской транзакции" },
  receipt_missing: { uz: "Chek yuklanmagan", ru: "Чек не загружен" },
  reason_required: { uz: "Sababini yozing", ru: "Укажите причину" },
  not_found: { uz: "Topilmadi", ru: "Не найдено" },
  invalid_location: { uz: "Xaritadagi joy noto‘g‘ri", ru: "Неверная точка на карте" },
  actor_required: { uz: "Tizimga kirgan foydalanuvchi kerak", ru: "Требуется авторизация" },
  qr_mismatch: { uz: "QR-kod bu xonadonga tegishli emas!", ru: "QR-код не принадлежит этой квартире!" },
  photo_required: { uz: "Xizmat rasmini oling", ru: "Сделайте фото" },
  location_required: { uz: "Joylashuv (GPS) aniqlanmadi. Telefonda GPS ni yoqing", ru: "Не удалось определить местоположение. Включите GPS" },
  subscription_inactive: { uz: "Abonement faol emas — xizmat ko‘rsatib bo‘lmaydi", ru: "Абонемент не активен" },
  not_checked_in: { uz: "Avval “Ish boshlash” tugmasini bosing", ru: "Сначала нажмите «Начать смену»" },
  already_done: { uz: "Xizmat allaqachon bajarilgan", ru: "Уже выполнено" },
  problem_type_required: { uz: "Muammo turini tanlang", ru: "Выберите тип проблемы" },
  workload_limit_exceeded: { uz: "Xodim yuklama limitidan oshib ketadi", ru: "Превышен лимит нагрузки" },
  employee_not_found: { uz: "Xodim topilmadi yoki faol emas", ru: "Сотрудник не найден" },
  not_a_worker: { uz: "Bu xodim xizmat xodimi emas", ru: "Это не сотрудник службы" },
  not_a_manager: { uz: "Bu xodim operatsion menejer emas", ru: "Это не операционный менеджер" },
  pending_request_exists: { uz: "Sizda tekshiruvdagi to‘lov bor", ru: "У вас есть платёж на проверке" },
  not_a_member: { uz: "Bu xonadonga biriktirilmagansiz", ru: "Вы не привязаны к квартире" },
  not_editable: { uz: "Tasdiqlangan yozuvni o‘zgartirib bo‘lmaydi", ru: "Утверждённую запись нельзя менять" },
  not_approved: { uz: "Avval tasdiqlang", ru: "Сначала утвердите" },
  cannot_block_self: { uz: "O‘zingizni bloklay olmaysiz", ru: "Нельзя заблокировать себя" },
  invalid_apartment_number: { uz: "Xonadon raqami noto‘g‘ri", ru: "Неверный номер квартиры" },
  invalid_floor: { uz: "Qavat noto‘g‘ri", ru: "Неверный этаж" },
  entrance_not_found: { uz: "Pod’yezd topilmadi", ru: "Подъезд не найден" },
  district_required: { uz: "Tumanni tanlang", ru: "Выберите район" },
  complex_required: { uz: "Majmua yoki ko‘cha nomini yozing", ru: "Укажите комплекс или улицу" },
  invalid_house_number: { uz: "Uy raqami noto‘g‘ri (masalan: 15 yoki 15A)", ru: "Неверный номер дома (например: 15 или 15А)" },
  building_not_found: { uz: "Bino topilmadi", ru: "Дом не найден" },
  tariff_not_found: { uz: "Tarif topilmadi", ru: "Тариф не найден" },
  unauthorized: { uz: "Ilovani bot orqali qayta oching", ru: "Откройте приложение заново через бот" },
  not_registered: { uz: "Avval ro‘yxatdan o‘ting", ru: "Сначала зарегистрируйтесь" },
  invalid_contact: { uz: "O‘zingizning raqamingizni ulashing", ru: "Поделитесь своим номером" },
  phone_taken: { uz: "Bu raqam boshqa Telegram akkauntga bog‘langan", ru: "Этот номер привязан к другому аккаунту" },
  receipt_invalid: { uz: "Chek rasm (JPG, PNG) yoki PDF bo‘lishi kerak, 10 MB gacha", ru: "Чек: фото (JPG, PNG) или PDF до 10 МБ" },
  terms_required: { uz: "Xizmat shartlariga rozilik bering", ru: "Примите условия услуги" },
  text_required: { uz: "Matnni yozing", ru: "Напишите текст" },
  rate_limited: { uz: "Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring", ru: "Слишком много попыток" },
};

/** Turns a Postgres/Supabase error into a localized, user-safe message. */
export function errorMessage(err: unknown, lang: "uz" | "ru" = "uz"): string {
  const raw =
    typeof err === "string" ? err : (err as { message?: string } | null)?.message ?? "unknown";
  const code = Object.keys(messages).find((k) => raw === k || raw.includes(k));
  if (code) return messages[code][lang];
  if (raw.includes("duplicate key")) return lang === "ru" ? "Такая запись уже существует" : "Bunday yozuv allaqachon mavjud";
  if (raw.includes("violates row-level security") || raw.includes("permission denied"))
    return messages.forbidden[lang];
  return lang === "ru" ? "Ошибка. Попробуйте ещё раз" : "Xatolik yuz berdi. Qayta urinib ko‘ring";
}

export function errorCode(err: unknown): string | null {
  const raw = (err as { message?: string } | null)?.message ?? "";
  return Object.keys(messages).find((k) => raw === k || raw.includes(k)) ?? null;
}
