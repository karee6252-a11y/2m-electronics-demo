/**
 * فهرسة نصية بسيطة داخل المستند لدعم البحث السريع.
 * تُخزَّن الكلمات المفتاحية في مصفوفة `searchTerms` ويُبحث بها عبر `array-contains`.
 */

const ARABIC_DIACRITICS = /[\u0617-\u061A\u064B-\u0652\u0670\u0640]/g;
const SEPARATORS = /[\s\-_/\\.|,:;()+]+/g;

export function normalizeArabic(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (char) => String("٠١٢٣٤٥٦٧٨٩".indexOf(char)))
    .replace(/\s+/g, " ");
}

export function normalizePhone(input: string): string {
  return normalizeArabic(input).replace(/\D/g, "");
}

/** شكل مضغوط للكود/الهاتف بدون فواصل. */
function compactToken(input: string): string {
  return normalizeArabic(input).replace(SEPARATORS, "");
}

function phoneVariants(digits: string): string[] {
  if (digits.length < 3) return [];
  const out = new Set<string>([digits, digits.slice(-4)]);
  if (digits.length >= 7) out.add(digits.slice(-7));
  if (digits.length >= 10) out.add(digits.slice(-10));
  if (digits.startsWith("0") && digits.length >= 10) out.add(digits.slice(1));
  if (digits.startsWith("20") && digits.length >= 12) {
    out.add(digits.slice(2));
    out.add(`0${digits.slice(2)}`);
  }
  if (!digits.startsWith("0") && digits.length === 10) out.add(`0${digits}`);
  if (!digits.startsWith("20") && digits.length === 11 && digits.startsWith("0")) {
    out.add(`2${digits}`);
    out.add(`20${digits.slice(1)}`);
  }
  return Array.from(out);
}

/** يولّد بادئات الكلمة لدعم البحث الجزئي (بحد أقصى معقول لحجم المستند). */
function prefixesOf(word: string, min = 2, max = 12): string[] {
  const out: string[] = [];
  const limit = Math.min(word.length, max);
  for (let i = min; i <= limit; i += 1) out.push(word.slice(0, i));
  if (word.length === 1) out.push(word);
  return out;
}

function addWordTerms(terms: Set<string>, word: string, minPrefix = 2) {
  if (!word) return;
  terms.add(word);
  for (const prefix of prefixesOf(word, minPrefix)) terms.add(prefix);
}

export function buildSearchTerms(values: (string | undefined | null)[]): string[] {
  const terms = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const normalized = normalizeArabic(String(value));
    if (!normalized) continue;
    terms.add(normalized);

    for (const word of normalized.split(" ")) {
      addWordTerms(terms, word);
    }

    const compact = compactToken(normalized);
    if (compact && compact !== normalized) {
      addWordTerms(terms, compact);
    }

    const digits = normalized.replace(/\D/g, "");
    if (digits.length >= 3) {
      for (const variant of phoneVariants(digits)) {
        terms.add(variant);
        for (const prefix of prefixesOf(variant, 3, 15)) terms.add(prefix);
      }
    }
  }
  return Array.from(terms).slice(0, 400);
}

/**
 * مفتاح البحث المستخدم مع array-contains.
 * للأرقام (هاتف/كود رقمي) نستخدم الأرقام فقط حتى لو المستخدم كتب فواصل.
 */
export function searchKey(query: string): string {
  const normalized = normalizeArabic(query);
  if (!normalized) return "";
  const digits = normalized.replace(/\D/g, "");
  const letters = normalized.replace(/[\d\s\-_/\\.|,:;()+]+/g, "");
  // بحث هاتف/رقم: غالبية المحتوى أرقام
  if (digits.length >= 3 && digits.length >= letters.length) {
    return digits;
  }
  const compact = compactToken(normalized);
  return compact || normalized;
}
