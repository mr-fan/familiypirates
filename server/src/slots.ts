// Feste Spielstände mit Namen. Sie liegen als einzelne Dateien neben dem
// laufenden Spielstand, im Ordner "staende". Dazu kommen Sicherungen, die der
// Server von selbst anlegt, bevor ein neues Spiel beginnt oder ein Stand
// geladen wird.

import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_SLOTS, SLOT_NAME_MAX_LENGTH, sanitizeName, type SlotInfo } from '../../shared/protocol.ts';
import type { Game } from './game.ts';
import { writeSave } from './save.ts';

/** So viele Sicherungen, die der Server von selbst anlegt, bleiben liegen. */
const MAX_AUTO_SLOTS = 3;
const FILE_PATTERN = /^[a-z0-9-]{1,40}\.json$/;

interface SlotFile {
  info: SlotInfo;
  data: unknown;
}

export class Slots {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /** Alle Stände, die neuesten zuerst. Unlesbare Dateien werden übergangen. */
  list(): SlotInfo[] {
    if (!existsSync(this.dir)) return [];
    const slots: SlotInfo[] = [];
    for (const file of readdirSync(this.dir)) {
      if (!FILE_PATTERN.test(file)) continue;
      const slot = this.readFile(file.slice(0, -'.json'.length));
      if (slot) slots.push(slot.info);
    }
    return slots.sort((a, b) => b.savedAt - a.savedAt);
  }

  /** Sichert das laufende Spiel. Gibt null zurück, wenn schon zu viele Stände da sind. */
  save(name: string, auto: boolean, game: Game, now: number = Date.now()): SlotInfo | null {
    const existing = this.list();
    if (!auto && existing.filter((slot) => !slot.auto).length >= MAX_SLOTS) return null;
    let id = `${auto ? 'auto' : 'stand'}-${now.toString(36)}`;
    // Zwei Stände in derselben Millisekunde bekommen trotzdem verschiedene Namen.
    for (let n = 2; existing.some((slot) => slot.id === id); n++) id = `${auto ? 'auto' : 'stand'}-${now.toString(36)}-${n}`;
    const info: SlotInfo = { id, name, savedAt: now, auto, ...game.summary() };
    mkdirSync(this.dir, { recursive: true });
    writeSave(join(this.dir, `${id}.json`), { info, data: game.exportState() } satisfies SlotFile);
    if (auto) {
      // Nur die neuesten Sicherungen bleiben.
      const autos = [info, ...existing.filter((slot) => slot.auto)].sort((a, b) => b.savedAt - a.savedAt);
      for (const old of autos.slice(MAX_AUTO_SLOTS)) this.delete(old.id);
    }
    return info;
  }

  /** Der Spielstand selbst, wie ihn Game.importState erwartet. null, wenn es ihn nicht gibt. */
  read(id: string): unknown | null {
    return this.readFile(id)?.data ?? null;
  }

  delete(id: string): boolean {
    const file = join(this.dir, `${id}.json`);
    if (!FILE_PATTERN.test(`${id}.json`) || !existsSync(file)) return false;
    unlinkSync(file);
    return true;
  }

  private readFile(id: string): SlotFile | null {
    if (!FILE_PATTERN.test(`${id}.json`)) return null;
    try {
      const raw = JSON.parse(readFileSync(join(this.dir, `${id}.json`), 'utf8')) as { info?: Record<string, unknown>; data?: unknown };
      const info = raw.info;
      if (typeof info !== 'object' || info === null || typeof raw.data !== 'object' || raw.data === null) return null;
      const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
      // Die Datei könnte von Hand geändert sein: Jedes Feld wird geprüft.
      return {
        info: {
          id,
          name: sanitizeName(info.name, SLOT_NAME_MAX_LENGTH) ?? 'Ohne Namen',
          savedAt: number(info.savedAt),
          auto: info.auto === true,
          captains: Array.isArray(info.captains) ? info.captains.map((name) => sanitizeName(name)).filter((name): name is string => name !== null).slice(0, 8) : [],
          bossLevel: number(info.bossLevel),
          bossMax: number(info.bossMax),
          bossDefeated: info.bossDefeated === true,
          fortress: number(info.fortress),
        },
        data: raw.data,
      };
    } catch {
      return null;
    }
  }
}
