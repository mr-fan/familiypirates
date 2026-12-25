// Was auf dem Land steht und nur zum Ansehen da ist: Berge, Bäume, Felsen,
// die Häuser der Hafenstädte und ihre Kais. Alles wird aus der Karte
// berechnet und sieht deshalb bei allen Spielern gleich aus.
// Die Bilder kommen aus den Atlanten "objekte" und "gebaeude" des Pakets
// Piratenspiel-Assets.

import type { BayInfo, PortInfo, WorldInfo } from '../../shared/protocol.ts';
import { FORT_TILES, interiorGrid, tileHash, type Grid } from './tiles.ts';

export interface Prop {
  atlas: 'objekte' | 'gebaeude';
  frame: string;
  /** Mitte in Pixeln. */
  x: number;
  y: number;
  scale: number;
  /** Drehung in Bogenmaß (nur für Stege und Kais). */
  rotation: number;
}

type Choice = [chance: number, frame: string, scale: number];

/** Was in welcher Landschaft wächst. Die Zahlen sind Promille je Kachel. */
const PLANTS: Record<string, Choice[]> = {
  D: [
    [260, 'dschungelbaum_1', 0.8],
    [170, 'dschungelbaum_2', 0.9],
    [70, 'dschungel_gruppe', 0.7],
    [90, 'farn', 0.9],
    [40, 'busch', 1],
  ],
  S: [
    [70, 'kaktus', 0.9],
    [50, 'toter_baum', 0.8],
    [50, 'fels_braun_gross', 0.7],
    [60, 'fels_braun_klein', 0.9],
    [40, 'laubbaum', 0.8],
  ],
  U: [
    [160, 'schilf', 0.9],
    [70, 'baumstamm', 0.8],
    [50, 'baumstumpf', 0.9],
    [50, 'busch', 1],
  ],
  T: [
    [140, 'seerosen', 0.8],
    [80, 'schilf', 0.8],
  ],
  // Freies Gras im Inselinneren.
  '.': [
    [50, 'laubbaum', 0.85],
    [30, 'busch_blueten_rot', 1],
    [25, 'busch_blueten_weiss', 1],
    [25, 'palme_kokos', 0.7],
    [20, 'busch', 1],
  ],
  // Küstenkacheln: Palmen am Strand.
  coast: [
    [80, 'palme_kokos', 0.75],
    [45, 'palme_schraeg', 0.7],
  ],
};

/** Häuser einer Hafenstadt und eines Piratennests, in der Reihenfolge, in der sie gebaut werden. */
const TOWN: Choice[] = [
  [0, 'kirche', 0.6],
  [0, 'marktstand_2', 0.55],
  [0, 'haus_dach_gelb', 0.62],
  [0, 'haus_dach_blau', 0.62],
  [0, 'brunnen', 0.7],
  [0, 'haus_dach_gelb', 0.62],
  [0, 'haus_dach_blau', 0.62],
];
const PIRATE_TOWN: Choice[] = [
  [0, 'holzhuette', 0.7],
  [0, 'marktstand', 0.7],
  [0, 'holzhuette', 0.7],
];

/** Teile eines Kais oder Stegs sind 64 Pixel lang und werden so verkleinert. */
const PIER_SCALE = 0.6;

/** Schlüssel einer Kachel in den Mengen unten. */
function key(x: number, y: number): number {
  return y * 100_000 + x;
}

/**
 * Stücke eines Stegs von der Küste in Richtung Wasser. from liegt an Land,
 * to im Wasser. Die Bilder sind senkrecht gezeichnet und werden gedreht.
 */
export function pier(
  land: Grid,
  tileSize: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  atlas: Prop['atlas'],
  frame: string,
  pieces: number,
): Prop[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < 1) return [];
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  // Vom Wasser aus rückwärts gehen, bis Land kommt: Dort ist die Küste.
  let coast = length;
  while (coast > 0 && !land.has(Math.floor((from.x + ux * coast) / tileSize), Math.floor((from.y + uy * coast) / tileSize))) {
    coast -= 6;
  }
  const step = tileSize * PIER_SCALE;
  const props: Prop[] = [];
  for (let i = 0; i < pieces; i++) {
    const at = coast + step * (i + 0.2);
    if (at > length - 30) break;
    props.push({
      atlas,
      frame,
      x: from.x + ux * at,
      y: from.y + uy * at,
      scale: PIER_SCALE,
      rotation: Math.atan2(uy, ux) + Math.PI / 2,
    });
  }
  return props;
}

