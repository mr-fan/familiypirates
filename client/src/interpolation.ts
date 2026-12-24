// Glättet die Bewegung zwischen zwei Meldungen des Servers (Netzwerkregel 3).
// Der Client zeigt die Welt absichtlich ein kleines Stück in der
// Vergangenheit, damit immer zwei Meldungen zum Dazwischenrechnen da sind.

import type { BallState, ShipState } from '../../shared/protocol.ts';

interface Snapshot {
  /** Zeit auf der Uhr des Servers in Millisekunden (Tick mal Schrittlänge). */
  time: number;
  wind: number;
  ships: Map<number, ShipState>;
  balls: Map<number, BallState>;
}

/** Die Welt, wie sie in diesem Augenblick angezeigt werden soll. */
export interface View {
  wind: number;
  ships: ShipState[];
  balls: BallState[];
}

/** So lange werden alte Meldungen aufgehoben. */
const KEEP_MS = 2000;
const EMPTY: View = { wind: 0, ships: [], balls: [] };

/** Kürzester Weg von Winkel a nach b. */
export function lerpAngle(a: number, b: number, t: number): number {
  let diff = (b - a) % (2 * Math.PI);
  if (diff > Math.PI) diff -= 2 * Math.PI;
  else if (diff < -Math.PI) diff += 2 * Math.PI;
  return a + diff * t;
}

function whole(snapshot: Snapshot): View {
  return { wind: snapshot.wind, ships: [...snapshot.ships.values()], balls: [...snapshot.balls.values()] };
}

export class SnapshotBuffer {
  private snapshots: Snapshot[] = [];
  /** Unterschied zwischen der eigenen Uhr und der Uhr des Servers. */
  private offset: number | null = null;
  private readonly stepMs: number;
  private readonly delayMs: number;

  constructor(stepMs: number, delayMs: number) {
    this.stepMs = stepMs;
    this.delayMs = delayMs;
  }

  reset(): void {
    this.snapshots = [];
    this.offset = null;
  }

  /** Neue Meldung vom Server. now = eigene Uhr beim Empfang. */
  push(tick: number, ships: ShipState[], now: number, balls: BallState[] = [], wind = 0): void {
    const time = tick * this.stepMs;
    const newest = this.snapshots[this.snapshots.length - 1];
    if (newest && time <= newest.time) return;

    // Verzögerungen im Netz machen Meldungen nur später, nie früher. Die
    // schnellste Meldung zeigt deshalb den wahren Uhrenunterschied am besten.
    const sample = now - time;
    if (this.offset === null || sample < this.offset || sample - this.offset > 1000) {
      this.offset = sample;
    } else {
      this.offset += (sample - this.offset) * 0.02;
    }

    this.snapshots.push({
      time,
      wind,
      ships: new Map(ships.map((s) => [s.id, s])),
      balls: new Map(balls.map((b) => [b.id, b])),
    });
    while (this.snapshots.length > 2 && time - (this.snapshots[0]?.time ?? time) > KEEP_MS) {
      this.snapshots.shift();
    }
  }

  /** Zustand aller Schiffe und Kugeln, wie er jetzt angezeigt werden soll. */
  sample(now: number): View {
    const first = this.snapshots[0];
    const last = this.snapshots[this.snapshots.length - 1];
    if (!first || !last || this.offset === null) return EMPTY;

    const time = now - this.offset - this.delayMs;
    if (time <= first.time) return whole(first);
    if (time >= last.time) return whole(last);

    let index = this.snapshots.length - 2;
    while (index > 0 && (this.snapshots[index]?.time ?? 0) > time) index--;
    const a = this.snapshots[index];
    const b = this.snapshots[index + 1];
    if (!a || !b) return whole(last);

    const t = (time - a.time) / (b.time - a.time);
    const ships: ShipState[] = [];
    for (const next of b.ships.values()) {
      const prev = a.ships.get(next.id);
      if (!prev) {
        ships.push(next);
        continue;
      }
      ships.push({
        ...next,
        x: prev.x + (next.x - prev.x) * t,
        y: prev.y + (next.y - prev.y) * t,
        h: lerpAngle(prev.h, next.h, t),
        v: prev.v + (next.v - prev.v) * t,
      });
    }
    const balls: BallState[] = [];
    for (const next of b.balls.values()) {
      const prev = a.balls.get(next.id);
      balls.push(prev ? { id: next.id, x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t } : next);
    }
    return { wind: lerpAngle(a.wind, b.wind, t), ships, balls };
  }
}
