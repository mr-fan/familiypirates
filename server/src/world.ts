// Die Karte als Kachelraster und die Kollision Schiff gegen Land.

import type { IslandInfo, WorldInfo } from '../../shared/protocol.ts';
import { ConfigError, type WorldData } from './config.ts';

export interface Resolved {
  x: number;
  y: number;
  /** true, wenn das Schiff Land oder den Kartenrand berührt hat. */
  hit: boolean;
}

// Form einer Kachel für die Kollision.
const WATER = 0;
const FULL = 1;
// Äußere Ecken einer Insel sind in der Grafik abgerundet. Damit Schiffe dort
// nicht an einer unsichtbaren Kante hängen bleiben, zählen sie als
// Viertelkreis. Die Buchstaben sagen, wo das Wasser liegt.
const CORNER_NW = 2;
const CORNER_NE = 3;
const CORNER_SW = 4;
const CORNER_SE = 5;

export class World {
  readonly tileSize: number;
  /** Größe in Kacheln. */
  readonly width: number;
  readonly height: number;
  /** Größe in Pixeln. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly spawns: { x: number; y: number }[];
  /** Das, was die Clients von der Karte erfahren (Inseln in Kachelauflösung). */
  readonly info: WorldInfo;
  private readonly shape: Uint8Array;

