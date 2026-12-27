// Numbers typed by the user, read the same way everywhere: Persian and Arabic digits, the Persian decimal
// and thousands marks, "1,5" as one and a half, and "1,000" or "1,234.50" with thousands separators.

/** Persian (۰-۹) and Arabic (٠-٩) digits as 0-9 */
export const latinDigits = (t: string) =>
  t.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));

/**
 * A typed number, or null when it isn't one ("12abc", "1.5.5", "").
 * A comma is a thousands separator when it groups digits in threes ("1,000", "12,500,000") or a dot
 * comes after it ("1,234.50"); otherwise it's the decimal mark ("1,5" = 1.5, "1.234,5" = 1234.5).
 */
export function number(text: string): number | null {
  let t = latinDigits(String(text)).trim().replace(/[٬\s\u00a0\u202f]/g, "").replace(/٫/g, ".");
  const hasComma = t.includes(","), hasDot = t.includes(".");
  if (hasComma && hasDot) {
    // The last of the two marks is the decimal one
    t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (hasComma) {
    t = /^[-+]?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, "") : t.replace(",", ".");
  }
  if (!/^[-+]?\d*\.?\d+$|^[-+]?\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Optional amount: blank is 0, otherwise a number >= 0 (null when it isn't one). */
export const amount = (text: string) => (String(text).trim() === "" ? 0 : ((n) => (n !== null && n >= 0 ? n : null))(number(text)));

/** Required whole number in [min, max]. */
export function whole(text: string, min = 1, max = Number.MAX_SAFE_INTEGER): number | null {
  const t = latinDigits(String(text)).trim();
  if (!/^[-+]?\d+$/.test(t)) return null;
  const n = parseInt(t, 10);
  return n >= min && n <= max ? n : null;
}
