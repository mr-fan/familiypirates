// Welches Bild zu welchem Schiff gehört.
// Die Brigg ist das Schiff aus dem Kenney Pirate Pack, Schaluppe, Fregatte
// und die besonderen Schiffe kommen aus dem Paket Piratenspiel-Assets.
// Schiffe, die unter der Flagge einer Nation fahren (die Patrouillen), haben
// eigene Bilder mit den Segeln ihrer Nation.
// Alle Bilder zeigen mit dem Bug nach unten.

import type { Nation, ShipInfo, ShipKind, ShipModel } from '../../shared/protocol.ts';

/** Phaser-Schlüssel der beiden Schiffsatlanten. */
export const KENNEY_SHIPS = 'ships';
export const EXTRA_SHIPS = 'schiffe';
export const NATION_SHIPS = 'nationen';

interface Color {
  /** Name in den Bildnamen des Zusatzpakets, z. B. "rot". */
  name: string;
  /** Nummer der Farbe im Kenney-Paket (1 Weiß, 2 Schwarz, 3 Rot, 4 Grün, 5 Blau, 6 Gelb). */
  kenney: number;
  /** Farbe für Punkte auf der Seekarte und in der Spielerliste. */
  color: number;
  /** Schriftfarbe für das Namensschild von Computerschiffen. */
  label: string;
}

/** Spieler fahren Rot, Blau, Gelb oder Grün (look vom Server). */
const PLAYER_COLORS: Color[] = [
  { name: 'rot', kenney: 3, color: 0xe2574c, label: '#ffffff' },
  { name: 'blau', kenney: 5, color: 0x5d8fc9, label: '#ffffff' },
  { name: 'gelb', kenney: 6, color: 0xf2b81f, label: '#ffffff' },
  { name: 'gruen', kenney: 4, color: 0x6fc144, label: '#ffffff' },
];
/**
 * Computerschiffe erkennt man an der Farbe: Piraten schwarz, alle anderen an
 * den Segeln ihrer Nation. Weiß und Grün gelten nur, wenn ein Schiff keine Nation hat.
 */
const NPC_COLORS: Record<Exclude<ShipKind, 'player'>, Color> = {
  merchant: { name: 'weiss', kenney: 1, color: 0xf7ecd4, label: '#f4ecd8' },
  pirate: { name: 'schwarz', kenney: 2, color: 0x3a4347, label: '#ffb3a8' },
  patrol: { name: 'gruen', kenney: 4, color: 0x6fc144, label: '#c9f5b0' },
};

/** Farben der Nationen wie in nationen.json des Zusatzpakets. */
const NATION_COLORS: Record<Nation, Color> = {
  england: { name: 'rot', kenney: 3, color: 0xd8483f, label: '#ffd9d4' },
  spanien: { name: 'gelb', kenney: 6, color: 0xffc72e, label: '#ffe9a8' },
  frankreich: { name: 'blau', kenney: 5, color: 0x3f6fc0, label: '#cfe0ff' },
  holland: { name: 'weiss', kenney: 1, color: 0xf58a2c, label: '#ffd9b3' },
};
/** Für diese Schiffsklassen gibt es Bilder je Nation. */
const NATION_MODELS = new Set(['schaluppe', 'brigg', 'fregatte', 'handelsschiff']);

/** Schadenszustände: heil, beschädigt, stark beschädigt, Wrack. */
const STATES = ['', '_beschaedigt', '_stark_beschaedigt', '_wrack'];
export const WRECK = 3;

export function colorOf(info: ShipInfo): Color {
  if (info.kind === 'player') return PLAYER_COLORS[info.look % PLAYER_COLORS.length] ?? (PLAYER_COLORS[0] as Color);
  if (info.nation) return NATION_COLORS[info.nation];
  return NPC_COLORS[info.kind];
}

/** Farbe eines Kapitäns als Zahl (0xRRGGBB), z. B. für Rahmen im Stammbaum. */
export function playerColor(look: number): number {
  return (PLAYER_COLORS[look % PLAYER_COLORS.length] ?? (PLAYER_COLORS[0] as Color)).color;
}

/** Name der Farbe für Bilder und Kartenpunkte aus dem Symbol-Atlas. */
export function playerColorName(look: number): string {
  return (PLAYER_COLORS[look % PLAYER_COLORS.length] ?? (PLAYER_COLORS[0] as Color)).name;
}

/** Bild eines heilen Spielerschiffs für die Fenster. Die Brigg stammt aus dem Kenney-Paket. */
export function playerShipPicture(model: ShipModel, look: number): string {
  const color = PLAYER_COLORS[look % PLAYER_COLORS.length] ?? (PLAYER_COLORS[0] as Color);
  if (model === 'schaluppe' || model === 'fregatte') return `assets/piratenspiel/einzeln/PNG_2x/schiffe/${model}_${color.name}.png`;
  return `assets/kenney_pirate_pack/PNG/Retina/Ships/ship%20(${color.kenney}).png`;
}

/** Atlas und Bild für ein Schiff im Schadenszustand state (0 bis 3). */
export function shipFrame(info: ShipInfo, state: number): { key: string; frame: string } {
  if (info.nation && NATION_MODELS.has(info.model)) {
    return { key: NATION_SHIPS, frame: `${info.model}_${info.nation}${STATES[state] ?? ''}` };
  }
  const color = colorOf(info);
  switch (info.model) {
    case 'brigg':
      return { key: KENNEY_SHIPS, frame: `ship (${color.kenney + 6 * state}).png` };
    case 'schaluppe':
    case 'fregatte':
      return { key: EXTRA_SHIPS, frame: `${info.model}_${color.name}${STATES[state] ?? ''}` };
    default:
      return { key: EXTRA_SHIPS, frame: `${info.model}${STATES[state] ?? ''}` };
  }
}

/** Schadenszustand aus dem Anteil des Rumpfs, der noch heil ist. */
export function damageState(part: number): number {
  return part > 0.66 ? 0 : part > 0.33 ? 1 : 2;
}