  constructor(data: WorldData) {
    this.tileSize = data.tileSize;
    this.width = data.width;
    this.height = data.height;
    this.pixelWidth = data.width * data.tileSize;
    this.pixelHeight = data.height * data.tileSize;

    // Welche Insel liegt auf welcher Kachel (0 = Wasser)?
    const owner = new Int16Array(data.width * data.height);
    const islands: IslandInfo[] = [];
    data.islands.forEach((island, index) => {
      const widest = Math.max(...island.rows.map((r) => r.length));
      const rows: string[] = [];
      for (const row of island.rows) {
        let wide = '';
        for (let i = 0; i < widest; i++) wide += (row[i] === '#' ? '#' : '.').repeat(data.blockTiles);
        for (let i = 0; i < data.blockTiles; i++) rows.push(wide);
      }
      islands.push({ name: island.name, x: island.x, y: island.y, rows });
      rows.forEach((row, dy) => {
        for (let dx = 0; dx < row.length; dx++) {
          if (row[dx] === '#') owner[(island.y + dy) * this.width + island.x + dx] = index + 1;
        }
      });
    });

    // Inseln dürfen sich nicht berühren, sonst passen die Küstenkacheln nicht.
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const mine = owner[ty * this.width + tx];
        if (!mine) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = tx + dx;
            const ny = ty + dy;
            if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
            const other = owner[ny * this.width + nx];
            if (other && other !== mine) {
              const a = data.islands[mine - 1]?.name;
              const b = data.islands[other - 1]?.name;
              throw new ConfigError(`world.json: Die Inseln "${a}" und "${b}" berühren sich.`);
            }
          }
        }
      }
    }

    const land = (tx: number, ty: number): boolean =>
      tx >= 0 && ty >= 0 && tx < this.width && ty < this.height && owner[ty * this.width + tx] !== 0;
    this.shape = new Uint8Array(data.width * data.height);
    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        if (!land(tx, ty)) continue;
        const n = land(tx, ty - 1);
        const s = land(tx, ty + 1);
        const w = land(tx - 1, ty);
        const e = land(tx + 1, ty);
        let shape = FULL;
        if (!n && !w && s && e) shape = CORNER_NW;
        else if (!n && !e && s && w) shape = CORNER_NE;
        else if (!s && !w && n && e) shape = CORNER_SW;
        else if (!s && !e && n && w) shape = CORNER_SE;
        this.shape[ty * this.width + tx] = shape;
      }
    }

    this.spawns = data.spawns.map(([tx, ty], index) => {
      // Rund um einen Startplatz muss Wasser sein.
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (this.isLand(tx + dx, ty + dy)) {
            throw new ConfigError(`world.json: Startplatz ${index + 1} liegt auf oder direkt an Land.`);
          }
        }
      }
      return { x: (tx + 0.5) * this.tileSize, y: (ty + 0.5) * this.tileSize };
    });

    this.info = { tileSize: data.tileSize, width: data.width, height: data.height, islands };
  }

  isLand(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return false;
    return this.shape[ty * this.width + tx] !== WATER;
  }

  /** Mitte des nächsten Wasserfelds, falls (x, y) in einer vollen Landkachel liegt. */
  private nearestWater(x: number, y: number): { x: number; y: number } | null {
    const ts = this.tileSize;
    const tx = Math.floor(x / ts);
    const ty = Math.floor(y / ts);
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return null;
    if (this.shape[ty * this.width + tx] !== FULL) return null;

    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    const maxRing = Math.max(this.width, this.height);
    for (let ring = 1; ring <= maxRing; ring++) {
      // Weiter außen kann nichts Näheres mehr liegen.
      if (best && (ring - 1) * ts > bestDist) break;
      for (let cy = ty - ring; cy <= ty + ring; cy++) {
        for (let cx = tx - ring; cx <= tx + ring; cx++) {
          if (Math.max(Math.abs(cx - tx), Math.abs(cy - ty)) !== ring) continue;
          if (cx < 0 || cy < 0 || cx >= this.width || cy >= this.height) continue;
          if (this.shape[cy * this.width + cx] !== WATER) continue;
          const px = (cx + 0.5) * ts;
          const py = (cy + 0.5) * ts;
          const dist = Math.hypot(px - x, py - y);
          if (dist < bestDist) {
            bestDist = dist;
            best = { x: px, y: py };
          }
        }
      }
    }
    return best;
  }

  /**
   * Schiebt einen Kreis (das Schiff) aus Land und Kartenrand heraus.
   * Das Schiff gleitet dadurch an Küsten entlang, statt hindurchzufahren.
   */
  resolveCircle(x: number, y: number, r: number): Resolved {
    const ts = this.tileSize;
    let hit = false;

    // Liegt der Mittelpunkt mitten im Land (im normalen Spiel kommt das nicht
    // vor), geht es zuerst auf das nächste Wasserfeld.
    const water = this.nearestWater(x, y);
    if (water) {
      x = water.x;
      y = water.y;
      hit = true;
    }

    for (let pass = 0; pass < 4; pass++) {
      let moved = false;

      const cx = Math.min(Math.max(x, r), this.pixelWidth - r);
      const cy = Math.min(Math.max(y, r), this.pixelHeight - r);
      if (cx !== x || cy !== y) {
        x = cx;
        y = cy;
        moved = true;
      }

      const tx0 = Math.max(0, Math.floor((x - r) / ts));
      const tx1 = Math.min(this.width - 1, Math.floor((x + r) / ts));
      const ty0 = Math.max(0, Math.floor((y - r) / ts));
      const ty1 = Math.min(this.height - 1, Math.floor((y + r) / ts));
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          const shape = this.shape[ty * this.width + tx];
          if (shape === WATER || shape === undefined) continue;
          const left = tx * ts;
          const top = ty * ts;

          if (shape !== FULL) {
            // Viertelkreis um die Ecke, die ins Inselinnere zeigt.
            const outX = shape === CORNER_NW || shape === CORNER_SW ? -1 : 1;
            const outY = shape === CORNER_NW || shape === CORNER_NE ? -1 : 1;
            const innerX = outX < 0 ? left + ts : left;
            const innerY = outY < 0 ? top + ts : top;
            const vx = x - innerX;
            const vy = y - innerY;
            if (vx * outX >= 0 && vy * outY >= 0) {
              const dist = Math.hypot(vx, vy);
              if (dist >= ts + r) continue;
              if (dist > 1e-6) {
                x = innerX + (vx / dist) * (ts + r);
                y = innerY + (vy / dist) * (ts + r);
              } else {
                x = innerX + outX * (ts + r) * Math.SQRT1_2;
                y = innerY + outY * (ts + r) * Math.SQRT1_2;
              }
              moved = true;
              continue;
            }
            // Sonst liegt das Schiff neben einer geraden Seite: wie eine volle Kachel.
          }

          const nearestX = Math.min(Math.max(x, left), left + ts);
          const nearestY = Math.min(Math.max(y, top), top + ts);
          const dx = x - nearestX;
          const dy = y - nearestY;
          const distSq = dx * dx + dy * dy;
          if (distSq >= r * r) continue;

          if (distSq > 1e-9) {
            const dist = Math.sqrt(distSq);
            const push = r - dist;
            x += (dx / dist) * push;
            y += (dy / dist) * push;
          } else {
            // Mittelpunkt liegt in der Kachel: auf dem kürzesten Weg hinaus.
            const toLeft = x - left;
            const toRight = left + ts - x;
            const toTop = y - top;
            const toBottom = top + ts - y;
            const least = Math.min(toLeft, toRight, toTop, toBottom);
            if (least === toLeft) x = left - r;
            else if (least === toRight) x = left + ts + r;
            else if (least === toTop) y = top - r;
            else y = top + ts + r;
          }
          moved = true;
        }
      }

      if (!moved) break;
      hit = true;
    }

    return { x, y, hit };
  }
}
