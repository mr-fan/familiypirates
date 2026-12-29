// Ein einfaches Ohr für deutsche Reime. Es vergleicht, wie die letzten Wörter zweier
// Sätze klingen: vom betonten Vokal bis zum Ende. So findet das Spiel falsche Antworten
// zu selbst gedichteten Sprüchen und fragt nach, wenn sich ein Spruch nicht reimt.
// Alles erkennt es nicht. Deshalb verbietet es nie etwas.

/** Endungen, die man kaum hört: Der Reim beginnt dann schon beim Vokal davor. */
const WEAK_ENDING = /(e|en|er|el|em|es|et|ern|eln|ert|elt|est|end)$/;
/** Eine Gruppe aus Vokalen klingt zusammen. "I" und "O" stehen für ei/ai und eu/äu, "A" für au. */
const VOWEL = 'aeiouIOA';

/** Schreibt ein Wort so, wie es klingt: gleiche Laute bekommen gleiche Buchstaben. */
function soundOf(word: string): string {
  return (
    word
      .normalize('NFC')
      .toLowerCase()
      .replace(/äu|eu/g, 'O')
      .replace(/[ea][iy]/g, 'I')
      .replace(/au/g, 'A')
      .replace(/ew$/, 'u')
      .replace(/qu/g, 'kw')
      .replace(/aa|ah(?![aeiouäöü])/g, 'a')
      .replace(/ee|eh(?![aeiouäöü])|äh(?![aeiouäöü])/g, 'e')
      .replace(/i[eh]h?(?![aeiouäöü])/g, 'i')
      .replace(/oo|oh(?![aeiouäöü])/g, 'o')
      .replace(/uh(?![aeiouäöü])/g, 'u')
      .replace(/öh(?![aeiouäöü])/g, 'ö')
      .replace(/üh(?![aeiouäöü])/g, 'ü')
      // Unreine Reime wie „Tier“ und „Tür“ oder „schön“ und „gehn“ zählen auch.
      .replace(/ä|ö/g, 'e')
      .replace(/ü|y/g, 'i')
      .replace(/ß/g, 's')
      .replace(/ph|v/g, 'f')
      .replace(/th|dt/g, 't')
      .replace(/tz/g, 'z')
      .replace(/ck/g, 'kk')
      .replace(/chs|x/g, 'ks')
      // Am Ende klingen b, d und g hart: „Bord“ reimt sich auf „fort“.
      .replace(/b(?=[st]*$)/, 'p')
      .replace(/d(?=s?$)/, 't')
      .replace(/g(?=[st]*$)/, 'k')
  );
}

/** Der Klang des Reims, z. B. "isch" für „Dein Hut riecht wie ein alter Fisch!“. Leer, wenn es kein Wort gibt. */
export function rhymeSound(text: string): string {
  const word = text.normalize('NFC').match(/\p{L}+/gu)?.at(-1);
  if (!word) return '';
  const sound = soundOf(word);
  const starts = [...sound].flatMap((letter, i) => (VOWEL.includes(letter) && !VOWEL.includes(sound[i - 1] ?? '-') ? [i] : []));
  const weak = starts.length > 1 && WEAK_ENDING.exec(sound);
  const start = (weak ? starts.filter((i) => i < weak.index).at(-1) : undefined) ?? starts.at(-1) ?? 0;
  // Doppelte Buchstaben hört man nicht: „Bett“ und „Brett“, „Wasser“ und „nasser“.
  return sound.slice(start).replace(/([a-z])\1+/g, '$1');
}

/** Reimen sich die letzten Wörter? */
export function rhymes(a: string, b: string): boolean {
  const sound = rhymeSound(a);
  return sound !== '' && sound === rhymeSound(b);
}

/** Klingt es so ähnlich, dass man es für einen Reim halten könnte? Strenger als `rhymes`: für falsche Antworten. */
export function soundsAlike(a: string, b: string): boolean {
  const rough = (text: string): string => rhymeSound(text).replace(/(?<=..)[nst]+$/, '');
  return rhymes(a, b) || rough(a) === rough(b);
}
