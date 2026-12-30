// Was beim Fechten gesprochen wird und in welcher Datei die Aufnahme liegt.
// Nur Texte und Namen, kein Browser: Auch tools/stimmen_erzeugen.mts und die Tests lesen das hier.
// Wer einen Text ändert, muss seine Aufnahme neu erzeugen (npx tsx tools/stimmen_erzeugen.mts).

import { FOE_VOICES, type FoeVoice } from '../../shared/protocol.ts';

/** Die beiden Stimmen der Spieler. Sie heißen wie ihre Figuren. */
export const CAPTAIN_VOICES = ['kapitaen', 'kapitaenin'] as const;
export type CaptainVoice = (typeof CAPTAIN_VOICES)[number];
export type Voice = FoeVoice | CaptainVoice;

/** Ordner unter client/public/assets. */
export const VOICE_DIR = 'stimmen';

/** Was der Gegner ruft, wenn er getroffen hat oder getroffen wurde. */
export const FOE_WINS = ['Ha! Das reimt sich nicht!', 'Haha! War das alles?', 'Pah! Da lachen ja die Möwen!'];
export const FOE_HIT = ['Autsch! Der saß!', 'Uff! Frechheit!', 'Aua! Na warte!', 'Oje, mein schöner Hut!'];

/**
 * Selbst gedichtete Sprüche haben keine Aufnahme. Dann ruft die Stimme eine Floskel (Idee des
 * Projektinhabers), und der Spruch steht zum Lesen in der Sprechblase.
 */
export const OWN_INTRO: Record<Voice, string[]> = {
  kaufmann: ['Hör mal gut zu!', 'Das wollte ich schon immer mal sagen!', 'Ich habe da ein Angebot für dich!'],
  rotbart: ['Jetzt pass mal auf!', 'Hör mal zu, du Landratte!', 'Den hier kennst du noch nicht!'],
  offizier: ['Achtung, jetzt komme ich!', 'Stillgestanden und zugehört!', 'Hör gut zu, ich sage es nur einmal!'],
  admiral: ['Man höre und staune!', 'Ich bitte um Ruhe an Deck!', 'Lausche meinen edlen Worten!'],
  blackbeard: ['Spitz die Ohren, du Krümel!', 'Hör zu, wenn Blackbeard spricht!', 'Jetzt kommt ein ganz frecher Spruch!'],
  kapitaen: ['Darauf habe ich gewartet!', 'Pass auf, jetzt komme ich!', 'Und ich sage dir das hier!'],
  kapitaenin: ['Darauf habe ich gewartet!', 'Pass auf, jetzt komme ich!', 'Und ich sage dir das hier!'],
};

export const tauntFile = (voice: FoeVoice, id: string): string => `${VOICE_DIR}/${voice}/spruch_${id}`;
export const answerFile = (voice: CaptainVoice, id: string): string => `${VOICE_DIR}/${voice}/antwort_${id}`;
export const reactionFile = (voice: FoeVoice, kind: 'lacht' | 'getroffen', index: number): string => `${VOICE_DIR}/${voice}/${kind}_${index + 1}`;
export const introFile = (voice: Voice, index: number): string => `${VOICE_DIR}/${voice}/floskel_${index + 1}`;

/** Runde für Runde der nächste Eintrag, dann wieder von vorn. */
export function turn<T>(list: readonly T[], round: number): number {
  return list.length > 0 ? round % list.length : 0;
}

export interface Recording {
  /** Pfad unter client/public/assets, ohne Endung. */
  file: string;
  voice: Voice;
  text: string;
}

/** Alle Aufnahmen, die es geben muss. */
export function recordings(foes: { voice: FoeVoice; levels: number[] }[], sayings: { id: string; level: number; taunt: string; answer: string }[]): Recording[] {
  const all: Recording[] = [];
  for (const voice of FOE_VOICES) {
    const levels = new Set(foes.filter((foe) => foe.voice === voice).flatMap((foe) => foe.levels));
    for (const one of sayings) if (levels.has(one.level)) all.push({ file: tauntFile(voice, one.id), voice, text: one.taunt });
    FOE_WINS.forEach((text, i) => all.push({ file: reactionFile(voice, 'lacht', i), voice, text }));
    FOE_HIT.forEach((text, i) => all.push({ file: reactionFile(voice, 'getroffen', i), voice, text }));
  }
  for (const voice of CAPTAIN_VOICES) for (const one of sayings) all.push({ file: answerFile(voice, one.id), voice, text: one.answer });
  for (const voice of [...FOE_VOICES, ...CAPTAIN_VOICES]) OWN_INTRO[voice].forEach((text, i) => all.push({ file: introFile(voice, i), voice, text }));
  return all;
}
