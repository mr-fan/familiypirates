import { describe, expect, it } from 'vitest';
import { buildScenery, pier } from '../client/src/scenery.ts';
import { damageState, shipFrame } from '../client/src/shipArt.ts';
import { Grid, buildMapTiles, interiorGrid, landGrid, zoneGrid, SHEET_TILES } from '../client/src/tiles.ts';
import { buildingPicture, shipPicture } from '../client/src/ui.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Game } from '../server/src/game.ts';
import { MAP_PIECES, MUSIC_OCCASIONS, NATIONS, SCENE_PICTURES, type ShipInfo } from '../shared/protocol.ts';
import { chooseOccasion } from '../client/src/musicChoice.ts';
import { MUSIC_FILE_PATTERN } from '../server/src/config.ts';
import { projectRoot, realConfig, seededRandom } from './helpers.ts';

const game = new Game(realConfig(), seededRandom(1));
const world = game.world.info;
const land = landGrid(world);
const assets = join(projectRoot, 'client', 'public', 'assets');
const atlas = (name: string): Set<string> =>
  new Set(Object.keys((JSON.parse(readFileSync(join(assets, 'piratenspiel', 'atlas', '1x', `${name}.json`), 'utf8')) as { frames: object }).frames));

describe('Landschaft', () => {
  it('liegt nur im Inselinneren und ist überall zwei Kacheln breit', () => {
    const interior = interiorGrid(land);
    for (const kind of ['dschungel', 'savanne', 'sumpf', 'teich'] as const) {
      const zone = zoneGrid(world, kind, interior);
      let count = 0;
      for (let y = 0; y < world.height; y++) {
        for (let x = 0; x < world.width; x++) {
          if (!zone.has(x, y)) continue;
          count++;
          expect(interior.has(x, y)).toBe(true);
          // Jede Kachel gehört zu einem vollen Viereck aus 2 x 2 Kacheln.
          const block = [
            [0, 0],
            [-1, 0],
            [0, -1],
            [-1, -1],
          ].some(([dx, dy]) => [0, 1].every((i) => [0, 1].every((j) => zone.has(x + (dx ?? 0) + i, y + (dy ?? 0) + j))));
          expect(block, `${kind} bei ${x}, ${y}`).toBe(true);
        }
      }
      expect(count, kind).toBeGreaterThan(20);
    }
  });

  it('bekommt eigene Kachelnummern je Art und verdrängt die kleinen Pflanzen', () => {
    const tiles = buildMapTiles(world, game.ports, land);
    const offsets = new Set<number>();
    for (let y = 0; y < world.height; y++) {
      for (let x = 0; x < world.width; x++) {
        const zone = tiles.zones[y]?.[x] ?? 0;
        if (!zone) continue;
        offsets.add(Math.floor((zone - 1) / SHEET_TILES));
        expect(game.world.isLand(x, y)).toBe(true);
        const top = tiles.top[y]?.[x] ?? 0;
        // Auf Landschaftsflächen stehen höchstens Festungen, keine Kenney-Pflanzen.
        if (top) expect([77, 78, 93, 94]).toContain(top);
      }
    }
    expect([...offsets].sort()).toEqual([1, 2, 3, 4]);
  });

  it('malt die Festung der Pirateninsel nicht aus Kacheln', () => {
    const tortuga = game.ports.find((p) => p.id === 'tortuga');
    if (!tortuga) throw new Error('Tortuga fehlt');
    const tiles = buildMapTiles(world, game.ports, land, new Set(['tortuga']));
    expect([77, 78, 93, 94]).not.toContain(tiles.top[tortuga.fort.y]?.[tortuga.fort.x]);
  });
});

