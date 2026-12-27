// Die Flagge eines Kapitäns: Tuch, Muster, zweite Farbe, Zeichen und ob das Zeichen hell oder dunkel ist.
// Unterwegs und im Spielstand ist sie ein kurzer Text wie "rosa-glatt-weiss-herz-hell".
// Die Kennungen nie umbenennen: Sie stehen in den Spielständen. Gezeichnet wird in client/src/flagArt.ts.

export const FLAG_COLORS = ['rot', 'blau', 'gelb', 'gruen', 'schwarz', 'weiss', 'lila', 'rosa', 'tuerkis', 'orange'] as const;
export const FLAG_PATTERNS = ['glatt', 'halb', 'quer', 'streifen'] as const;
export const FLAG_SIGNS = ['totenkopf', 'saebel', 'knochen', 'pferd', 'anker', 'stern', 'windrose', 'herz', 'krone', 'mond', 'fisch', 'krake'] as const;
export const FLAG_INKS = ['hell', 'dunkel'] as const;

export type FlagColor = (typeof FLAG_COLORS)[number];
export type FlagPattern = (typeof FLAG_PATTERNS)[number];
export type FlagSign = (typeof FLAG_SIGNS)[number];
export type FlagInk = (typeof FLAG_INKS)[number];

export interface Flag {
  cloth: FlagColor;
  pattern: FlagPattern;
  /** Zweite Farbe des Musters. Bei "glatt" sieht man sie nicht. */
  second: FlagColor;
  sign: FlagSign;
  ink: FlagInk;
}

/** Die Flaggen, mit denen neue Kapitäne beginnen, passend zu ihrer Segelfarbe (look). */
const FIRST_FLAGS = ['rot-glatt-weiss-anker-hell', 'blau-glatt-weiss-pferd-hell', 'gelb-glatt-weiss-knochen-hell', 'gruen-glatt-weiss-saebel-hell'];

export function firstFlag(look: number): string {
  return FIRST_FLAGS[look % FIRST_FLAGS.length] ?? 'rot-glatt-weiss-anker-hell';
}

export function flagCode(flag: Flag): string {
  return [flag.cloth, flag.pattern, flag.second, flag.sign, flag.ink].join('-');
}

/** Liest eine Flagge. null heißt: So eine Flagge gibt es nicht. */
export function parseFlag(raw: unknown): Flag | null {
  if (typeof raw !== 'string' || raw.length > 60) return null;
  const parts = raw.split('-');
  if (parts.length !== 5) return null;
  const cloth = FLAG_COLORS.find((one) => one === parts[0]);
  const pattern = FLAG_PATTERNS.find((one) => one === parts[1]);
  const second = FLAG_COLORS.find((one) => one === parts[2]);
  const sign = FLAG_SIGNS.find((one) => one === parts[3]);
  const ink = FLAG_INKS.find((one) => one === parts[4]);
  return cloth && pattern && second && sign && ink ? { cloth, pattern, second, sign, ink } : null;
}
