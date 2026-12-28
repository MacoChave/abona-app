const ACCENT_CLASSES: Record<string, string> = {
  a: "[aáàäâã]",
  e: "[eéèëê]",
  i: "[iíìïî]",
  o: "[oóòöôõ]",
  u: "[uúùüû]",
  n: "[nñ]",
};

/** Expresión literal, sin distinguir mayúsculas ni tildes: "jose" encuentra "José". */
export function toSearchRegex(term: string): RegExp {
  const pattern: string = Array.from(term.toLowerCase())
    .map((char: string): string => {
      const base: string = char.normalize("NFD").charAt(0);
      return ACCENT_CLASSES[base] ?? char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("");
  return new RegExp(pattern, "i");
}