describe('Berge, Bäume und Städte', () => {
  const bays = game.economy.bayInfos();
  const props = buildScenery(world, game.ports, bays, land, 'tortuga');
  const objekte = atlas('objekte');
  const gebaeude = atlas('gebaeude');

  it('benutzt nur Bilder, die es im Paket gibt', () => {
    expect(props.length).toBeGreaterThan(150);
    for (const prop of props) {
      expect((prop.atlas === 'objekte' ? objekte : gebaeude).has(prop.frame), `${prop.atlas}/${prop.frame}`).toBe(true);
    }
  });

  it('stellt alles außer Stegen an Land', () => {
    for (const prop of props) {
      if (prop.frame.startsWith('steg_') || prop.frame.startsWith('kai_')) continue;
      expect(game.world.isLandAt(prop.x, prop.y), `${prop.frame} bei ${Math.round(prop.x)}, ${Math.round(prop.y)}`).toBe(true);
    }
  });

  it('baut an den Häfen der Nationen eine Stadt mit Kirche und Markt', () => {
    for (const port of game.ports.filter((p) => p.view !== 'piratennest')) {
      const near = props.filter(
        (p) => p.atlas === 'gebaeude' && Math.hypot(p.x - (port.fort.x + 1) * 64, p.y - (port.fort.y + 1) * 64) < 6 * 64,
      );
      expect(near.map((p) => p.frame), port.name).toContain('kirche');
      expect(near.length, port.name).toBeGreaterThanOrEqual(4);
    }
  });

  it('hält Festungen und Buchten frei', () => {
    const blockers = props.filter((p) => !p.frame.startsWith('steg_') && !p.frame.startsWith('kai_'));
    for (const port of game.ports) {
      for (const prop of blockers) {
        const inside = prop.x > port.fort.x * 64 && prop.x < (port.fort.x + 2) * 64 && prop.y > port.fort.y * 64 && prop.y < (port.fort.y + 2) * 64;
        expect(inside, `${prop.frame} auf der Festung von ${port.name}`).toBe(false);
      }
    }
    for (const bay of bays) {
      for (const prop of blockers) {
        const inside = prop.x > bay.plot.x * 64 && prop.x < (bay.plot.x + 2) * 64 && prop.y > bay.plot.y * 64 && prop.y < (bay.plot.y + 1) * 64;
        expect(inside, `${prop.frame} auf dem Bauplatz von ${bay.name}`).toBe(false);
      }
    }
  });

  it('lässt die Schatzorte frei und hat für jeden ein Bild', () => {
    expect(world.landmarks.length).toBeGreaterThan(5);
    for (const landmark of world.landmarks) {
      expect(objekte.has(landmark.sprite), landmark.id).toBe(true);
      expect(game.world.isLandAt(landmark.x * 64, landmark.y * 64), landmark.id).toBe(true);
      for (const prop of props) {
        if (prop.frame.startsWith('steg_') || prop.frame.startsWith('kai_')) continue;
        expect(Math.hypot(prop.x - landmark.x * 64, prop.y - landmark.y * 64), `${prop.frame} bei ${landmark.id}`).toBeGreaterThan(48);
      }
      // Die Hinweise bleiben auf dem Server.
      expect(Object.keys(landmark).sort()).toEqual(['id', 'name', 'sprite', 'x', 'y']);
    }
  });

  it('sieht bei jedem Aufruf gleich aus', () => {
    expect(buildScenery(world, game.ports, bays, land, 'tortuga')).toEqual(props);
  });

  it('legt Stege von der Küste aus ins Wasser', () => {
    const grid = new Grid(10, 10);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 10; x++) grid.set(x, y);
    const parts = pier(grid, 64, { x: 320, y: 128 }, { x: 320, y: 520 }, 'objekte', 'steg_senkrecht', 3);
    expect(parts).toHaveLength(3);
    for (const part of parts) {
      expect(part.y).toBeGreaterThan(4 * 64 - 1);
      expect(part.x).toBeCloseTo(320);
    }
  });
});

