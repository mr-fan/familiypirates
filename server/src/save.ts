// Speicherstand als JSON-Datei auf dem Server.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export type LoadResult =
  | { status: 'missing' }
  | { status: 'ok'; data: unknown }
  /** Die Datei war nicht lesbar und wurde zur Seite gelegt. */
  | { status: 'broken'; movedTo: string };

export function loadSave(file: string): LoadResult {
  if (!existsSync(file)) return { status: 'missing' };
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('kein Objekt');
    return { status: 'ok', data };
  } catch {
    // Nicht überschreiben: Vielleicht lässt sich die Datei noch von Hand retten.
    const movedTo = `${file}.kaputt-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    renameSync(file, movedTo);
    return { status: 'broken', movedTo };
  }
}

/**
 * Schreibt erst in eine zweite Datei und benennt sie dann um. Fällt mitten im
 * Schreiben der Strom aus, bleibt so der alte Spielstand heil.
 */
export function writeSave(file: string, data: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.neu`;
  writeFileSync(temp, `${JSON.stringify(data, null, 1)}\n`, 'utf8');
  renameSync(temp, file);
}
