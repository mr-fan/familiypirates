// Häfen: prüft die Lage auf der Karte und rechnet sie für die Clients um.

import type { PortInfo } from '../../shared/protocol.ts';
import { ConfigError, type PortData } from './config.ts';
import type { World } from './world.ts';

/** Die Festung eines Hafens ist 2 x 2 Kacheln groß. */
export const FORT_TILES = 2;

export function buildPorts(ports: Record<string, PortData>, world: World): PortInfo[] {
  return Object.entries(ports).map(([id, port]) => {
    const [fx, fy] = port.fort;
    for (let dy = 0; dy < FORT_TILES; dy++) {
      for (let dx = 0; dx < FORT_TILES; dx++) {
        if (!world.isLand(fx + dx, fy + dy)) {
          throw new ConfigError(`ports.json ("${id}"): Die Festung muss ganz auf Land stehen.`);
        }
      }
    }
    const [dx, dy] = port.dock;
    if (dx < 0.5 || dy < 0.5 || dx > world.width - 0.5 || dy > world.height - 0.5) {
      throw new ConfigError(`ports.json ("${id}"): Das Hafenbecken liegt außerhalb der Karte.`);
    }
    if (world.isLand(Math.floor(dx), Math.floor(dy))) {
      throw new ConfigError(`ports.json ("${id}"): Das Hafenbecken muss im Wasser liegen.`);
    }
    return {
      id,
      name: port.name,
      nation: port.nation,
      flag: port.flag,
      info: port.info,
      view: port.view,
      governor: port.governor,
      letters: port.letters,
      fort: { x: fx, y: fy },
      dock: { x: dx * world.tileSize, y: dy * world.tileSize },
      prices: Object.fromEntries(Object.entries(port.prices).map(([good, p]) => [good, { ...p }])),
    };
  });
}