describe('Bilder', () => {
  const schiffe = atlas('schiffe');
  const kenney = readFileSync(join(assets, 'kenney_pirate_pack', 'Spritesheet', 'shipsMiscellaneous_sheet.xml'), 'utf8');
  const nationen = atlas('../../nationen/1x/nationen');
  const info = (model: ShipInfo['model'], kind: ShipInfo['kind'], look = 0, nation: ShipInfo['nation'] = ''): ShipInfo => ({
    id: 1,
    name: 'x',
    kind,
    look,
    model,
    nation,
    maxHp: 100,
  });

  it('gibt es für jedes Schiff in jedem Zustand', () => {
    const cases: ShipInfo[] = [
      info('schaluppe', 'player', 0),
      info('brigg', 'player', 1),
      info('fregatte', 'player', 2),
      info('handelsschiff', 'merchant'),
      info('brigg', 'pirate'),
      info('fregatte', 'patrol'),
      info('schatzgaleone', 'merchant'),
      info('piratenkoenig', 'pirate'),
    ];
    for (const ship of cases) {
      for (let state = 0; state <= 3; state++) {
        const art = shipFrame(ship, state);
        const found = art.key === 'schiffe' ? schiffe.has(art.frame) : kenney.includes(`name="${art.frame}"`);
        expect(found, `${art.key}/${art.frame}`).toBe(true);
      }
    }
    expect(shipFrame(info('schaluppe', 'player', 1), 0).frame).toBe('schaluppe_blau');
    expect(shipFrame(info('fregatte', 'patrol'), 3).frame).toBe('fregatte_gruen_wrack');
    expect(shipFrame(info('brigg', 'pirate'), 0).frame).toBe('ship (2).png');
  });

  it('gibt Patrouillen das Schiff ihrer Nation', () => {
    for (const nation of NATIONS) {
      for (const model of ['schaluppe', 'brigg', 'fregatte', 'handelsschiff'] as const) {
        for (let state = 0; state <= 3; state++) {
          const art = shipFrame(info(model, 'patrol', 0, nation), state);
          expect(art.key).toBe('nationen');
          expect(nationen.has(art.frame), art.frame).toBe(true);
        }
      }
      for (let n = 1; n <= 4; n++) expect(nationen.has(`flagge_${nation}_${n}`)).toBe(true);
    }
    expect(shipFrame(info('fregatte', 'patrol', 0, 'spanien'), 1).frame).toBe('fregatte_spanien_beschaedigt');
    // Die Patrouillen der echten Karte fahren unter der Flagge ihres Hafens.
    const sea = new Game(realConfig(), seededRandom(3));
    // Die Computerschiffe laufen nach und nach aus.
    for (let i = 0; i < 60 * sea.tickRate; i++) sea.step();
    const patrols = sea.shipInfos().filter((ship) => ship.kind === 'patrol');
    expect(patrols.map((ship) => ship.nation).sort()).toEqual(sea.ports.map((port) => port.flag).sort());
    // Handelsschiffe fahren unter der Flagge des Hafens, aus dem sie auslaufen. Piraten haben keine.
    const merchants = sea.shipInfos().filter((ship) => ship.kind === 'merchant');
    expect(merchants.length).toBeGreaterThan(0);
    expect(merchants.every((ship) => ship.nation !== '' && ship.name.startsWith('Handelsschiff '))).toBe(true);
    expect(sea.shipInfos().filter((ship) => ship.kind === 'pirate').every((ship) => ship.nation === '')).toBe(true);
  });

  it('hat für vier Kapitäne vier Farben', () => {
    const config = realConfig();
    expect(config.game.maxPlayers).toBe(4);
    const sea = new Game(config, seededRandom(2));
    const looks = ['Anna', 'Ben', 'Carla', 'Papa'].map((name) => {
      const result = sea.join(name);
      if (!result.ok) throw new Error(`Anmeldung abgelehnt: ${result.code}`);
      return result.player.look;
    });
    expect(looks).toEqual([0, 1, 2, 3]);
    expect(sea.join('Fünfter')).toEqual({ ok: false, code: 'full' });
    const frames = looks.map((look) => shipFrame(info('schaluppe', 'player', look), 0).frame);
    expect(frames).toEqual(['schaluppe_rot', 'schaluppe_blau', 'schaluppe_gelb', 'schaluppe_gruen']);
    for (const frame of frames) expect(schiffe.has(frame), frame).toBe(true);
    // Für jeden gibt es eine Bucht.
    expect(new Set(sea.economy.bayInfos().filter((bay) => bay.ownerId !== 0).map((bay) => bay.id)).size).toBe(4);
  });

  it('zeigt mit dem Schaden den passenden Zustand', () => {
    expect([1, 0.7, 0.5, 0.2].map(damageState)).toEqual([0, 0, 1, 2]);
  });

  it('gibt es als Datei für jedes Gebäude, jede Stufe und jedes Schiff der Werft', () => {
    const file = (url: string): string => join(projectRoot, 'client', 'public', decodeURIComponent(url));
    for (const building of game.economy.buildingOptions) {
      for (let level = 0; level <= building.levels.length; level++) {
        const url = buildingPicture(building.id, level);
        expect(url, building.id).not.toBe('');
        expect(existsSync(file(url)), url).toBe(true);
      }
    }
    for (const offer of game.economy.shipOffers) {
      for (const [name, number] of [['rot', 3], ['blau', 5], ['gelb', 6]] as const) {
        const url = shipPicture(offer.model, name, number);
        expect(existsSync(file(url)), url).toBe(true);
      }
    }
    for (const good of game.goods) {
      expect(existsSync(join(assets, 'piratenspiel', 'einzeln', 'PNG', 'symbole', `symbol_${good.symbol}.png`)), good.id).toBe(true);
    }
    for (const scene of ['titel', 'bucht', 'hafen', 'taverne', 'gouverneur', 'piratenkoenig', 'stadt_england', 'stadt_spanien', 'stadt_piratennest', ...SCENE_PICTURES]) {
      expect(existsSync(join(assets, 'szenen', `${scene}.jpg`)), scene).toBe(true);
    }
    // Schatzkarte: Bilder der drei Teile und alles, was die Szene dazu zeigt.
    for (let piece = 1; piece <= MAP_PIECES; piece++) {
      expect(existsSync(join(assets, 'piratenspiel', 'einzeln', 'PNG', 'schatz', `kartenteil_${piece}.png`))).toBe(true);
    }
    for (const frame of ['flaschenpost', 'schatzkreuz', 'truhe_offen']) expect(atlas('objekte').has(frame), frame).toBe(true);
    for (const symbol of ['karte', 'fernrohr', 'piratenkoenig']) {
      expect(existsSync(join(assets, 'piratenspiel', 'einzeln', 'PNG', 'symbole', `symbol_${symbol}.png`)), symbol).toBe(true);
    }
  });
});

