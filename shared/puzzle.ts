// Was Server und Client bei den Rätseln am Schatzort gleich rechnen müssen.

/** Richtungen im Labyrinth: oben, rechts, unten, links. Das Bit sagt, ob ein Feld dorthin offen ist. */
export const DIRECTIONS = [
  { dx: 0, dy: -1, bit: 1 },
  { dx: 1, dy: 0, bit: 2 },
  { dx: 0, dy: 1, bit: 4 },
  { dx: -1, dy: 0, bit: 8 },
] as const;

/** So weit lässt sich der Dietrich nach beiden Seiten drehen (Grad, 0 = senkrecht). */
export const PICK_RANGE = 80;

/** Wie hoch der Stift im Schloss gerade steht (0 bis 1), ms nachdem er zu hüpfen begonnen hat. */
export function pinHeight(ms: number, seconds: number): number {
  return (1 - Math.cos((2 * Math.PI * ms) / (seconds * 1000))) / 2;
}
