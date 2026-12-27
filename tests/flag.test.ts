import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLAG_COLORS, FLAG_INKS, FLAG_PATTERNS, FLAG_SIGNS, firstFlag, flagCode, parseFlag } from '../shared/flag.ts';
import { PLAYER_LOOKS, SHIP_NAME_MAX_LENGTH, sanitizeName } from '../shared/protocol.ts';
import { Game } from '../server/src/game.ts';
import { testConfig } from './helpers.ts';

function join(game: Game, name: string) {
  const result = game.join(name);
  if (!result.ok) throw new Error(result.code);
  return result.player;
}

const HEART = 'rosa-halb-weiss-herz-hell';

describe('Flagge und Schiffsname', () => {
  it('Jede Mischung lässt sich schreiben und wieder lesen', () => {
    for (const cloth of FLAG_COLORS) for (const pattern of FLAG_PATTERNS) for (const sign of FLAG_SIGNS) for (const ink of FLAG_INKS) {
      const flag = { cloth, pattern, second: 'weiss' as const, sign, ink };
      expect(parseFlag(flagCode(flag))).toEqual(flag);
    }
    for (let look = 0; look < PLAYER_LOOKS; look++) expect(parseFlag(firstFlag(look))).not.toBeNull();
    for (const bad of ['', 'rot', 'rot-glatt-weiss-anker', 'rot-glatt-weiss-anker-hell-x', 'x'.repeat(100), 5, null, undefined, {}]) expect(parseFlag(bad)).toBeNull();
  });

  it('Alle sehen Name, Farbe und Flagge, gleiche Segelfarben sind erlaubt', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    const ben = join(game, 'Ben');
    expect(ben.flag).toBe(firstFlag(ben.look));
    game.drainEvents();
    game.setStyle(ben.id, { ship: 'Wilde Hilde', look: anna.look, flag: HEART });
    expect(game.drainEvents().map((event) => event.type)).toEqual(['you', 'roster', 'bays']);
    expect(game.shipInfos().find((one) => one.id === ben.id)).toMatchObject({ ship: 'Wilde Hilde', look: anna.look, flag: HEART });
    expect(game.ranking().find((one) => one.id === ben.id)).toMatchObject({ ship: 'Wilde Hilde', look: anna.look, flag: HEART });
    expect(game.stats().captains.find((one) => one.id === ben.id)).toMatchObject({ look: anna.look, flag: HEART });
    expect(game.youState(ben)).toMatchObject({ ship: 'Wilde Hilde', look: anna.look, flag: HEART });
    // Nichts Neues, keine Nachricht. Unbekannte Nummern stören nicht.
    game.setStyle(ben.id, { ship: 'Wilde Hilde', look: anna.look, flag: HEART });
    game.setStyle(999, { ship: 'Geist', look: 0, flag: HEART });
    expect(game.drainEvents()).toEqual([]);
  });

  it('Alles steht im Spielstand, ältere und kaputte Stände bekommen eine passende Flagge', () => {
    const game = new Game(testConfig());
    const anna = join(game, 'Anna');
    game.setStyle(anna.id, { ship: 'Mondfee', look: 3, flag: HEART });
    const saved = JSON.parse(JSON.stringify(game.exportState()));
    const again = new Game(testConfig());
    again.importState(saved);
    expect(again.getPlayer(anna.id)).toMatchObject({ ship: 'Mondfee', look: 3, flag: HEART });
    delete saved.players[0].ship;
    saved.players[0].flag = '<svg>';
    const old = new Game(testConfig());
    old.importState(saved);
    expect(old.getPlayer(anna.id)).toMatchObject({ ship: '', look: 3, flag: firstFlag(3) });
  });

  it('Ein neues Spiel behält die Gestaltung, auch wenn der Server dazwischen neu startet', () => {
    const before = new Game(testConfig());
    const anna = join(before, 'Anna');
    before.setStyle(anna.id, { ship: 'Mondfee', look: 3, flag: HEART });
    before.setCaptain(anna.id, true);
    const fresh = new Game(testConfig());
    fresh.keepStyles(before);
    const restarted = new Game(testConfig());
    restarted.importState(JSON.parse(JSON.stringify(fresh.exportState())));
    // Und noch ein neues Spiel, bevor Anna wieder da war.
    const third = new Game(testConfig());
    third.keepStyles(restarted);
    join(third, 'Ben');
    expect(join(third, 'anna')).toMatchObject({ ship: 'Mondfee', look: 3, flag: HEART, female: true });
    expect(third.exportState().styles).toEqual([]);
  });

  it('Die Vorschläge für den Würfel sind verschieden und nicht zu lang', () => {
    const source = readFileSync(new URL('../client/src/shipTab.ts', import.meta.url), 'utf8');
    const names = [...(source.match(/SHIP_NAMES = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((one) => one[1] as string);
    expect(names.length).toBeGreaterThan(20);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(sanitizeName(name, SHIP_NAME_MAX_LENGTH)).toBe(name);
  });
});
