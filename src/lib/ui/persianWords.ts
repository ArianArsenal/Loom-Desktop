// Persian words for searching icons and emojis (their names are English): each maps to English words
// the names use. Arabic-keyboard ي/ك are read as ی/ک.
const WORDS: Record<string, string[]> = {
  کتاب: ["book"], آب: ["water", "droplet"], ورزش: ["sport", "dumbbell", "run"], باشگاه: ["dumbbell", "weight"], دویدن: ["run"], خواب: ["sleep", "bed", "moon"],
  غذا: ["food", "silverware"], آشپزی: ["chef", "cook", "pot"], قلب: ["heart"], ستاره: ["star"], خانه: ["home", "house"], کار: ["work", "briefcase"],
  پول: ["money", "cash", "dollar"], موسیقی: ["music"], آهنگ: ["music", "song"], فیلم: ["movie", "film"], عکس: ["photo", "camera", "image"], ماشین: ["car"],
  درس: ["school", "book", "study"], مدرسه: ["school"], دانشگاه: ["school", "university"], کد: ["code"], برنامه‌نویسی: ["code"], سفر: ["travel", "airplane"],
  هواپیما: ["airplane"], گل: ["flower"], درخت: ["tree"], قهوه: ["coffee"], چای: ["tea"], سلامت: ["health", "heart"], دارو: ["pill", "medicine"],
  قرص: ["pill"], خرید: ["cart", "shopping"], تقویم: ["calendar"], برنامه: ["calendar", "list"], یادداشت: ["note"], ایده: ["idea", "lightbulb"],
  هدف: ["target", "goal"], بازی: ["game", "controller"], گربه: ["cat"], سگ: ["dog"], خورشید: ["sun"], ماه: ["moon"], باران: ["rain"], برف: ["snow"],
  ساعت: ["clock", "time", "watch"], زمان: ["clock", "time"], تلفن: ["phone"], گوشی: ["phone", "cellphone"], ایمیل: ["email"], نامه: ["email", "mail"],
  پیام: ["message", "chat"], دوست: ["friend", "people", "account"], خانواده: ["family", "people"], عشق: ["love", "heart"], شاد: ["happy", "smile"],
  خنده: ["laugh", "smile"], غم: ["sad"], کامپیوتر: ["computer", "laptop"], لپتاپ: ["laptop"], لپ‌تاپ: ["laptop"], نقاشی: ["paint", "palette", "brush"],
  هنر: ["art", "palette"], نوشتن: ["pencil", "write"], قلم: ["pen", "pencil"], مداد: ["pencil"], پروژه: ["project", "folder"], پوشه: ["folder"],
  لیست: ["list"], کارها: ["checkbox", "list", "task"], تیک: ["check"], آتش: ["fire"], برق: ["flash", "lightning"], نور: ["light", "lightbulb"],
  دریا: ["sea", "wave", "beach"], کوه: ["mountain"], جنگل: ["forest", "tree"], دوچرخه: ["bike", "bicycle"], شنا: ["swim"], پیاده‌روی: ["walk"],
  یوگا: ["yoga"], مدیتیشن: ["meditation"], نماز: ["pray"], مسجد: ["mosque"], هدیه: ["gift"], تولد: ["cake", "birthday"], کیک: ["cake"],
  میوه: ["fruit", "apple"], سیب: ["apple"], نان: ["bread"], پیتزا: ["pizza"], بستنی: ["ice cream"], شیر: ["milk", "lion"], تخم‌مرغ: ["egg"],
  گوشت: ["meat"], مرغ: ["chicken"], ماهی: ["fish"], سبزی: ["vegetable", "leaf"], بیمارستان: ["hospital"], دکتر: ["doctor"], دندان: ["tooth"],
  چشم: ["eye"], مغز: ["brain"], زبان: ["language", "translate"], ترجمه: ["translate"], جهان: ["earth", "globe", "world"], نقشه: ["map"],
  قفل: ["lock"], کلید: ["key"], تنظیمات: ["cog", "settings"], ابزار: ["tools", "wrench"], خطر: ["alert", "warning"], سوال: ["question", "help"],
};
const fold = (w: string) => w.replace(/ي/g, "ی").replace(/ك/g, "ک");

/** English words to look for in place of a Persian word (the word itself when unknown). */
export function searchWords(word: string): string[] {
  const w = fold(word);
  return WORDS[w] ?? Object.entries(WORDS).find(([k]) => k.startsWith(w) && w.length >= 2)?.[1] ?? [w];
}