export function buildScenery(
  world: WorldInfo,
  ports: PortInfo[],
  bays: BayInfo[],
  land: Grid,
  /** Hafen der Pirateninsel: Dort steht die große Festung, keine Stadt. */
  islandPortId: string | null,
): Prop[] {
  const ts = world.tileSize;
  const interior = interiorGrid(land);
  const taken = new Set<number>();
  const block = (x: number, y: number): void => {
    taken.add(key(x, y));
  };
  const props: Prop[] = [];

  // Platz frei halten: Festungen, Buchten und ihr Umfeld.
  for (const port of ports) {
    const big = port.id === islandPortId ? 2 : 0;
    for (let dy = -1 - big; dy <= FORT_TILES.length + big; dy++) {
      for (let dx = -big; dx < FORT_TILES.length + big; dx++) block(port.fort.x + dx, port.fort.y + dy);
    }
  }
  for (const bay of bays) {
    for (let dy = -2; dy <= 1; dy++) for (let dx = -1; dx <= 2; dx++) block(bay.plot.x + dx, bay.plot.y + dy);
  }

  // Berge und andere große Landmarken aus world.json.
  for (const feature of world.features) {
    props.push({ atlas: 'objekte', frame: feature.sprite, x: feature.x * ts, y: feature.y * ts, scale: 1, rotation: 0 });
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) block(Math.floor(feature.x) + dx, Math.floor(feature.y) + dy);
    }
  }

  // Die Schatzorte stehen frei, damit man sie gut erkennt.
  for (const landmark of world.landmarks) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) block(Math.floor(landmark.x) + dx, Math.floor(landmark.y) + dy);
    }
  }

  // Hafenstädte: Häuser auf freien Kacheln rund um die Festung, dazu ein Kai.
  for (const port of ports) {
    const pirates = port.view === 'piratennest';
    const center = { x: (port.fort.x + 1) * ts, y: (port.fort.y + 1) * ts };
    props.push(...pier(land, ts, center, port.dock, pirates ? 'objekte' : 'gebaeude', pirates ? 'steg_senkrecht' : 'kai_senkrecht', 3));
    if (port.id === islandPortId) continue;

    const spots: { x: number; y: number; d: number }[] = [];
    for (let dy = -3; dy <= 4; dy++) {
      for (let dx = -4; dx <= 5; dx++) {
        const x = port.fort.x + dx;
        const y = port.fort.y + dy;
        if (!interior.has(x, y) || taken.has(key(x, y))) continue;
        if (x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 1) continue;
        spots.push({ x, y, d: Math.hypot(dx - 0.5, dy - 0.5) + (tileHash(x, y) % 100) / 80 });
      }
    }
    spots.sort((a, b) => a.d - b.d);
    for (const [, frame, scale] of pirates ? PIRATE_TOWN : TOWN) {
      // Häuser brauchen etwas Abstand: die Kachel selbst und ihre Nachbarn links und rechts.
      const spot = spots.find((s) => [-1, 0, 1].every((dx) => !taken.has(key(s.x + dx, s.y))));
      if (!spot) break;
      block(spot.x, spot.y);
      block(spot.x - 1, spot.y);
      block(spot.x + 1, spot.y);
      props.push({ atlas: pirates ? 'objekte' : 'gebaeude', frame, x: (spot.x + 0.5) * ts, y: (spot.y + 0.5) * ts, scale, rotation: 0 });
    }
  }

  // Bäume, Büsche und Felsen je nach Landschaft, fest verteilt über die Kachelnummer.
  const blockTiles = world.blockTiles;
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      if (!land.has(x, y) || taken.has(key(x, y))) continue;
      const inside = interior.has(x, y);
      const letter = world.landscape[Math.floor(y / blockTiles)]?.[Math.floor(x / blockTiles)] ?? '.';
      const choices = PLANTS[inside ? letter : 'coast'] ?? [];
      const hash = tileHash(x * 3 + 7, y * 5 + 11);
      let roll = hash % 1000;
      for (const [chance, frame, scale] of choices) {
        if (roll < chance) {
          props.push({
            atlas: 'objekte',
            frame,
            x: (x + 0.5) * ts + (((hash >>> 10) % 25) - 12),
            y: (y + 0.5) * ts + (((hash >>> 16) % 25) - 12),
            scale,
            rotation: 0,
          });
          break;
        }
        roll -= chance;
      }
    }
  }
  return props;
}
