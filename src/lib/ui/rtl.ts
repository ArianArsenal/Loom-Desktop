// Whether text reads right to left (Persian, Arabic, Hebrew): its first letter decides, as dir="auto"
// does, so a whole row (icon, text, tick) can be mirrored to keep them together.
export const isRtl = (text: string) => /^[^\p{L}]*[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(text ?? "");
