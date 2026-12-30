import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOE_HIT, FOE_WINS, OWN_INTRO, recordings, turn } from '../client/src/voiceLines.ts';
import { projectRoot, realConfig } from './helpers.ts';

const assets = join(projectRoot, 'client', 'public', 'assets');

describe('Stimmen beim Fechten', () => {
  const { foes, sayings } = realConfig().fencing;
  const all = recordings(Object.values(foes), sayings);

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

  it('wechseln die Ausrufe von Runde zu Runde ab', () => {
    for (const list of [FOE_WINS, FOE_HIT, ...Object.values(OWN_INTRO)]) {
      expect(new Set([1, 2, 3].map((round) => turn(list, round))).size).toBe(3);
      for (let round = 0; round < 20; round++) expect(list[turn(list, round)]).toBeTruthy();
    }
  });
});
