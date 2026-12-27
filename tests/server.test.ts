// Startet den echten Server und spricht über WebSocket mit ihm.

import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer, type RunningServer } from '../server/src/server.ts';
import { PROTOCOL_VERSION, type ServerMsg, type StateMsg, type WelcomeMsg } from '../shared/protocol.ts';
import { projectRoot, testConfig } from './helpers.ts';

let server: RunningServer;
const sockets: WebSocket[] = [];

beforeEach(async () => {
  server = await startServer({
    config: testConfig(),
    clientDir: join(projectRoot, 'client', 'dist'),
    host: '127.0.0.1',
    port: 0,
  });
});

afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  await server.stop();
});

interface Client {
  ws: WebSocket;
  messages: ServerMsg[];
  send(data: unknown): void;
  next<T extends ServerMsg['type']>(type: T, after?: number): Promise<Extract<ServerMsg, { type: T }>>;
}

async function connect(): Promise<Client> {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  sockets.push(ws);
  const messages: ServerMsg[] = [];
  const waiting: (() => void)[] = [];
  ws.on('message', (data) => {
    messages.push(JSON.parse(data.toString()) as ServerMsg);
    for (const wake of waiting.splice(0)) wake();
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  return {
    ws,
    messages,
    send: (data) => ws.send(typeof data === 'string' ? data : JSON.stringify(data)),
    async next(type, after = 0) {
      const deadline = Date.now() + 2000;
      for (;;) {
        const found = messages.slice(after).find((m) => m.type === type);
        if (found) return found as never;
        if (Date.now() > deadline) throw new Error(`Keine Nachricht "${type}" bekommen.`);
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          setTimeout(resolve, 100);
        });
      }
    },
  };
}

async function joinAs(name: string, token?: string): Promise<{ client: Client; welcome: WelcomeMsg }> {
  const client = await connect();
  client.send({ type: 'join', protocol: PROTOCOL_VERSION, name, token });
  return { client, welcome: await client.next('welcome') };
}

const closed = (ws: WebSocket): Promise<void> => new Promise((resolve) => ws.once('close', () => resolve()));

