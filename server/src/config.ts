// Lädt und prüft die Datendateien aus data/.
// Spielwerte stehen dort und nicht im Code (Netzwerkregel 6).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SAIL_LEVELS } from '../../shared/protocol.ts';

export interface GameConfig {
  port: number;
  maxPlayers: number;
  tickRate: number;
  startShip: string;
}

export interface ShipType {
  name: string;
  /** Kollisionsradius in Pixeln. */
  radius: number;
  /** Höchstgeschwindigkeit in Pixeln pro Sekunde. */
  maxSpeed: number;
  acceleration: number;
  deceleration: number;
  /** Drehgeschwindigkeit bei voller Fahrt in Bogenmaß pro Sekunde. */
  turnRate: number;
  /** Anteil der Drehgeschwindigkeit, der auch im Stand bleibt (0 bis 1). */
  minTurnFactor: number;
  /** Anteil der Höchstgeschwindigkeit je Segelstellung. */
  sailSpeedFactors: number[];
  /** Zusätzliches Abbremsen, solange das Schiff an Land oder Kartenrand schrammt. */
  groundingDrag: number;
}

export interface IslandData {
  name: string;
  x: number;
  y: number;
  rows: string[];
}

export interface WorldData {
  tileSize: number;
  /** Kartengröße in Kacheln. */
  width: number;
  height: number;
  /**
   * Ein Zeichen in den "rows" einer Insel steht für blockTiles x blockTiles
   * Kacheln. Mindestens 2, weil die Küstenkacheln aus dem Kenney-Paket nur
   * für Land passen, das überall wenigstens zwei Kacheln breit ist.
   */
  blockTiles: number;
  spawns: [number, number][];
  islands: IslandData[];
}

export interface Config {
  game: GameConfig;
  ships: Record<string, ShipType>;
  world: WorldData;
}

export class ConfigError extends Error {}

function fail(file: string, message: string): never {
  throw new ConfigError(`${file}: ${message}`);
}

function readJson(dataDir: string, file: string): unknown {
  let text: string;
  try {
    text = readFileSync(join(dataDir, file), 'utf8');
  } catch {
    return fail(file, 'Datei nicht gefunden.');
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    return fail(file, `kein gültiges JSON (${(err as Error).message}).`);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(file: string, obj: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return fail(file, `"${key}" muss eine Zahl zwischen ${min} und ${max} sein.`);
  }
  return value;
}

function int(file: string, obj: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = num(file, obj, key, min, max);
  if (!Number.isInteger(value)) return fail(file, `"${key}" muss eine ganze Zahl sein.`);
  return value;
}

function str(file: string, obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.length === 0) {
    return fail(file, `"${key}" muss ein Text sein.`);
  }
  return value;
}

function parseGame(raw: unknown): GameConfig {
  const file = 'game.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    port: int(file, raw, 'port', 1, 65535),
    maxPlayers: int(file, raw, 'maxPlayers', 1, 32),
    tickRate: int(file, raw, 'tickRate', 5, 60),
    startShip: str(file, raw, 'startShip'),
  };
}

function parseShips(raw: unknown): Record<string, ShipType> {
  const file = 'ships.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const ships: Record<string, ShipType> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    const factors = value.sailSpeedFactors;
    if (
      !Array.isArray(factors) ||
      factors.length !== SAIL_LEVELS ||
      !factors.every((f) => typeof f === 'number' && f >= 0 && f <= 1)
    ) {
      return fail(where, `"sailSpeedFactors" braucht genau ${SAIL_LEVELS} Zahlen zwischen 0 und 1.`);
    }
    ships[key] = {
      name: str(where, value, 'name'),
      radius: num(where, value, 'radius', 4, 200),
      maxSpeed: num(where, value, 'maxSpeed', 1, 2000),
      acceleration: num(where, value, 'acceleration', 1, 10000),
      deceleration: num(where, value, 'deceleration', 1, 10000),
      turnRate: num(where, value, 'turnRate', 0.1, 20),
      minTurnFactor: num(where, value, 'minTurnFactor', 0, 1),
      sailSpeedFactors: factors as number[],
      groundingDrag: num(where, value, 'groundingDrag', 0, 100000),
    };
  }
  if (Object.keys(ships).length === 0) return fail(file, 'enthält kein Schiff.');
  return ships;
}

function parseWorld(raw: unknown): WorldData {
  const file = 'world.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const tileSize = int(file, raw, 'tileSize', 8, 512);
  const width = int(file, raw, 'width', 10, 400);
  const height = int(file, raw, 'height', 10, 400);
  const blockTiles = int(file, raw, 'blockTiles', 2, 8);

  if (!Array.isArray(raw.islands)) return fail(file, '"islands" muss eine Liste sein.');
  const islands: IslandData[] = raw.islands.map((entry, index) => {
    const where = `${file} (Insel ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    const name = str(where, entry, 'name');
    const x = int(where, entry, 'x', 0, width - 1);
    const y = int(where, entry, 'y', 0, height - 1);
    const rows = entry.rows;
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every((r) => typeof r === 'string' && r.length > 0)) {
      return fail(where, '"rows" muss eine Liste aus Textzeilen sein.');
    }
    const widest = Math.max(...(rows as string[]).map((r) => r.length));
    if (x + widest * blockTiles > width || y + rows.length * blockTiles > height) {
      return fail(where, `"${name}" ragt über den Kartenrand.`);
    }
    return { name, x, y, rows: rows as string[] };
  });

  if (!Array.isArray(raw.spawns) || raw.spawns.length === 0) {
    return fail(file, '"spawns" muss mindestens einen Startplatz enthalten.');
  }
  const spawns = raw.spawns.map((entry, index): [number, number] => {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      !entry.every((n) => typeof n === 'number' && Number.isInteger(n))
    ) {
      return fail(file, `Startplatz ${index + 1} muss die Form [x, y] haben.`);
    }
    const [sx, sy] = entry as [number, number];
    if (sx < 1 || sy < 1 || sx > width - 2 || sy > height - 2) {
      return fail(file, `Startplatz ${index + 1} liegt zu nah am Kartenrand.`);
    }
    return [sx, sy];
  });

  return { tileSize, width, height, blockTiles, spawns, islands };
}

/** Lädt alle Datendateien. Wirft ConfigError mit einer verständlichen Meldung. */
export function loadConfig(dataDir: string): Config {
  const game = parseGame(readJson(dataDir, 'game.json'));
  const ships = parseShips(readJson(dataDir, 'ships.json'));
  const world = parseWorld(readJson(dataDir, 'world.json'));
  if (!ships[game.startShip]) {
    fail('game.json', `"startShip": Das Schiff "${game.startShip}" gibt es in ships.json nicht.`);
  }
  return { game, ships, world };
}
