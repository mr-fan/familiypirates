// Selbst gedichtete Fechtsprüche der Kapitäne. Sie gehören den Kindern und nicht einem
// Spielstand: Sie liegen in einer eigenen Datei (save/sprueche.json) und bleiben bei einem
// neuen Spiel und beim Laden eines alten Stands erhalten.

import { OWN_SAYING_ID, cleanSaying, nameKey, sanitizeName, type OwnSayingInfo } from '../../shared/protocol.ts';

/** Mehr passen nicht hinein. Dann muss erst einer gelöscht werden. */
export const MAX_OWN_SAYINGS = 200;

export type SayingProblem = 'full' | 'twice' | 'unknown' | 'notYours';
export type SayingResult = { ok: true } | { ok: false; problem: SayingProblem };

/** Vergleicht Sätze ohne Rücksicht auf Großschreibung und Satzzeichen. */
function plain(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

export class OwnSayings {
  private sayings: OwnSayingInfo[] = [];
  /** Nummern werden nie zweimal vergeben: Sie stehen in den Spruchbüchern der Kapitäne. */
  private nextId = 1;
  /** Wird nach jeder Änderung aufgerufen, zum Speichern. */
  onChange: () => void = () => {};

  get list(): readonly OwnSayingInfo[] {
    return this.sayings;
  }

  /** taken sind die Sprüche des Spiels: Keiner darf doppelt vorkommen. */
  add(by: string, taunt: string, answer: string, taken: readonly { taunt: string }[]): SayingResult {
    if (this.sayings.length >= MAX_OWN_SAYINGS) return { ok: false, problem: 'full' };
    const key = plain(taunt);
    if ([...taken, ...this.sayings].some((one) => plain(one.taunt) === key)) return { ok: false, problem: 'twice' };
    this.sayings.push({ id: `eigen_${this.nextId++}`, by, taunt, answer });
    this.onChange();
    return { ok: true };
  }

  /** Löschen darf, wer den Spruch gedichtet hat, und der Spielleiter. */
  remove(id: string, name: string, gm: boolean): SayingResult {
    const saying = this.sayings.find((one) => one.id === id);
    if (!saying) return { ok: false, problem: 'unknown' };
    if (!gm && nameKey(saying.by) !== nameKey(name)) return { ok: false, problem: 'notYours' };
    this.sayings = this.sayings.filter((one) => one !== saying);
    this.onChange();
    return { ok: true };
  }

  exportState(): { nextId: number; sayings: OwnSayingInfo[] } {
    return { nextId: this.nextId, sayings: this.sayings.map((one) => ({ ...one })) };
  }

  /** Verkraftet auch von Hand geänderte Dateien: Unbrauchbares wird übersprungen. Gibt die Zahl der Sprüche zurück. */
  importState(raw: unknown): number {
    const data = typeof raw === 'object' && raw !== null ? (raw as { nextId?: unknown; sayings?: unknown }) : {};
    this.sayings = [];
    let highest = 0;
    for (const entry of Array.isArray(data.sayings) ? (data.sayings as unknown[]) : []) {
      if (this.sayings.length >= MAX_OWN_SAYINGS || typeof entry !== 'object' || entry === null) continue;
      const { id, by, taunt, answer } = entry as Record<string, unknown>;
      const clean = { by: sanitizeName(by), taunt: cleanSaying(taunt), answer: cleanSaying(answer) };
      if (typeof id !== 'string' || !OWN_SAYING_ID.test(id) || clean.by === null || clean.taunt === null || clean.answer === null) continue;
      if (this.sayings.some((one) => one.id === id)) continue;
      this.sayings.push({ id, by: clean.by, taunt: clean.taunt, answer: clean.answer });
      highest = Math.max(highest, Number(id.slice('eigen_'.length)));
    }
    const saved = typeof data.nextId === 'number' && Number.isInteger(data.nextId) ? data.nextId : 1;
    this.nextId = Math.max(1, highest + 1, saved);
    return this.sayings.length;
  }
}
