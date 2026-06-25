/**
 * @typedef {import('trigram-utils').TrigramTuple} TrigramTuple
 */

/* Trigrams alone can't separate Cyrillic languages that share a script (Russian/
 * Bulgarian/Ukrainian/Belarusian/Serbian/Macedonian), so franc mis-picks among
 * them on short text. A letter outside a language's alphabet is strong evidence
 * the trigram model ignores — the veto below uses it to demote ruled-out
 * candidates. Only the confusable Slavic languages are listed; others fall back
 * to pure trigram scoring. Sets are lowercase (input is lower-cased to match);
 * keep them COMPLETE — a missing legitimate letter wrongly vetoes the language. */

/** @type {Record<string, string>} */
const alphabets = {
  rus: 'абвгдежзийклмнопрстуфхцчшщъыьэюяё',
  bul: 'абвгдежзийклмнопрстуфхцчшщъьюя',
  ukr: 'абвгдеєжзиіїйклмнопрстуфхцчшщьюяґ',
  bel: 'абвгдеёжзійклмнопрстуўфхцчшыьэюя',
  srp: 'абвгдђежзијклљмнњопрстћуфхцчџш',
  mkd: 'абвгдѓежзѕијклљмнњопрстќуфхцчџш'
}

/** @type {Record<string, Set<string>>} */
const alphabetSets = {}

const own = {}.hasOwnProperty

/** @type {string} */
let language

for (language in alphabets) {
  if (own.call(alphabets, language)) {
    alphabetSets[language] = new Set(alphabets[language])
  }
}

/* Share of letters that must be outside an alphabet to veto it. A small floor so
 * one stray letter (a quoted word, a typo) can't flip a language; native text
 * has 0 outside letters, so any genuine foreign letter clears it. */
const VETO_SHARE = 0.02

const cyrillicLetters = /\p{Script=Cyrillic}/gu

/**
 * Demote Cyrillic candidates whose alphabet rules out the input's letters: the
 * input arrives best-first, so we keep that order and move every vetoed language
 * after every non-vetoed one, each group still best-first. Scores are left
 * untouched (no negative leaks into the public ranking), and languages without a
 * known alphabet are never vetoed. If every candidate is vetoed the original
 * best-first trigram order is returned unchanged — the veto can only break ties,
 * never invert the trigram vote it has no evidence to overrule.
 *
 * @param {string} value
 *   The value being classified.
 * @param {Array<TrigramTuple>} distances
 *   Normalized language—distance tuples, sorted best-first.
 * @return {Array<TrigramTuple>}
 *   The tuples with vetoed languages moved to the back, order otherwise kept.
 */
export function vetoCyrillicByAlphabet(value, distances) {
  /* Bail before any per-character work unless a candidate actually has an
   * alphabet to veto against — Cyrillic languages outside the confusable set
   * (Kazakh, Tatar, Mongolian, …) can never be vetoed, so the counting below is
   * pure waste for them. Breaks at the first confusable language, so the common
   * case (the Slavic six are present) pays only a few iterations. */
  let index = -1
  let hasAlphabet = false
  while (++index < distances.length) {
    if (alphabetSets[distances[index][0]]) {
      hasAlphabet = true
      break
    }
  }

  if (!hasAlphabet) return distances

  const letters = value.match(cyrillicLetters)
  if (!letters) return distances

  /* Count raw chars, then lower-case only the distinct ones (≤ ~40, not every
   * letter up to MAX_LENGTH) — per-key lower-casing is ~2x faster per call. */
  /** @type {Map<string, number>} */
  const freq = new Map()
  index = -1
  while (++index < letters.length) {
    freq.set(letters[index], (freq.get(letters[index]) || 0) + 1)
  }

  /** @type {Array<[string, number]>} distinct lower-cased letter — count */
  const distinct = []
  for (const [letter, count] of freq) {
    distinct.push([letter.toLowerCase(), count])
  }

  const threshold = letters.length * VETO_SHARE // Multiply once, not per language

  /* Partition into kept/vetoed in a single pass; both stay best-first because
   * `distances` already is. O(n) — no re-sort, and the relative trigram order
   * inside each group is preserved (a sign-flip + sort would reverse it). */
  /** @type {Array<TrigramTuple>} */
  const kept = []
  /** @type {Array<TrigramTuple>} */
  const vetoed = []
  index = -1

  while (++index < distances.length) {
    const tuple = distances[index]
    const alphabet = alphabetSets[tuple[0]]
    let outside = 0

    if (alphabet) {
      let i = -1
      while (++i < distinct.length) {
        if (!alphabet.has(distinct[i][0])) {
          outside += distinct[i][1]
          if (outside >= threshold) break // Vetoed; stop counting
        }
      }
    }

    if (outside >= threshold) {
      vetoed.push(tuple)
    } else {
      kept.push(tuple)
    }
  }

  /* All vetoed (no positive evidence to rank on) or none vetoed: keep the
   * original best-first order rather than surfacing the worst trigram guess. */
  return vetoed.length === 0 || kept.length === 0
    ? distances
    : kept.concat(vetoed)
}
