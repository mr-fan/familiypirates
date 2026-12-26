// Wegsuche für Computerschiffe. Gerechnet wird auf dem groben Raster der
// Karte (ein Feld = ein Block aus blockTiles x blockTiles Kacheln).

import type { World } from './world.ts';

export interface Point {
  x: number;
  y: number;
}

/** Abstand zum Land (in Feldern), ab dem ein Feld als "offenes Wasser" zählt. */
const OPEN_WATER = 2;
/** Schiffe halten beim Abkürzen diesen Abstand zum Land (Pixel). */
const SAFETY = 44;

export class Nav {
  readonly cols: number;
  readonly rows: number;
  readonly cellSize: number;
  private readonly world: World;
  /** Abstand jedes Feldes zum nächsten Land in Feldern (0 = Land). */
  private readonly clearance: Uint8Array;

  constructor(world: World) {
    this.world = world;
    this.cols = world.width / world.blockTiles;
    this.rows = world.height / world.blockTiles;
    this.cellSize = world.blockTiles * world.tileSize;

    // Abstand zum Land per Breitensuche, ausgehend von allen Landfeldern.
    this.clearance = new Uint8Array(this.cols * this.rows).fill(255);
    let frontier: number[] = [];
    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        if (world.isLand(cx * world.blockTiles, cy * world.blockTiles)) {
          this.clearance[cy * this.cols + cx] = 0;
          frontier.push(cy * this.cols + cx);
        }
      }
    }
    for (let distance = 1; frontier.length > 0 && distance < 255; distance++) {
      const next: number[] = [];
      for (const index of frontier) {
        const cx = index % this.cols;
        const cy = Math.floor(index / this.cols);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= this.cols || ny >= this.rows) continue;
            const ni = ny * this.cols + nx;
            if ((this.clearance[ni] ?? 0) > distance) {
              this.clearance[ni] = distance;
              next.push(ni);
            }
          }
        }
      }
      frontier = next;
    }
  }

  private inside(cx: number, cy: number): boolean {
    return cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows;
  }

  isWater(cx: number, cy: number): boolean {
    return this.inside(cx, cy) && (this.clearance[cy * this.cols + cx] ?? 0) > 0;
  }

  center(cx: number, cy: number): Point {
    return { x: (cx + 0.5) * this.cellSize, y: (cy + 0.5) * this.cellSize };
  }

  /** Liegt dieser Punkt im offenen Wasser, mit Abstand zur Küste und zum Kartenrand? */
  isOpenWater(p: Point): boolean {
    const cx = Math.floor(p.x / this.cellSize);
    const cy = Math.floor(p.y / this.cellSize);
    return cx >= 1 && cy >= 1 && cx < this.cols - 1 && cy < this.rows - 1 && (this.clearance[cy * this.cols + cx] ?? 0) >= OPEN_WATER;
  }

  /** Zufälliges Feld im offenen Wasser, nicht direkt am Kartenrand. */
  randomOpenWater(random: () => number, accept: (p: Point) => boolean = () => true): Point | null {
    for (let attempt = 0; attempt < 200; attempt++) {
      const cx = 1 + Math.floor(random() * (this.cols - 2));
      const cy = 1 + Math.floor(random() * (this.rows - 2));
      if ((this.clearance[cy * this.cols + cx] ?? 0) < OPEN_WATER) continue;
      const point = this.center(cx, cy);
      if (accept(point)) return point;
    }
    return null;
  }

  /** Ist die gerade Strecke frei von Land, mit etwas Abstand nach beiden Seiten? */
  clearLine(from: Point, to: Point): boolean {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length < 1) return true;
    const ux = (to.x - from.x) / length;
    const uy = (to.y - from.y) / length;
    const steps = Math.ceil(length / 24);
    for (let i = 0; i <= steps; i++) {
      const x = from.x + ux * ((length * i) / steps);
      const y = from.y + uy * ((length * i) / steps);
      if (
        this.world.isLandAt(x, y) ||
        this.world.isLandAt(x - uy * SAFETY, y + ux * SAFETY) ||
        this.world.isLandAt(x + uy * SAFETY, y - ux * SAFETY)
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * Kürzester Weg übers Wasser (A*). Felder direkt am Land kosten mehr, damit
   * Schiffe nicht an der Küste entlangschrammen. Gibt die Wegpunkte ohne den
   * Startpunkt zurück oder null, wenn es keinen Weg gibt.
   */
  findPath(from: Point, to: Point): Point[] | null {
    const sx = Math.min(this.cols - 1, Math.max(0, Math.floor(from.x / this.cellSize)));
    const sy = Math.min(this.rows - 1, Math.max(0, Math.floor(from.y / this.cellSize)));
    const tx = Math.min(this.cols - 1, Math.max(0, Math.floor(to.x / this.cellSize)));
    const ty = Math.min(this.rows - 1, Math.max(0, Math.floor(to.y / this.cellSize)));
    if (!this.isWater(sx, sy) || !this.isWater(tx, ty)) return null;

    const size = this.cols * this.rows;
    const cost = new Float32Array(size).fill(Infinity);
    const cameFrom = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const start = sy * this.cols + sx;
    const goal = ty * this.cols + tx;
    cost[start] = 0;
    const open: number[] = [start];
    const estimate = (index: number): number =>
      Math.hypot((index % this.cols) - tx, Math.floor(index / this.cols) - ty);

    while (open.length > 0) {
      // Die Karte ist klein, da reicht eine einfache Suche nach dem besten Feld.
      let best = 0;
      let bestScore = Infinity;
      for (let i = 0; i < open.length; i++) {
        const index = open[i] ?? 0;
        const score = (cost[index] ?? Infinity) + estimate(index);
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      }
      const current = open[best] ?? 0;
      open[best] = open[open.length - 1] ?? 0;
      open.pop();
      if (current === goal) break;
      if (closed[current]) continue;
      closed[current] = 1;

      const cx = current % this.cols;
      const cy = Math.floor(current / this.cols);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (!this.isWater(nx, ny)) continue;
          // Schräg nur, wenn beide Nachbarfelder frei sind (nicht um Ecken schneiden).
          if (dx !== 0 && dy !== 0 && (!this.isWater(cx + dx, cy) || !this.isWater(cx, cy + dy))) continue;
          const ni = ny * this.cols + nx;
          if (closed[ni]) continue;
          const nearLand = (this.clearance[ni] ?? 0) < OPEN_WATER ? 1.5 : 0;
          const step = (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) + nearLand;
          const total = (cost[current] ?? Infinity) + step;
          if (total < (cost[ni] ?? Infinity)) {
            cost[ni] = total;
            cameFrom[ni] = current;
            open.push(ni);
          }
        }
      }
    }
    if (goal !== start && (cameFrom[goal] ?? -1) < 0) return null;

    const cells: number[] = [];
    for (let index = goal; index !== start && index >= 0; index = cameFrom[index] ?? -1) cells.push(index);
    cells.reverse();
    const points = cells.map((index) => this.center(index % this.cols, Math.floor(index / this.cols)));
    // Das Ziel selbst statt der Feldmitte.
    if (points.length > 0) points[points.length - 1] = { x: to.x, y: to.y };
    else points.push({ x: to.x, y: to.y });

    // Abkürzen: Wegpunkte überspringen, solange die gerade Strecke frei ist.
    const smooth: Point[] = [];
    let anchor: Point = from;
    let i = 0;
    while (i < points.length) {
      let far = i;
      for (let j = points.length - 1; j > i; j--) {
        const candidate = points[j];
        if (candidate && this.clearLine(anchor, candidate)) {
          far = j;
          break;
        }
      }
      const next = points[far];
      if (!next) break;
      smooth.push(next);
      anchor = next;
      i = far + 1;
    }
    return smooth;
  }
}
