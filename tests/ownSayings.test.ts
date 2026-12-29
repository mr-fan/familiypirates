import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rhymes, soundsAlike } from '../shared/rhyme.ts';
import type { DuelInfo } from '../shared/protocol.ts';
import { Game, type Player } from '../server/src/game.ts';
import { MAX_OWN_SAYINGS, OwnSayings } from '../server/src/ownSayings.ts';
import { startServer } from '../server/src/server.ts';
import { realConfig, seededRandom, testConfig } from './helpers.ts';

const TAUNT = 'Du stinkst wie ein Käse!';
const ANSWER = 'Dann halt dir zu die Näse!';

function captain(game: Game, name: string): Player {
  const result = game.join(name);
  if (!result.ok) throw new Error(result.code);
  return result.player;
}

describe('Reime hören', () => {
  const { sayings } = realConfig().fencing;

  it('erkennt alle Reime aus unserem Spruchbuch', () => {
    for (const one of sayings) expect(rhymes(one.taunt, one.answer), `${one.taunt} – ${one.answer}`).toBe(true);
  });

  it('erkennt Reime, die Kinder gern nehmen', () => {
    const pairs = 'Haus Maus,Bär Meer,Tier Bier,Pirat Salat,Schatz Platz,Papagei Ei,Kanone Bohne,Rum dumm,stinken trinken,Zehen sehen,Knie Vieh,Kuh zu,Ziege Fliege,Kühe Brühe,Leute heute,Zähne Mähne,Bord sofort,Krug genug,lieb Dieb,Keks Klecks,Fuchs Luchs,Skelett fett,Popo so,Spaß Fass,müde Rüde';
    for (const pair of pairs.split(',')) {
      const [a = '', b = ''] = pair.split(' ');
      expect(rhymes(`Du ${a}!`, `Und du ${b}?`), pair).toBe(true);
    }
  });

  it('hört keine Reime, wo keine sind', () => {
    for (const pair of ['Haus Boot', 'Fisch Fass', 'Säbel Gabel', 'Kanone Kugel', 'Hut Hund', 'Nase Rose', 'Katze Mütze', '!!! !!!']) {
      const [a = '', b = ''] = pair.split(' ');
      expect(rhymes(a, b), pair).toBe(false);
    }
  });
});

