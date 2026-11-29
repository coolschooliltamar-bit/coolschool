// Gemini sometimes slips a letter from another script into a Hebrew word ("יوف", "בזن", "لדנה").
// FOREIGN finds letters of scripts that never belong in an Aluma answer (Latin, Hebrew, digits, punctuation,
// ₪ and emoji are fine). fixForeign() repairs them inside Hebrew words: an Arabic letter becomes the Hebrew
// letter that sounds the same (final form at the end of a word); other stray letters are dropped.
export const FOREIGN = /[Ͱ-ϿЀ-ӿ؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿ऀ-ॿ฀-๿぀-ヿ一-鿿가-힯]/;
const AR = { 'ا': 'א', 'أ': 'א', 'إ': 'א', 'آ': 'א', 'ب': 'ב', 'ت': 'ת', 'ث': 'ת', 'ج': 'ג', 'ح': 'ח', 'خ': 'ח', 'د': 'ד', 'ذ': 'ד', 'ر': 'ר', 'ز': 'ז', 'س': 'ס', 'ش': 'ש',
  'ص': 'צ', 'ض': 'צ', 'ط': 'ט', 'ظ': 'ט', 'ع': 'ע', 'غ': 'ג', 'ف': 'פ', 'ق': 'ק', 'ك': 'כ', 'ل': 'ל', 'م': 'מ', 'ن': 'נ', 'ه': 'ה', 'ة': 'ה', 'و': 'ו', 'ي': 'י', 'ى': 'י', 'ئ': 'י', 'ؤ': 'ו', 'ء': '' };
const FINAL = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
const HEB = /[א-ת]/;
export function fixForeign(text) {
  if (!text || !FOREIGN.test(text)) return text;
  return text.replace(/\S+/g, word => {
    if (!FOREIGN.test(word)) return word;
    if (!HEB.test(word)) return word.replace(new RegExp(FOREIGN.source, 'g'), '');      // a foreign word on its own: drop its letters
    const chars = [...word];
    const out = chars.map((ch, i) => {
      if (!FOREIGN.test(ch)) return ch;
      const h = AR[ch]; if (h === undefined) return '';
      const atEnd = !chars.slice(i + 1).some(c => HEB.test(c) || AR[c] !== undefined);
      return atEnd && FINAL[h] ? FINAL[h] : h;
    });
    return out.join('');
  });
}
