/**
 * @typedef {import('trigram-utils').TrigramTuple} TrigramTuple
 */

import assert from 'node:assert/strict'
import {describe, test} from 'node:test'
import {franc} from '../packages/franc/index.js'
import {vetoCyrillicByAlphabet} from '../packages/franc/cyrillic.js'

/* On short text franc's trigram vote mis-picks among the confusable Cyrillic
 * languages; the alphabet veto fixes it using letters they don't share. Cases
 * mirror real usage — short strings with an `only` whitelist of the confusable
 * set, one assertion each so a failure names the language that regressed. The
 * "stock franc → X" notes show what unpatched franc returns, proving the case
 * exercises the veto rather than the trigram vote. */
const only = ['rus', 'ukr', 'bul', 'srp', 'mkd', 'bel', 'eng']

describe('franc() — confusable Cyrillic on short text', () => {
  test('Russian: ы pins rus (stock franc → srp)', () => {
    assert.equal(franc('Мы нанимаем!', {only}), 'rus')
  })

  test('Russian: э pins rus (stock franc → bul)', () => {
    assert.equal(franc('Это очень важная тема', {only}), 'rus')
  })

  test('Ukrainian: і/є pin ukr (stock franc → bul)', () => {
    assert.equal(franc('Потрібен фахівець з аналітики', {only}), 'ukr')
  })

  test('Belarusian: ы+і together pin bel (stock franc → srp)', () => {
    assert.equal(franc('Мы прапануем цікавую вакансію', {only}), 'bel')
  })

  test('Belarusian: э+ы+і keep bel against the others', () => {
    assert.equal(franc('Патрэбны спецыяліст у нашу каманду', {only}), 'bel')
  })

  test('Serbian: ћ pins srp (stock franc → bul)', () => {
    assert.equal(franc('Срећно тражимо нове чланове тима', {only}), 'srp')
  })

  test('Serbian: ћ/ј/њ pin srp (stock franc → rus)', () => {
    assert.equal(
      franc('Отварамо ново радно место за кућног мајстора', {only}),
      'srp'
    )
  })

  test('Macedonian: ќ keeps mkd (and is not wrongly vetoed)', () => {
    assert.equal(franc('Ќе вработиме нов инженер во тимот', {only}), 'mkd')
  })

  test('Macedonian: ѕ keeps mkd (and is not wrongly vetoed)', () => {
    assert.equal(franc('Ова е одлична можност за ѕидар', {only}), 'mkd')
  })

  test('Bulgarian: no exclusive letter, veto must not touch it', () => {
    assert.equal(franc('Търсим софтуерен инженер за нашия екип', {only}), 'bul')
  })
})

/* The veto driven directly, to pin its ordering contract on branches the
 * end-to-end cases above can't reach (all-candidates-vetoed never happens on
 * real text). Tuples are [language, score], best-first (descending), matching
 * what `francAll` passes in. */

/**
 * Build a best-first distance list from language codes, descending scores.
 *
 * @param {...string} names
 * @return {Array<TrigramTuple>}
 */
const langs = (...names) => names.map((name, i) => [name, 1 - i * 0.1])

/**
 * @param {Array<TrigramTuple>} tuples
 * @return {Array<string>}
 */
const order = (tuples) => tuples.map((tuple) => tuple[0])

describe('vetoCyrillicByAlphabet()', () => {
  test('no Cyrillic letters: returned untouched', () => {
    const input = langs('rus', 'bul')
    assert.equal(vetoCyrillicByAlphabet('hello world', input), input)
  })

  test('no candidate has an alphabet: bail without scanning letters', () => {
    /* Kaz/tat are Cyrillic but outside the confusable set — nothing to veto. */
    const input = langs('kaz', 'tat')
    assert.equal(vetoCyrillicByAlphabet('Сәлем әлем', input), input)
  })

  test('none vetoed: shared letters keep the original order', () => {
    assert.deepEqual(
      order(vetoCyrillicByAlphabet('привет', langs('rus', 'bul'))),
      ['rus', 'bul']
    )
  })

  test('one vetoed: moved behind the kept candidate', () => {
    /* `ы` is in rus but not bul, so bul is vetoed and sinks below rus even
     * though it led the trigram vote. */
    assert.deepEqual(
      order(vetoCyrillicByAlphabet('ыыы', langs('bul', 'rus'))),
      ['rus', 'bul']
    )
  })

  test('all vetoed: best-first trigram order preserved (no inversion)', () => {
    /* `ѫ` belongs to none of the six alphabets, so every candidate is vetoed.
     * The old sign-flip + re-sort returned them reversed (worst guess first);
     * the partition must hand back the input order unchanged. */
    const input = langs('rus', 'bul', 'ukr')
    assert.deepEqual(order(vetoCyrillicByAlphabet('ѫѫѫ', input)), [
      'rus',
      'bul',
      'ukr'
    ])
  })

  test('alphabet-less candidate is never vetoed, outranks a vetoed one', () => {
    /* `і` rules out rus; kaz has no alphabet so it survives and moves ahead. */
    assert.deepEqual(
      order(vetoCyrillicByAlphabet('ііі', langs('rus', 'kaz'))),
      ['kaz', 'rus']
    )
  })
})
