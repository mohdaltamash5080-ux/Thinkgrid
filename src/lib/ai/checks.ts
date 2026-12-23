const numbersIn = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => Number(n.replaceAll(",", "")));

/** Claims this product must never make, whoever writes them. */
const healthClaims =
  /\b(iq|i\.q\.|intelligen(ce|t)|brain age|cognitive (decline|health|ability|function|impairment)|dementia|alzheimer\S*|adhd|diagnos\w*|disorder|medical\w*|clinical\w*|doctor|therap\w*|treat(s|ment)?)\b/i;

/**
 * Checks text from a language model against the facts it was given. Every figure
 * it mentions has to appear in those facts, so it cannot make up a statistic.
 * Returns the problem, or null if the text can be shown.
 */
export function problemWith(text: string, facts: string, maxLength: number): string | null {
  if (text.trim().length < 20) return "too short";
  if (text.length > maxLength) return "too long";
  if (/[<>{}\\]|https?:|www\./i.test(text)) return "markup or a link";
  if (healthClaims.test(text)) return "a health or intelligence claim";
  const known = new Set(numbersIn(facts));
  const invented = numbersIn(text).find((n) => !known.has(n));
  return invented === undefined ? null : `a figure that isn't in the facts (${invented})`;
}
