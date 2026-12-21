// Gregorian <-> Jalali (port of the phone's util/Jalali.kt, the jalaali algorithm). Display only:
// dates are always stored as ISO Gregorian yyyy-MM-dd.

export interface JalaliDate {
  year: number;
  month: number; // 1 = Farvardin
  day: number;
}

const breaks = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];
export const monthNames = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

const div = (a: number, b: number) => Math.trunc(a / b);
const DAY = 86_400_000;
const epochDay = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const fromEpochDay = (n: number) => {
  const d = new Date(n * DAY);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};

function jalCal(jy: number) {
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jump = 0;
  for (let i = 1; i < breaks.length; i++) {
    const jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ += div(jump, 33) * 8 + div(jump % 33, 4);
    jp = jm;
  }
  let n = jy - jp;
  leapJ += div(n, 33) * 8 + div((n % 33) + 3, 4);
  if (jump % 33 === 4 && jump - n === 4) leapJ += 1;
  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = (((n + 1) % 33) - 1) % 4;
  if (leap === -1) leap = 4;
  return { leap, gy, march };
}

/** Jalali date -> ISO yyyy-MM-dd */
export function toGregorian(year: number, month: number, day: number): string {
  const cal = jalCal(year);
  const start = epochDay(cal.gy, 3, cal.march);
  const g = fromEpochDay(start + (month - 1) * 31 - div(month, 7) * (month - 7) + day - 1);
  return iso(g.y, g.m, g.d);
}

/** ISO yyyy-MM-dd -> Jalali */
export function fromGregorian(dateId: string): JalaliDate {
  const [y, m, d] = dateId.split("-").map(Number);
  const ed = epochDay(y, m, d);
  let jy = y - 621;
  const cal = jalCal(jy);
  let k = ed - epochDay(cal.gy, 3, cal.march);
  if (k >= 0) {
    if (k <= 185) return { year: jy, month: 1 + div(k, 31), day: (k % 31) + 1 };
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (cal.leap === 1) k += 1;
  }
  return { year: jy, month: 7 + div(k, 30), day: (k % 30) + 1 };
}

export function monthLength(year: number, month: number): number {
  if (month <= 6) return 31;
  if (month <= 11) return 30;
  const a = toGregorian(year + 1, 1, 1);
  const b = toGregorian(year, 12, 1);
  return Math.round((Date.parse(a) - Date.parse(b)) / DAY);
}

export const persianDigits = (text: string) => text.replace(/[0-9]/g, (c) => "۰۱۲۳۴۵۶۷۸۹"[+c]);

export const iso = (y: number, m: number, d: number) =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