describe('Ton', () => {
  it('wählt die Musik nach dem Dringendsten: Überfall, Kampf, Landgang, böser Pirat, See', () => {
    const calm = { boss: 'quiet', fighting: false, ashore: null } as const;
    expect(chooseOccasion(calm)).toBe('sea');
    expect(chooseOccasion({ ...calm, ashore: 'tavern' })).toBe('tavern');
    expect(chooseOccasion({ ...calm, ashore: 'port' })).toBe('port');
    expect(chooseOccasion({ ...calm, ashore: 'bay' })).toBe('bay');
    expect(chooseOccasion({ ...calm, boss: 'sailing' })).toBe('boss');
    // Wer im Hafen ist, hört den Hafen, auch wenn draußen der böse Pirat segelt.
    expect(chooseOccasion({ boss: 'sailing', fighting: false, ashore: 'port' })).toBe('port');
    expect(chooseOccasion({ boss: 'sailing', fighting: true, ashore: null })).toBe('battle');
    expect(chooseOccasion({ boss: 'raiding', fighting: true, ashore: 'tavern' })).toBe('raid');
    expect(chooseOccasion({ ...calm, boss: 'defeated' })).toBe('sea');
  });

  it('hat für jeden Anlass Musik eingetragen, und die Geräusche liegen im Projekt', () => {
    const music = realConfig().music;
    for (const occasion of MUSIC_OCCASIONS) {
      expect(music[occasion].length, occasion).toBeGreaterThan(0);
      for (const name of music[occasion]) expect(MUSIC_FILE_PATTERN.test(name), name).toBe(true);
    }
    const source = readFileSync(join(projectRoot, 'client', 'src', 'sound.ts'), 'utf8');
    // Jede Datei, die sound.ts nennt, muss da sein: `${KENNEY}/name` liegt in ton/kenney, `${GAME}/name` in sounds.
    const dirs: Record<string, string[]> = { KENNEY: ['ton', 'kenney'], GAME: ['sounds'] };
    const files = [...source.matchAll(/`\$\{(KENNEY|GAME)\}\/([A-Za-z0-9_]+)`/g)].map((m) => ({ dir: dirs[m[1] ?? ''] ?? [], name: m[2] ?? '' }));
    expect(files.length).toBeGreaterThan(40);
    for (const file of files) expect(existsSync(join(assets, ...file.dir, `${file.name}.ogg`)), file.name).toBe(true);
    // Und umgekehrt: Im Ordner liegt nichts, was nicht benutzt wird.
    const used = new Set(files.map((file) => file.name));
    for (const dir of Object.values(dirs)) {
      for (const name of readdirSync(join(assets, ...dir))) {
        if (name.endsWith('.ogg')) expect(used.has(name.slice(0, -4)), `${name} wird nicht benutzt`).toBe(true);
      }
    }
    // Die 45 Geräusche des Projektinhabers sind alle eingebaut.
    expect(files.filter((file) => file.dir[0] === 'sounds')).toHaveLength(45);
    // Die Musikdateien selbst gehören nicht ins Repository (Lizenz), nur der Hinweis dazu.
    expect(readFileSync(join(projectRoot, '.gitignore'), 'utf8')).toContain('musik/*');
    expect(existsSync(join(projectRoot, 'musik', 'LIESMICH.md'))).toBe(true);
  });
});
