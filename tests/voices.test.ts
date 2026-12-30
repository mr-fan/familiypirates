import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_FIGURES, DIG_HEATS, PUZZLE_KINDS } from '../shared/protocol.ts';
import { CAPTIVE_VOICES, currentTasks, FOE_HIT, FOE_WINS, OWN_INTRO, recordings, RELATIVE_VOICES, storyFiles, storyLine, taskTexts, turn } from '../client/src/voiceLines.ts';
import { projectRoot, realConfig } from './helpers.ts';

const assets = join(projectRoot, 'client', 'public', 'assets');

describe('Stimmen', () => {
  const config = realConfig();
  const { foes, sayings } = config.fencing;
  const names = { boss: config.boss.name, fortress: config.island.levels.map((level) => level.name) };
  const all = recordings(Object.values(foes), sayings, names);

  it('haben zu jedem Spruch, jeder Antwort und jeder Floskel eine Aufnahme', () => {
    expect(new Set(all.map((one) => one.file)).size).toBe(all.length);
    for (const one of all) {
      const file = join(assets, `${one.file}.ogg`);
      expect(existsSync(file), one.file).toBe(true);
      expect(statSync(file).size, one.file).toBeGreaterThan(3000);
    }
  });

  it('sprechen genau den Text, der dasteht', () => {
    // Fällt das hier durch, hat sich ein Text geändert: npx tsx tools/stimmen_erzeugen.mts
    const spoken = JSON.parse(readFileSync(join(assets, 'stimmen', 'texte.json'), 'utf8')) as Record<string, string>;
    expect(spoken).toEqual(Object.fromEntries(all.map((one) => [one.file, one.text])));
  });

  it('bringen keine unbenutzten Dateien mit', () => {
    const wanted = new Set(all.map((one) => `${one.file}.ogg`));
    for (const dir of readdirSync(join(assets, 'stimmen'), { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const name of readdirSync(join(assets, 'stimmen', dir.name))) expect(wanted.has(`stimmen/${dir.name}/${name}`), `${dir.name}/${name}`).toBe(true);
    }
  });

  it('kennen zu jeder Lage der Bande einen Text', () => {
    const texts = taskTexts(names);
    const need = { gold: 1, goods: {} };
    const keys = new Set<string>();
    for (const hunt of [null, { kind: 'gold' }, { kind: 'family' }] as never[]) {
      for (const fleet of [null, {}] as never[]) {
        for (const boss of [
          { state: 'defeated', waitsFor: null, level: 3, maxLevel: 3 },
          { state: 'quiet', waitsFor: 'fortress', level: 0, maxLevel: 3 },
          { state: 'quiet', waitsFor: null, level: 3, maxLevel: 3 },
          { state: 'sailing', waitsFor: null, level: 1, maxLevel: 3 },
        ] as never[]) {
          for (const island of [null, ...names.fortress.map((_, level) => ({ level, need })), { level: names.fortress.length, need: null }]) {
            for (const key of currentTasks({ hunt, fleet }, boss, island)) {
              expect(texts[key], key).toBeTruthy();
              keys.add(key);
            }
          }
        }
      }
    }
    // Und umgekehrt: Keine Aufnahme ist umsonst.
    expect([...keys].sort()).toEqual(Object.keys(texts).sort());
  });

  it('lassen Blackbeard und jeden Verwandten zu jedem Anlass reden', () => {
    const files = new Set(all.map((one) => one.file));
    const relatives = config.events.hunt.relatives.map((one) => one.id);
    expect([...RELATIVE_VOICES].sort()).toEqual([...relatives].sort());
    const occasions = [
      ...['sichtung', 'angriff', 'insel', 'beschuss', 'pluendert', 'versenkt', 'besiegt'].map((kind) => ({ who: 'blackbeard', kind })),
      ...relatives.flatMap((who) => ['gefunden', 'bucht', 'hoehle', 'huette', 'schiff'].map((kind) => ({ who, kind }))),
    ];
    for (const one of occasions) {
      for (const round of [0, 1, 7]) {
        const said = storyFiles({ ...one, turn: round });
        expect(said, `${one.who} ${one.kind}`).toHaveLength(1);
        expect(files.has(said[0] ?? '')).toBe(true);
      }
    }
    // Der Papagei kennt zu jedem Rätsel und jedem Loch einen Satz.
    const parrot = [...PUZZLE_KINDS.flatMap((kind) => [`start_${kind}`, `hilfe_${kind}`]), ...DIG_HEATS, 'muenze', 'greift', 'sitzt', 'daneben', 'angebot', 'gerettet'];
    for (const kind of parrot) expect(storyLine('papagei', kind, 3), kind).not.toBeNull();
    // Sonderaufträge: die Bitte um Hilfe, der Pirat und die Gefangenen.
    for (const [who, kind] of [['piratenkoenig', 'entfuehrt'], ['gouverneur', 'entfuehrt_nichte'], ['gouverneur', 'entfuehrt_neffe'], ['haendlerin', 'entfuehrt'], ['rotbart', 'flucht'], ['rotbart', 'lahm']] as const) expect(storyLine(who, kind, 4), `${who} ${kind}`).not.toBeNull();
    for (const who of CAPTIVE_VOICES) for (const kind of ['schiff', 'befreit']) expect(storyLine(who, kind, 1), `${who} ${kind}`).not.toBeNull();
    // Am Kartentisch redet der Wirt, und jeder Gast hat zu allem etwas zu sagen.
    for (const kind of ['karten_tafel', 'karten_start', 'karten_russ']) expect(storyLine('wirt', kind, 5), kind).not.toBeNull();
    for (const who of CARD_FIGURES) for (const kind of ['setzt', 'paar', 'zieht', 'lockt', 'fertig', 'gewonnen', 'verloren']) expect(storyLine(who, kind, 2), `${who} ${kind}`).not.toBeNull();
    // Beim Fest reden alle, einer nach dem anderen.
    expect(storyFiles({ who: 'familie', kind: 'fest', turn: 0 })).toHaveLength(relatives.length);
    // Wer neu in den Daten steht, bleibt still, statt das Spiel zu stören.
    expect(storyFiles({ who: 'cousine', kind: 'gefunden', turn: 0 })).toEqual([]);
    expect(storyLine('constructor', 'gefunden', 0)).toBeNull();
  });

  it('wechseln die Ausrufe von Runde zu Runde ab', () => {
    for (const list of [FOE_WINS, FOE_HIT, ...Object.values(OWN_INTRO)]) {
      expect(new Set([1, 2, 3].map((round) => turn(list, round))).size).toBe(3);
      for (let round = 0; round < 20; round++) expect(list[turn(list, round)]).toBeTruthy();
    }
  });
});