describe('Server', () => {
  it('bringt drei Kapitäne zusammen und meldet allen alle Schiffe', async () => {
    const anna = await joinAs('Anna');
    const ben = await joinAs('Ben');
    const papa = await joinAs('Papa');
    expect(anna.welcome.world.rows).toHaveLength(10);
    expect(papa.welcome.ships.map((p) => p.name)).toEqual(['Anna', 'Ben', 'Papa']);

    for (const { client } of [anna, ben, papa]) {
      // Die erste Meldung nach Papas Anmeldung enthält alle drei Schiffe.
      const deadline = Date.now() + 2000;
      let ids: number[] = [];
      while (ids.length < 3 && Date.now() < deadline) {
        const state = await client.next('state', client.messages.length);
        ids = state.ships.map((s) => s.id).sort();
      }
      expect(ids).toEqual([1, 2, 3]);
    }
  });

  it('bewegt ein Schiff nur über Eingaben', async () => {
    const { client, welcome } = await joinAs('Anna');
    const first = await client.next('state');
    const before = first.ships.find((s) => s.id === welcome.id);
    client.send({ type: 'input', rudder: 0, sails: 2 });
    await new Promise((r) => setTimeout(r, 600));
    const later = client.messages.filter((m): m is StateMsg => m.type === 'state').at(-1);
    const after = later?.ships.find((s) => s.id === welcome.id);
    expect(after?.v).toBeGreaterThan(20);
    expect(Math.hypot((after?.x ?? 0) - (before?.x ?? 0), (after?.y ?? 0) - (before?.y ?? 0))).toBeGreaterThan(3);
  });

  it('verkraftet Unsinn und läuft weiter', async () => {
    const { client } = await joinAs('Anna');
    const stranger = await connect();
    const junk = [
      'hallo',
      '{"type":"input","rudder":99,"sails":-4}',
      '{"type":"teleport","x":0,"y":0}',
      '{"__proto__":{"admin":true},"type":"input"}',
      '[]',
      'null',
      JSON.stringify({ type: 'join', protocol: PROTOCOL_VERSION, name: { $gt: '' } }),
      'x'.repeat(1500),
    ];
    for (const raw of junk) {
      client.send(raw);
      stranger.send(raw);
    }
    client.ws.send(Buffer.from([0, 1, 2, 3]));
    stranger.send({ type: 'input', rudder: 1, sails: 2 }); // Eingabe ohne Anmeldung
    await new Promise((r) => setTimeout(r, 200));

    expect(server.stats.dropped).toBeGreaterThanOrEqual(junk.length * 2);
    expect(server.game.onlinePlayers()).toHaveLength(1);
    const mark = client.messages.length;
    await client.next('state', mark);
  });

  it('trennt bei zu großen Nachrichten, ohne abzustürzen', async () => {
    const { client } = await joinAs('Anna');
    const stranger = await connect();
    const gone = closed(stranger.ws);
    stranger.send('x'.repeat(100_000));
    await gone;
    await client.next('state', client.messages.length);
  });

  it('lässt einen Kapitän aussteigen und wieder einsteigen', async () => {
    const anna = await joinAs('Anna');
    const ben = await joinAs('Ben');
    ben.client.send({ type: 'input', rudder: 0, sails: 2 });
    await new Promise((r) => setTimeout(r, 400));
    const position = { ...server.game.getPlayer(ben.welcome.id) };

    const gone = closed(ben.client.ws);
    ben.client.ws.close();
    await gone;
    await new Promise((r) => setTimeout(r, 150));
    expect(server.game.onlinePlayers().map((p) => p.name)).toEqual(['Anna']);
    const afterLeave = anna.client.messages.filter((m) => m.type === 'roster').at(-1);
    expect(afterLeave?.type === 'roster' && afterLeave.ships.map((p) => p.name)).toEqual(['Anna']);

    const back = await joinAs('Ben', ben.welcome.token);
    expect(back.welcome.id).toBe(ben.welcome.id);
    expect(back.welcome.token).toBe(ben.welcome.token);
    const now = server.game.getPlayer(ben.welcome.id);
    expect(now?.x).toBe(position.x);
    expect(now?.y).toBe(position.y);
    expect(server.game.onlinePlayers()).toHaveLength(2);
  });

  it('übergibt ein Schiff an ein neues Fenster und schließt das alte', async () => {
    const first = await joinAs('Anna');
    const gone = closed(first.client.ws);
    const second = await joinAs('Anna', first.welcome.token);
    await gone;
    expect(second.welcome.id).toBe(first.welcome.id);
    const error = await first.client.next('error');
    expect(error.code).toBe('replaced');
    await new Promise((r) => setTimeout(r, 100));
    // Das Schließen des alten Fensters darf den Kapitän nicht abmelden.
    expect(server.game.onlinePlayers()).toHaveLength(1);
  });

  it('meldet volle Karte, vergebene Namen und falsche Version', async () => {
    await joinAs('Anna');
    await joinAs('Ben');
    await joinAs('Papa');

    const fourth = await connect();
    fourth.send({ type: 'join', protocol: PROTOCOL_VERSION, name: 'Vierter' });
    expect((await fourth.next('error')).code).toBe('full');
    fourth.send({ type: 'join', protocol: PROTOCOL_VERSION, name: 'anna' });
    expect((await fourth.next('error', 1)).code).toBe('taken');
    fourth.send({ type: 'join', protocol: PROTOCOL_VERSION + 1, name: 'Neu' });
    expect((await fourth.next('error', 2)).code).toBe('version');
  });

  it('handelt im Hafen und meldet Gold und Ladung nur dem Händler', async () => {
    // Anna bekommt Startplatz 1 und liegt damit im Becken des Testhafens.
    const anna = await joinAs('Anna');
    const ben = await joinAs('Ben');
    expect(anna.welcome.you).toMatchObject({ gold: 100, cargo: {}, capacity: 10, wanted: false, crew: 10, bayId: 1 });
    expect(anna.welcome.ports.map((p) => p.id)).toEqual(['testhafen']);
    expect(anna.welcome.goods.map((g) => g.id)).toEqual(['holz', 'zucker']);

    anna.client.send({ type: 'trade', port: 'testhafen', good: 'holz', action: 'buy', amount: 4 });
    const you = await anna.client.next('you');
    expect(you.you).toMatchObject({ gold: 60, cargo: { holz: 4 }, capacity: 10 });

    // Ben liegt woanders: abgelehnt, sein Gold bleibt.
    ben.client.send({ type: 'trade', port: 'testhafen', good: 'holz', action: 'buy', amount: 1 });
    const failed = await ben.client.next('failed');
    expect(failed.text).toContain('zu weit');
    expect(server.game.getPlayer(ben.welcome.id)?.gold).toBe(100);
    expect(ben.client.messages.some((m) => m.type === 'you')).toBe(false);

    // Erfundene Felder wie "gold" oder "price" bewirken nichts.
    anna.client.send({ type: 'trade', port: 'testhafen', good: 'holz', action: 'sell', amount: 1, price: 9999, gold: 9999 });
    const after = await anna.client.next('you', anna.client.messages.indexOf(you) + 1);
    expect(after.you.gold).toBe(68);
  });

  it('baut, heuert an und zahlt ein, aber nur am richtigen Ort', async () => {
    // Anna startet im Hafenbecken des Testhafens. Dort liegt auch die Pirateninsel.
    const { client, welcome } = await joinAs('Anna');
    expect(welcome.bays.map((b) => [b.name, b.ownerName])).toEqual([
      ['Nordbucht', 'Anna'],
      ['Ostbucht', ''],
    ]);
    expect(welcome.upgrades.map((u) => u.id)).toContain('rumpf');
    expect(welcome.buildings.map((b) => b.id)).toEqual(['haupthaus', 'steg', 'lager', 'werft', 'taverne', 'tuerme', 'mauer']);
    expect(welcome.shipyard.map((o) => o.id)).toEqual(['test', 'gross']);
    expect(welcome.ships.find((s) => s.id === welcome.id)?.model).toBe('schaluppe');
    expect(welcome.island).toMatchObject({ portId: 'testhafen', level: 0 });
    expect(welcome.hirePrice).toBe(10);

    // Bauen geht nur in der eigenen Bucht.
    client.send({ type: 'build', id: 'haupthaus' });
    expect((await client.next('failed')).text).toContain('Bucht');

    // Schiff ausbauen im Hafen: Der Server meldet den neuen Stand und die neue Schiffsliste.
    client.send({ type: 'upgrade', id: 'kanonen' });
    const you = await client.next('you');
    expect(you.you).toMatchObject({ gold: 60, upgrades: { kanonen: 1 } });

    // Einzahlen: alle erfahren davon.
    const watcher = await joinAs('Ben');
    client.send({ type: 'donate', what: 'gold', amount: 25 });
    const island = await watcher.client.next('island');
    expect(island.island).toMatchObject({ have: { gold: 25 }, contributions: [{ name: 'Anna', gold: 25 }] });
    expect(server.game.getPlayer(welcome.id)?.gold).toBe(35);

    // In der Bucht: Haupthaus bauen, alle sehen es auf der Karte.
    const anna = server.game.getPlayer(welcome.id);
    if (anna) Object.assign(anna, { x: 640, y: 416, cargo: { holz: 2 } });
    client.send({ type: 'build', id: 'haupthaus', level: 3, gold: 0 });
    const bays = await watcher.client.next('bays', watcher.client.messages.length);
    expect(bays.bays[0]).toMatchObject({ ownerName: 'Anna', haupthaus: 1 });
    expect(anna?.gold).toBe(25);
  });

  it('meldet die Schatzkarte allen und die Hinweise nur dem Besitzer', async () => {
    // Ein eigener Server, auf dem nach einer Sekunde eine Suche beginnt.
    await server.stop();
    const config = testConfig();
    config.events.hunt.pauseSeconds = 1;
    server = await startServer({ config, clientDir: join(projectRoot, 'client', 'dist'), host: '127.0.0.1', port: 0 });

    const { client, welcome } = await joinAs('Anna');
    expect(welcome.quests).toMatchObject({ hunt: null, piecePrice: 40, rumours: [] });
    expect(welcome.you.map).toEqual({ hints: ['', '', ''], target: null });
    expect(welcome.world.landmarks.map((l) => l.id)).toEqual(['suedfels', 'westfels']);
    // Ohne Karte gibt es nichts zu graben.
    client.send({ type: 'dig' });
    expect((await client.next('failed')).text).toContain('Schatzkarte');

    const watcher = await joinAs('Ben');
    const started = await watcher.client.next('quests');
    expect(started.quests.hunt?.pieces.map((p) => p.where).sort()).toEqual(['bottle', 'bottle', 'tavern']);
    expect((await watcher.client.next('toast')).text).toContain('Schatzkarte');

    // Anna liegt im Hafen und kauft das Teil aus der Taverne.
    const seen = watcher.client.messages.length;
    client.send({ type: 'buyPiece' });
    const you = await client.next('you');
    expect(you.you.gold).toBe(60);
    expect(you.you.map.hints.filter((hint) => hint !== '')).toHaveLength(1);
    const update = await watcher.client.next('quests', seen);
    expect(update.quests.hunt?.pieces.find((p) => p.where === 'player')).toMatchObject({ holderName: 'Anna' });
    // Ben erfährt, wer das Teil hat, aber weder Hinweis noch Ort.
    const forBen = JSON.stringify(watcher.client.messages);
    expect(forBen).not.toContain('auf der Testinsel');
    expect(forBen).not.toContain('"target":{');

    // Weitergeben geht nur, wenn die Schiffe nah beieinander liegen.
    const piece = you.you.map.hints.findIndex((hint) => hint !== '');
    client.send({ type: 'givePiece', piece, to: watcher.welcome.id });
    expect((await client.next('failed', client.messages.length)).text).toContain('zu weit');
    const anna = server.game.getPlayer(welcome.id);
    const ben = server.game.getPlayer(watcher.welcome.id);
    if (anna && ben) Object.assign(ben, { x: anna.x + 80, y: anna.y });
    client.send({ type: 'givePiece', piece, to: watcher.welcome.id });
    const got = await watcher.client.next('you', seen);
    expect(got.you.map.hints[piece]).not.toBe('');
  });

  it('liefert die Karte zum Ausdrucken als PDF', async () => {
    await server.stop();
    const clientDir = mkdtempSync(join(tmpdir(), 'piraten-client-'));
    writeFileSync(join(clientDir, 'karte.pdf'), '%PDF-');
    server = await startServer({ config: testConfig(), clientDir, host: '127.0.0.1', port: 0 });
    const answer = await fetch(`http://127.0.0.1:${server.port}/karte.pdf`);
    expect([answer.status, answer.headers.get('content-type'), await answer.text()]).toEqual([200, 'application/pdf', '%PDF-']);
    expect(existsSync(join(projectRoot, 'client', 'public', 'druck', 'piratenkarte_a3.pdf'))).toBe(true);
  });

  it('liefert Musik nur aus dem Musikordner, meldet nur vorhandene Stücke und kann Teilabrufe', async () => {
    await server.stop();
    const musicDir = mkdtempSync(join(tmpdir(), 'piraten-musik-'));
    writeFileSync(join(musicDir, 'meer.mp3'), 'abcdefghij');
    writeFileSync(join(musicDir, 'geheim.txt'), 'nicht in der Liste');
    server = await startServer({ config: testConfig(), clientDir: join(projectRoot, 'client', 'dist'), host: '127.0.0.1', port: 0, musicDir });

    // In music.json stehen drei Stücke, nur eines liegt im Ordner.
    const { welcome } = await joinAs('Anna');
    expect(welcome.music).toEqual({ sea: ['meer.mp3'], port: [], tavern: [], bay: [], battle: [], boss: [], raid: [] });

    const base = `http://127.0.0.1:${server.port}`;
    const whole = await fetch(`${base}/musik/meer.mp3`);
    expect([whole.status, whole.headers.get('content-type'), await whole.text()]).toEqual([200, 'audio/mpeg', 'abcdefghij']);
    const part = await fetch(`${base}/musik/meer.mp3`, { headers: { Range: 'bytes=2-5' } });
    expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, 'bytes 2-5/10', 'cdef']);
    const tail = await fetch(`${base}/musik/meer.mp3`, { headers: { Range: 'bytes=-3' } });
    expect([tail.status, await tail.text()]).toEqual([206, 'hij']);
    expect((await fetch(`${base}/musik/meer.mp3`, { headers: { Range: 'bytes=50-60' } })).status).toBe(416);
    expect((await fetch(`${base}/musik/fehlt.mp3`)).status).toBe(404);

    // Nichts außerhalb des Musikordners, auch nicht mit Tricks in der Adresse.
    for (const path of ['/musik/../package.json', '/musik/%2e%2e/package.json', '/musik/..%2fpackage.json']) {
      const status = await new Promise<number>((resolve, reject) => {
        get({ host: '127.0.0.1', port: server.port, path }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }).on('error', reject);
      });
      expect([403, 404], path).toContain(status);
    }
  });

  it('gibt ein Signal an alle Kapitäne weiter, auch an den, der ruft', async () => {
    const anna = await joinAs('Anna');
    const ben = await joinAs('Ben');
    anna.client.send({ type: 'signal', kind: 'help' });
    for (const { client } of [anna, ben]) {
      expect(await client.next('signal')).toMatchObject({ type: 'signal', from: anna.welcome.id, name: 'Anna', kind: 'help' });
    }
    // Unsinn und zu schnelle Rufe kommen nirgends an.
    const before = ben.client.messages.filter((m) => m.type === 'signal').length;
    anna.client.send({ type: 'signal', kind: 'fluch' });
    anna.client.send({ type: 'signal', kind: 'come' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(ben.client.messages.filter((m) => m.type === 'signal')).toHaveLength(before);
  });

  it('liefert die Webseite aus und nichts außerhalb davon', async () => {
    const base = `http://127.0.0.1:${server.port}`;
    const index = await fetch(`${base}/`);
    // 200, wenn die Seite gebaut ist, sonst der Hinweis auf "npm run build".
    expect([200, 503]).toContain(index.status);
    // fetch würde ".." schon selbst auflösen, deshalb hier eine rohe Anfrage.
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/build/..%2f..%2fpackage.json']) {
      const status = await new Promise<number>((resolve, reject) => {
        get({ host: '127.0.0.1', port: server.port, path }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }).on('error', reject);
      });
      expect(status).toBe(403);
    }
    expect((await fetch(`${base}/gibt-es-nicht.png`)).status).toBe(404);
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
  });
});