describe('Eigene Sprüche', () => {
  it('gelten sofort, und die ganze Bande erfährt es', () => {
    const game = new Game(testConfig());
    const anna = captain(game, 'Anna');
    game.drainEvents();
    expect(game.addSaying(anna, TAUNT, ANSWER)).toEqual({ ok: true });
    expect(game.boarding.info.own).toEqual([{ id: 'eigen_1', by: 'Anna', taunt: TAUNT, answer: ANSWER }]);
    const events = game.drainEvents();
    expect(events).toContainEqual({ type: 'sayings' });
    expect(events.some((event) => event.type === 'toastAll' && event.text.includes('Anna'))).toBe(true);
  });

  it('gibt es nicht doppelt, auch nicht mit anderer Schreibweise', () => {
    const game = new Game(testConfig());
    const anna = captain(game, 'Anna');
    expect(game.addSaying(anna, 'fisch?', ANSWER)).toEqual({ ok: false, problem: 'twice' });
    game.addSaying(anna, TAUNT, ANSWER);
    expect(game.addSaying(anna, 'du stinkst, wie ein KÄSE!!', ANSWER)).toEqual({ ok: false, problem: 'twice' });
  });

  it('löscht nur, wer ihn gedichtet hat, oder der Spielleiter', () => {
    const game = new Game(testConfig());
    const [anna, ben] = [captain(game, 'Anna'), captain(game, 'Ben')];
    game.addSaying(anna, TAUNT, ANSWER);
    ben.sayings = ['fisch', 'eigen_1'];
    expect(game.removeSaying(ben, 'eigen_1', false)).toEqual({ ok: false, problem: 'notYours' });
    expect(game.removeSaying(ben, 'eigen_1', true)).toEqual({ ok: true });
    expect(ben.sayings).toEqual(['fisch']);
    expect(game.removeSaying(anna, 'eigen_1', false)).toEqual({ ok: false, problem: 'unknown' });
    // Die Nummer wird nicht noch einmal vergeben.
    game.addSaying(anna, TAUNT, ANSWER);
    expect(game.own.list[0]?.id).toBe('eigen_2');
    expect(game.removeSaying(anna, 'eigen_2', false)).toEqual({ ok: true });
  });

  it('haben eine Obergrenze', () => {
    const own = new OwnSayings();
    for (let i = 0; i < MAX_OWN_SAYINGS; i++) expect(own.add('Anna', `Spruch ${i}!`, ANSWER, []).ok).toBe(true);
    expect(own.add('Anna', 'Noch einer!', ANSWER, [])).toEqual({ ok: false, problem: 'full' });
  });

  it('überspringen beim Laden alles Unbrauchbare', () => {
    const own = new OwnSayings();
    const good = { id: 'eigen_7', by: 'Anna', taunt: TAUNT, answer: ANSWER };
    expect(own.importState({ nextId: 'viele', sayings: [good, good, null, 5, {}, { ...good, id: 'fisch' }, { ...good, id: 'eigen_8', taunt: '' }, { ...good, id: 'eigen_9', by: 3 }] })).toBe(1);
    own.add('Ben', 'Noch einer!', ANSWER, []);
    expect(own.list.map((one) => one.id)).toEqual(['eigen_7', 'eigen_8']);
    for (const bad of [null, 5, [], 'x', { sayings: 'x' }]) expect(own.importState(bad)).toBe(0);
  });

  it('mischen sich beim Fechten unter, mit falschen Antworten, die sich nicht reimen', () => {
    const { sayings } = realConfig().fencing;
    const own = new OwnSayings();
    own.add('Anna', TAUNT, ANSWER, []);
    own.add('Ben', 'Dein Bein ist aus Holz!', 'Und darauf bin ich stolz!', []);
    own.add('Lena', 'Du läufst ja wie ein Fisch!', 'Und du kriechst unter den Tisch!', []);
    let [rounds, mixed] = [0, 0];
    for (let seed = 1; seed <= 60; seed++) {
      const game = new Game(realConfig(), seededRandom(seed), undefined, own);
      const anna = captain(game, 'Anna');
      Object.assign(anna, { x: 113 * 64, y: 126 * 64, sayings: [] });
      const npc = game.npcs.list[seed % 2 ? 0 : game.npcs.list.length - 1];
      if (!npc) throw new Error('kein Schiff');
      for (const other of game.npcs.list) if (other !== npc) Object.assign(other, { alive: false, respawnIn: 9999 });
      Object.assign(npc, { alive: true, x: anna.x + 90, y: anna.y, hp: 1 });
      expect(game.boarding.start(anna).ok).toBe(true);
      const seen: string[] = [];
      while (game.boarding.current(anna)) {
        const duel = game.boarding.current(anna) as DuelInfo;
        const mine = own.list.find((one) => one.taunt === duel.taunt);
        rounds++;
        expect(duel.by).toBe(mine?.by ?? '');
        expect(new Set(duel.answers).size).toBe(3);
        const right = mine?.answer ?? sayings.find((one) => one.taunt === duel.taunt)?.answer;
        if (mine) {
          mixed++;
          for (const answer of duel.answers) if (answer !== right) expect(soundsAlike(answer, duel.taunt)).toBe(false);
        }
        seen.push(duel.taunt);
        expect(game.boarding.answer(anna, duel.round, duel.answers.indexOf(right ?? ''))).toBe(true);
      }
      expect(new Set(seen).size).toBe(seen.length);
      expect(anna.sayings.sort()).toEqual(seen.map((taunt) => [...sayings, ...own.list].find((one) => one.taunt === taunt)?.id).sort());
    }
    // Etwa jede dritte Runde.
    expect(mixed / rounds).toBeGreaterThan(0.2);
    expect(mixed / rounds).toBeLessThan(0.5);
  });

  it('liegen in einer eigenen Datei und überleben Neustart, neues Spiel und kaputte Dateien', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sprueche-'));
    const start = () => startServer({ config: testConfig(), clientDir: dir, host: '127.0.0.1', port: 0, saveFile: join(dir, 'spielstand.json') });
    let server = await start();
    server.game.addSaying(captain(server.game, 'Anna'), TAUNT, ANSWER);
    // Gespeichert wird sofort, nicht erst mit dem Spielstand.
    expect(readFileSync(join(dir, 'sprueche.json'), 'utf8')).toContain(TAUNT);
    const anna = server.game.onlinePlayers()[0] as Player;
    anna.sayings = ['eigen_1'];
    server.game.dirty = true;
    await server.stop();

    server = await start();
    expect(server.game.own.list).toHaveLength(1);
    const again = server.game.exportState() as { players: { sayings: string[] }[] };
    expect(again.players[0]?.sayings).toEqual(['eigen_1']);
    await server.stop();

    writeFileSync(join(dir, 'sprueche.json'), '{kaputt');
    server = await start();
    expect(server.game.own.list).toHaveLength(0);
    await server.stop();
  });
});
