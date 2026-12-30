// Die Spielszene: Meer, Inseln, Landschaft, Städte, Buchten, Schiffe, Kugeln,
// Kamera und Tastatur. Phaser zeigt nur an. Wo die Schiffe sind und wer
// trifft, bestimmt allein der Server.

import * as Phaser from 'phaser';
import {
  SIGNALS,
  SIGNAL_TEXT,
  ZONE_KINDS,
  type BayInfo,
  type FxMsg,
  type LandmarkInfo,
  type PortInfo,
  type Rudder,
  type ShipInfo,
  type ShipState,
} from '../../../shared/protocol.ts';
import type { BayPanel } from '../bayPanel.ts';
import type { View } from '../interpolation.ts';
import { createMapLayers, createWaterTexture } from '../mapArt.ts';
import type { MapPanel } from '../mapPanel.ts';
import type { ScenePanel } from '../scenePanel.ts';
import type { PortPanel } from '../portPanel.ts';
import type { RankPanel } from '../rankPanel.ts';
import { buildScenery, pier, type Prop } from '../scenery.ts';
import type { Session } from '../session.ts';
import type { Sound } from '../sound.ts';
import type { MenuPanel } from '../menuPanel.ts';
import type { FencePanel } from '../fencePanel.ts';
import type { PuzzlePanel } from '../puzzlePanel.ts';
import type { CardPanel } from '../cardPanel.ts';
import type { HideoutHint } from '../hideoutHint.ts';
import { SeaThings } from '../seaThings.ts';
import { EncounterArt, loadEncounters } from '../encounterArt.ts';
import { destination, type MarketHint } from '../contractBoard.ts';
import type { ChartPanel } from '../chartPanel.ts';
import type { LogPanel } from '../logPanel.ts';
import { prefs } from '../prefs.ts';
import { chooseOccasion } from '../musicChoice.ts';
import { rushOf, ShipNoises } from '../seaSound.ts';
import { EXTRA_SHIPS, KENNEY_SHIPS, NATION_SHIPS, WRECK, colorOf, damageState, shipFrame } from '../shipArt.ts';
import { placeFlag } from '../flagArt.ts';
import { FORT_TILES, buildMapTiles, landGrid, sheetPosition, type Grid } from '../tiles.ts';

const KENNEY = 'assets/kenney_pirate_pack';
const EXTRA = 'assets/piratenspiel';

// Die Schiffsbilder zeigen mit dem Bug nach unten, Kurs 0 heißt aber "nach Osten".
const SPRITE_TURN = -Math.PI / 2;
const SHIP_SCALE = 0.8;
const BAR_WIDTH = 46;

const MAP_WIDTH = 320;
/** Die Hafeneinfahrt erklingt höchstens so oft (Millisekunden), auch wenn jemand am Beckenrand hin- und herfährt. */
const ARRIVAL_PAUSE_MS = 20_000;
/** Höhe der Flagge neben dem Namen eines Kapitäns (Pixel). */
const SHIP_FLAG_HEIGHT = 32;
/** So lange steht ein Ruf als Sprechblase über dem Schiff und blinkt auf der kleinen Seekarte (Millisekunden). */
const SIGNAL_BUBBLE_MS = 6000;
const SIGNAL_MAP_MS = 15_000;
/** So weit neben der Schiffsmitte sitzen die Punkte, die zeigen, ob die Breitseiten geladen sind (Pixel). */
const RELOAD_DOT_DISTANCE = 46;
/**
 * Die Karte ist in Felder dieser Kantenlänge geteilt (Pixel). Bäume, Häuser und
 * Namen werden nur in den Feldern gezeichnet, die gerade im Bild sind. Auf der
 * großen Karte wären sonst in jedem Bild Tausende unsichtbare Dinge zu prüfen.
 */
const CHUNK = 1024;
/** So weit über den Bildrand hinaus bleibt alles sichtbar (große Bilder wie Berge). */
const CHUNK_MARGIN = 280;
const MARGIN = 14;
const RELOAD_WIDTH = 130;

/** Mauerstufe 2 ist die Steinmauer aus dem Kenney-Paket: Kachel 76 ist ihr Tor. */
const STONE_GATE_TILE = 76;

/** Der Hinweis erscheint erst etwas innerhalb der Reichweite, damit der Server sicher zustimmt. */
const TRADE_RANGE_MARGIN = 12;
/** Eine Flaschenpost erscheint auf der Seekarte, sobald der Ausguck sie sehen kann (Pixel). */
const BOTTLE_SIGHT = 1500;
/** So nah an einem Kapitän verschwindet Treibgut, wenn er es auffischt (Pixel, etwas mehr als die Reichweite auf dem Server). */
const FLOTSAM_REACH = 140;

/** So weit weg (Pixel) hört man Wal, Geisterschiff oder die Rufe vom Floß nicht mehr. */
const ENCOUNTER_HEARING = 1500;
const DEPTH_SEA = 0;
const DEPTH_DOCK = 1;
const DEPTH_SHALLOW = 2;
const DEPTH_LAND = 3;
const DEPTH_ZONES = 3.5;
const DEPTH_ON_LAND = 4;
/** Bäume, Häuser und Berge: je weiter unten im Bild, desto weiter vorn. */
const DEPTH_PROPS = 5;
const DEPTH_MAP_NAME = 7;
const DEPTH_WAKE = 8;
const DEPTH_WRECK = 9;
const DEPTH_SHIP = 10;
const DEPTH_LABEL = 12;
const DEPTH_BALL = 13;
const DEPTH_FX = 14;
const DEPTH_HUD = 100;

const TEXT_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif',
  fontSize: '18px',
  fontStyle: 'bold',
  color: '#ffffff',
  stroke: '#1d4f6e',
  strokeThickness: 4,
};

interface ShipView {
  sprite: Phaser.GameObjects.Image;
  wake: Phaser.GameObjects.Sprite;
  /** Feuer an Deck, solange das Schiff stark beschädigt ist. */
  fire: Phaser.GameObjects.Sprite | null;
  label: Phaser.GameObjects.Text;
  /** Nur bei Kapitänen: die Flagge neben dem Namen und der Name des Schiffs darunter. */
  flag: Phaser.GameObjects.Image | null;
  title: Phaser.GameObjects.Text | null;
  bar: Phaser.GameObjects.Graphics;
  info: ShipInfo;
  /** Zuletzt gezeigter Schadenszustand und Rumpf, um nur bei Änderung neu zu malen. */
  state: number;
  hp: number;
}

export class SeaScene extends Phaser.Scene {
  private readonly session: Session;
  private readonly trade: PortPanel;
  private readonly bay: BayPanel;
  private readonly map: MapPanel;
  private readonly scenes: ScenePanel;
  private readonly rank: RankPanel;
  private readonly sounds: Sound;
  private readonly menu: MenuPanel;
  private readonly hideout: HideoutHint;
  private readonly chart: ChartPanel;
  private readonly logbook: LogPanel;
  /** Die Lade-Anzeige am eigenen Schiff: ein Punkt je Breitseite. */
  private reloadDots!: Phaser.GameObjects.Graphics;
  private ownHeading = 0;
  /** In welchem Hafenbecken das eigene Schiff zuletzt lag: leer = offene See, null = noch unbekannt oder gesunken. */
  private basinPort: string | null = null;
  private arrivedAt = -ARRIVAL_PAUSE_MS;
  /** Sprechblasen über Schiffen, deren Kapitän gerade etwas gerufen hat. */
  private readonly bubbles = new Map<number, Phaser.GameObjects.Text>();
  private ownAfloat = false;
  /** Solange das Menü offen ist, gehören die Tasten dem Menü. */
  private keysOff = false;
  /** Feste Dinge auf der Karte, nach Feldern sortiert, und welche Felder gerade zu sehen sind. */
  private readonly chunks = new Map<number, { setVisible(value: boolean): unknown }[]>();
  private shownChunkKeys: number[] = [];
  private shownChunkRange = '';
  private shownKeyHelp = prefs.keyHelp;
  /** Wann das eigene Schiff zuletzt getroffen wurde und wie viel Rumpf es da hatte. Für die Kampfmusik. */
  private hitAt = -Infinity;
  private lastOwnHp = -1;
  /** Wo das eigene Schiff zuletzt war: Von dort aus hört man die Geräusche. */
  private ear = { x: 0, y: 0 };
  /** Knarrendes Holz und Segel des eigenen Schiffs. */
  private readonly shipNoises = new ShipNoises();
  private readonly ships = new Map<number, ShipView>();
  /** Flaschenpost im Meer und das Kreuz am Schatzort. Wird neu aufgebaut, wenn sich etwas ändert. */
  private questObjects: Phaser.GameObjects.GameObject[] = [];
  private seaThings!: SeaThings;
  /** Delfine, Wal, Schiffbrüchige, Marktschiff, Geisterschiff und das Wetter. */
  encounters!: EncounterArt;
  private readonly fence: FencePanel;
  private readonly puzzle: PuzzlePanel;
  private readonly cards: CardPanel;
  private readonly market: MarketHint;
  /** Goldener Pfeil am eigenen Schiff: Dort geht es zum Ziel des Auftrags oder der Wettfahrt. */
  private goalArrow!: Phaser.GameObjects.Triangle;
  private shownQuestsVersion = -1;
  private shownTarget = '';
  private readonly balls = new Map<number, Phaser.GameObjects.Image>();
  /** Alles, was für die Buchten und die Inselfestung gemalt wurde. Wird bei Änderungen neu aufgebaut. */
  private bayObjects: Phaser.GameObjects.GameObject[] = [];
  private islandObject: Phaser.GameObjects.Image | null = null;
  private shownBaysVersion = -1;
  private shownIslandLevel = -1;
  private land!: Grid;
  private keys!: Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

  private wantedText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private playersText!: Phaser.GameObjects.Text;
  private playersDots!: Phaser.GameObjects.Graphics;
  private mapBack!: Phaser.GameObjects.Image;
  private mapDots!: Phaser.GameObjects.Graphics;
  private windRose!: Phaser.GameObjects.Image;
  private windArrow!: Phaser.GameObjects.Image;
  private windText!: Phaser.GameObjects.Text;
  private reloadBars!: Phaser.GameObjects.Graphics;
  private reloadLeftText!: Phaser.GameObjects.Text;
  private reloadRightText!: Phaser.GameObjects.Text;
  private mapScale = 1;
  private mapHeight = 0;
  private shownRosterVersion = -1;

  constructor(session: Session, trade: PortPanel, bay: BayPanel, map: MapPanel, scenes: ScenePanel, rank: RankPanel, sound: Sound, menu: MenuPanel, hideout: HideoutHint, chart: ChartPanel, logbook: LogPanel, market: MarketHint, fence: FencePanel, puzzle: PuzzlePanel, cards: CardPanel) {
    super('sea');
    this.session = session;
    this.trade = trade;
    this.bay = bay;
    this.map = map;
    this.scenes = scenes;
    this.rank = rank;
    this.sounds = sound;
    this.menu = menu;
    this.hideout = hideout;
    this.chart = chart;
    this.logbook = logbook;
    this.market = market;
    this.fence = fence;
    this.puzzle = puzzle;
    this.cards = cards;
  }

  preload(): void {
    this.load.atlasXML(
      KENNEY_SHIPS,
      `${KENNEY}/Spritesheet/shipsMiscellaneous_sheet.png`,
      `${KENNEY}/Spritesheet/shipsMiscellaneous_sheet.xml`,
    );
    this.load.image('tiles', `${KENNEY}/Tilesheet/tiles_sheet.png`);
    // Das Zusatzpaket: Schiffe, Gebäude, Landschaft, Symbole und Effekte.
    for (const atlas of [EXTRA_SHIPS, 'gebaeude', 'objekte', 'symbole', 'effekte']) {
      this.load.atlas(atlas, `${EXTRA}/atlas/1x/${atlas}.png`, `${EXTRA}/atlas/1x/${atlas}.json`);
    }
    for (const kind of ZONE_KINDS) this.load.image(`auflage_${kind}`, `${EXTRA}/landschaft/1x/auflage_${kind}.png`);
    this.load.animation('animationen', `${EXTRA}/animationen.json`);
    // Schiffe und Flaggen der vier Nationen.
    this.load.atlas(NATION_SHIPS, `${EXTRA}/nationen/1x/nationen.png`, `${EXTRA}/nationen/1x/nationen.json`);
    this.load.animation('nationen_anim', `${EXTRA}/nationen/animationen.json`);
    loadEncounters(this);
  }

  create(): void {
    const world = this.session.world;
    if (!world) throw new Error('Die Szene braucht die Karte vom Server.');
    const ts = world.tileSize;
    const width = world.width * ts;
    const height = world.height * ts;
    this.land = landGrid(world);
    const islandPort = this.session.island?.portId ?? null;

    createWaterTexture(this, 'tiles', 'water', ts);
    this.add.tileSprite(0, 0, width, height, 'water').setOrigin(0).setDepth(DEPTH_SEA);

    // Hafenbecken: Der helle Kreis zeigt, wo man an Land gehen kann und sicher ist.
    // Er liegt unter dem Land, deshalb ist nur der Teil im Wasser zu sehen.
    for (const port of this.session.ports) {
      const dock = this.add.graphics().setPosition(port.dock.x, port.dock.y).setDepth(DEPTH_DOCK);
      dock.fillStyle(0xffffff, 0.16).fillCircle(0, 0, this.session.tradeRange);
      dock.lineStyle(4, 0xffffff, 0.55).strokeCircle(0, 0, this.session.tradeRange);
      this.fixedThing(dock);
    }

    const withoutFort = new Set(islandPort ? [islandPort] : []);
    createMapLayers(
      this,
      ['tiles', ...ZONE_KINDS.map((kind) => `auflage_${kind}`)],
      buildMapTiles(world, this.session.ports, this.land, withoutFort),
      ts,
      { shallow: DEPTH_SHALLOW, land: DEPTH_LAND, zones: DEPTH_ZONES, top: DEPTH_ON_LAND },
    );

    // Berge, Bäume, Städte und Kais.
    for (const prop of buildScenery(world, this.session.ports, this.session.bays, this.land, islandPort)) this.fixedThing(this.addProp(prop));

    // Schatzorte: markante Punkte an der Küste. Wo gerade etwas liegt, verrät erst die Karte.
    for (const landmark of world.landmarks) {
      this.fixedThing(
        this.add
          .image(landmark.x * ts, landmark.y * ts, 'objekte', landmark.sprite)
          .setScale(0.85)
          .setDepth(DEPTH_PROPS + (landmark.y * ts) / 1_000_000),
      );
    }

    for (const label of world.labels) {
      const sea = label.kind === 'sea';
      this.fixedThing(
        this.add
          .text(label.x * ts, label.y * ts, label.name, {
            ...TEXT_STYLE,
            fontSize: sea ? '26px' : '20px',
            fontStyle: sea ? 'italic' : 'bold',
            stroke: sea ? '#3f8fb8' : '#2f6b3a',
          })
          .setOrigin(0.5)
          .setAlpha(sea ? 0.6 : 0.9)
          .setDepth(DEPTH_MAP_NAME),
      );
    }
    for (const port of this.session.ports) {
      const big = port.id === islandPort;
      this.fixedThing(
        this.add
          .text(
            (port.fort.x + FORT_TILES.length / 2) * ts,
            port.fort.y * ts - (big ? 52 : 12),
            port.name,
            { ...TEXT_STYLE, color: '#fff3a6', stroke: '#6b4420' },
          )
          .setOrigin(0.5)
          .setDepth(DEPTH_MAP_NAME),
      );
      // Über der Festung weht die Flagge der Nation. Auf der Pirateninsel steht die Festung der Bande.
      if (!big) {
        const flag = this.add
          .sprite((port.fort.x + FORT_TILES.length / 2) * ts, (port.fort.y + 0.55) * ts, NATION_SHIPS, `flagge_${port.flag}_1`)
          .setScale(0.5)
          .setDepth(DEPTH_PROPS + ((port.fort.y + 2) * ts) / 1_000_000);
        flag.play(`flagge_${port.flag}`);
        this.fixedThing(flag);
      }
    }

    // Die Steinmauer der Buchten kommt aus dem Kenney-Kachelbild.
    const { sx, sy } = sheetPosition(STONE_GATE_TILE, ts);
    this.textures.get('tiles').add('steintor', 0, sx, sy, ts, ts);

    this.cameras.main.setBounds(0, 0, width, height);
    this.cameras.main.setBackgroundColor(0x9bdcf5);
    this.cameras.main.centerOn(width / 2, height / 2);

    this.createInput();
    this.createHud(width, height);
    this.layoutHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layoutHud, this);
    this.session.onFx = (fx) => this.showFx(fx);
    this.seaThings = new SeaThings(this, DEPTH_WRECK, DEPTH_SHIP + 1.5);
    this.encounters = new EncounterArt(this, DEPTH_WRECK, DEPTH_SHIP, DEPTH_FX + 1);
    // Rufe tragen auf dem Wasser weit: Sie werden mit der Entfernung langsamer leiser als ein Schuss.
    this.encounters.onNoise = (name, x, y) => {
      if (!this.trade.isOpen && !this.bay.isOpen) this.sounds.play(name, Math.max(0, 1 - Math.hypot(x - this.ear.x, y - this.ear.y) / ENCOUNTER_HEARING));
    };
    this.goalArrow = this.add.triangle(0, 0, 0, 0, 26, 11, 0, 22, 0xffd23f).setStrokeStyle(3, 0x6b4420).setDepth(DEPTH_LABEL).setVisible(false);
    this.seaThings.onKraken = (x, y, rising) => {
      this.playOnce('wassertreffer', x, y, 0, 1.6);
      if (rising) this.sounds.playAt('kraken', x, y, this.ear);
    };
    // Verschwindet Treibgut direkt neben einem Kapitän, hat er es aufgefischt. Das hören auch die anderen in der Nähe.
    this.seaThings.onFlotsamGone = (x, y) => {
      const near = this.session.sampleShips().some((ship) => this.session.ships.get(ship.id)?.kind === 'player' && Math.hypot(ship.x - x, ship.y - y) < FLOTSAM_REACH);
      if (near) this.sounds.playAt('flotsam', x, y, this.ear);
    };
  }

  override update(_time: number, delta: number): void {
    this.syncKeyboard();
    // Die Tastenhilfe lässt sich im Menü ein- und ausschalten.
    if (prefs.keyHelp !== this.shownKeyHelp) {
      this.shownKeyHelp = prefs.keyHelp;
      this.layoutHud();
    }
    this.readRudder();

    const view = this.session.sampleView();
    this.syncShips(view.ships);
    this.syncBalls(view);

    const own = view.ships.find((s) => s.id === this.session.selfId);
    this.ownAfloat = own !== undefined;
    if (own) {
      this.ownHeading = own.h;
      this.ear = { x: own.x, y: own.y };
      if (this.lastOwnHp >= 0 && own.hp < this.lastOwnHp) this.hitAt = performance.now();
      this.lastOwnHp = own.hp;
      this.cameras.main.centerOn(own.x, own.y);
    }
    this.wantedText.setVisible(this.session.you.wanted);
    if (this.shownBaysVersion !== this.session.baysVersion) this.drawBays();
    if (this.shownIslandLevel !== (this.session.island?.level ?? -1)) this.drawIsland();
    const port = own ? this.portInRange(own) : null;
    this.trade.setNearby(port);
    this.noteArrival(own ? (port?.id ?? '') : null);
    const bay = own ? this.bayInRange(own) : null;
    this.bay.setNearby(bay);
    // Verstecke liegen nie im Becken eines Hafens oder einer Bucht.
    const range = this.session.bayRange;
    const spot = own && !port && !bay ? (this.session.hideouts.find((one) => Math.hypot(own.x - one.dock.x, own.y - one.dock.y) <= range) ?? null) : null;
    this.hideout.setNearby(spot);
    // Im Becken eines Hafens oder einer Bucht geht es dort an Land, gegraben wird draußen.
    this.map.setNearby(own && !port && !bay && !spot ? this.landmarkInRange(own) : null);
    const target = this.session.you.map.target;
    const targetKey = target ? `${target.x},${target.y}` : '';
    if (this.shownQuestsVersion !== this.session.questsVersion || this.shownTarget !== targetKey) this.drawQuests(targetKey);

    this.seaThings.update(this.session.sea);
    this.encounters.update(this.session.sea, view.ships, this.ear, this.session.weather);
    this.fence.setShips(port || bay || spot ? undefined : own, view.ships);
    // Zwei Hinweise an derselben Stelle wären nicht zu lesen: Entern geht vor.
    this.market.setShip(this.fence.canBoard ? undefined : own);
    this.windText.setText(this.session.weather === 'storm' ? 'Sturm!' : this.session.weather === 'calm' ? 'Flaute' : 'Wind');
    const goal = own ? destination(this.session) : null;
    const goalAway = own && goal ? Math.hypot(goal.dock.x - own.x, goal.dock.y - own.y) : 0;
    this.goalArrow.setVisible(goalAway > 300);
    if (own && goal) {
      const angle = Math.atan2(goal.dock.y - own.y, goal.dock.x - own.x);
      const out = 128 + 5 * Math.sin(this.time.now / 250);
      this.goalArrow.setPosition(own.x + Math.cos(angle) * out, own.y + Math.sin(angle) * out).setRotation(angle);
    }
    this.hearWhirlpool(own !== undefined && !this.trade.isOpen && !this.bay.isOpen);

    // Musik: Kampf, solange in den letzten Sekunden geschossen oder getroffen wurde.
    const now = performance.now();
    this.sounds.setOccasion(
      chooseOccasion({
        boss: this.session.boss.state,
        fighting: this.fence.isOpen || now - Math.max(this.session.firedAt, this.hitAt) < 12_000,
        ashore: this.trade.place ?? (this.bay.isOpen ? 'bay' : null),
      }),
    );

    // An Land klingt der Ort, auf See höchstens der Sturm.
    const stormy = this.session.weather === 'storm' && !this.bay.isOpen;
    this.sounds.setAmbience(this.trade.ambience ?? this.puzzle.ambience ?? (stormy ? 'storm' : null));

    // Das Meer: ruhig oder in Fahrt, dazu knarrendes Holz und Segel. Im Sturm tost schon der Sturm.
    // In einer Höhle hört man es nicht.
    const sailing = own && !this.trade.isOpen && !this.bay.isOpen && !this.puzzle.ambience ? own : null;
    this.sounds.setSea(sailing && !stormy ? rushOf(sailing.v) : null);
    for (const noise of this.shipNoises.step(delta / 1000, this.fence.isOpen || this.puzzle.isOpen ? null : sailing)) this.sounds.play(noise);

    this.showNearbyThings();

    // Der Windpfeil zeigt nach oben, Winkel 0 heißt im Spiel aber "nach Osten".
    this.windArrow.setRotation(view.wind + Math.PI / 2);
    this.drawReload();
    this.drawMapDots(view.ships);
    if (this.shownRosterVersion !== this.session.rosterVersion) this.drawPlayerList();
  }

  // -------------------------------------------------------------------------
  // Eingabe
  // -------------------------------------------------------------------------

  private createInput(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const codes = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      left: keyboard.addKey(codes.LEFT),
      right: keyboard.addKey(codes.RIGHT),
      a: keyboard.addKey(codes.A),
      d: keyboard.addKey(codes.D),
    };
    keyboard.addCapture([codes.UP, codes.DOWN, codes.SPACE]);

    keyboard.on('keydown', (event: KeyboardEvent) => {
      if (event.repeat) return;
      switch (event.code) {
        case 'KeyQ':
          this.session.fire('left');
          break;
        case 'KeyE':
          this.session.fire('right');
          break;
        case 'Space':
          this.session.fire('both');
          break;
        case 'KeyH':
          // Im Hafen oder in der eigenen Bucht an Land gehen, ein beschädigtes Schiff entern, am Schatzort das Rätsel beginnen.
          if (!this.trade.toggle() && !this.bay.toggle() && !this.fence.board() && !this.hideout.claim() && !this.market.buy()) this.map.dig();
          break;
        case 'KeyF':
        case 'KeyK':
          this.map.toggle();
          break;
        case 'KeyR':
          this.rank.toggle();
          break;
        case 'KeyM':
          this.chart.toggle();
          break;
        case 'Digit1':
        case 'Digit2':
        case 'Digit3':
        case 'Digit4': {
          // Signale an die anderen Kapitäne.
          const kind = SIGNALS[Number(event.code.slice(5)) - 1];
          if (kind) this.session.signal(kind);
          break;
        }
        case 'KeyL':
          this.logbook.toggle();
          break;
        case 'Enter':
          if (this.scenes.isOpen) this.scenes.next();
          break;
        case 'Escape':
          if (this.scenes.isOpen) this.scenes.next();
          else if (this.map.isOpen) this.map.close();
          else if (this.rank.isOpen) this.rank.close();
          else if (this.chart.isOpen) this.chart.close();
          else if (this.logbook.isOpen) this.logbook.close();
          else if (this.trade.isOpen || this.bay.isOpen) {
            this.trade.back();
            this.bay.back();
          } else this.menu.toggle();
          break;
        case 'ArrowUp':
        case 'KeyW':
          // Wer Segel setzt, legt ab.
          this.trade.close();
          this.bay.close();
          this.map.close();
          this.rank.close();
          this.chart.close();
          this.logbook.close();
          this.session.changeSails(1);
          break;
        case 'ArrowDown':
        case 'KeyS':
          this.session.changeSails(-1);
          break;
      }
    });

    // Wechselt jemand das Fenster, soll das Ruder nicht eingeschlagen bleiben.
    const release = (): void => {
      keyboard.resetKeys();
      this.session.setRudder(0);
    };
    this.game.events.on(Phaser.Core.Events.BLUR, release);
    this.game.events.on(Phaser.Core.Events.HIDDEN, release);
  }

  /**
   * Ist das Menü offen, wird gefochten oder ein Spruch gedichtet, bekommt das Spiel keine Tasten: Sonst würde beim Tippen
   * eines Namens das Schiff steuern, und manche Buchstaben kämen gar nicht an.
   */
  private syncKeyboard(): void {
    const keyboard = this.input.keyboard;
    const off = this.menu.isOpen || this.fence.isOpen || this.puzzle.isOpen || this.cards.isOpen || this.logbook.isWriting;
    if (!keyboard || off === this.keysOff) return;
    this.keysOff = off;
    keyboard.manager.enabled = !off;
    if (off) {
      keyboard.resetKeys();
      this.session.setRudder(0);
    }
  }

  private readRudder(): void {
    if (!this.keys) return;
    const left = this.keys.left.isDown || this.keys.a.isDown;
    const right = this.keys.right.isDown || this.keys.d.isDown;
    const rudder: Rudder = left === right ? 0 : left ? -1 : 1;
    this.session.setRudder(rudder);
  }

  /** Der Hafen, in dessen Becken das Schiff liegt, sonst null. */
  private portInRange(own: ShipState): PortInfo | null {
    const range = this.session.tradeRange - TRADE_RANGE_MARGIN;
    for (const port of this.session.ports) {
      if (Math.hypot(own.x - port.dock.x, own.y - port.dock.y) <= range) return port;
    }
    return null;
  }

  /** Die Bucht, in deren Becken das Schiff liegt, sonst null. */
  private bayInRange(own: ShipState): BayInfo | null {
    const range = this.session.bayRange - TRADE_RANGE_MARGIN;
    for (const bay of this.session.bays) {
      if (Math.hypot(own.x - bay.dock.x, own.y - bay.dock.y) <= range) return bay;
    }
    return null;
  }

  /** Der Schatzort, vor dem das Schiff liegt, sonst null. */
  private landmarkInRange(own: ShipState): LandmarkInfo | null {
    const world = this.session.world;
    if (!world) return null;
    const range = this.session.quests.digRange - TRADE_RANGE_MARGIN;
    for (const landmark of world.landmarks) {
      if (Math.hypot(own.x - landmark.x * world.tileSize, own.y - landmark.y * world.tileSize) <= range) return landmark;
    }
    return null;
  }

  // -------------------------------------------------------------------------
  // Schatzkarte: Flaschenpost im Meer und das Kreuz am Schatzort
  // -------------------------------------------------------------------------

  private drawQuests(targetKey: string): void {
    this.shownQuestsVersion = this.session.questsVersion;
    this.shownTarget = targetKey;
    this.tweens.killTweensOf(this.questObjects);
    for (const object of this.questObjects) object.destroy();
    this.questObjects = [];

    for (const piece of this.session.quests.hunt?.pieces ?? []) {
      if (piece.where !== 'bottle' || piece.x === undefined || piece.y === undefined) continue;
      // Die Flasche schaukelt und glitzert, damit man sie auf dem weiten Meer findet.
      const bottle = this.add.image(piece.x, piece.y, 'objekte', 'flaschenpost').setScale(1.2).setDepth(DEPTH_WRECK);
      this.tweens.add({ targets: bottle, angle: { from: -14, to: 14 }, y: piece.y + 5, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      const glitter = this.add.sprite(piece.x + 6, piece.y - 16, 'effekte', 'funkeln_1').setDepth(DEPTH_WRECK);
      glitter.play({ key: 'funkeln', repeat: -1, repeatDelay: 500 });
      this.questObjects.push(bottle, glitter);
    }

    // Mit der ganzen Karte: ein rotes Kreuz am Schatzort.
    const target = this.session.you.map.target;
    if (target) {
      const cross = this.add.image(target.x, target.y + 44, 'objekte', 'schatzkreuz').setDepth(DEPTH_PROPS + 1);
      this.tweens.add({ targets: cross, scale: { from: 0.9, to: 1.25 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.questObjects.push(cross);
    }
  }

  // -------------------------------------------------------------------------
  // Landschaft, Buchten, Inselfestung
  // -------------------------------------------------------------------------

  /** Merkt sich etwas Festes auf der Karte für sein Feld. Zu sehen ist es erst, wenn das Feld im Bild ist. */
  private fixedThing(thing: { x: number; y: number; setVisible(value: boolean): unknown }): void {
    const key = Math.floor(thing.y / CHUNK) * 1000 + Math.floor(thing.x / CHUNK);
    const list = this.chunks.get(key);
    if (list) list.push(thing);
    else this.chunks.set(key, [thing]);
    thing.setVisible(false);
  }

  /** Zeigt nur, was in den Feldern rund um den Bildausschnitt liegt. */
  private showNearbyThings(): void {
    const view = this.cameras.main.worldView;
    const x0 = Math.floor((view.x - CHUNK_MARGIN) / CHUNK);
    const x1 = Math.floor((view.right + CHUNK_MARGIN) / CHUNK);
    const y0 = Math.floor((view.y - CHUNK_MARGIN) / CHUNK);
    const y1 = Math.floor((view.bottom + CHUNK_MARGIN) / CHUNK);
    const range = `${x0},${x1},${y0},${y1}`;
    if (range !== this.shownChunkRange) {
      this.shownChunkRange = range;
      const wanted: number[] = [];
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) wanted.push(cy * 1000 + cx);
      for (const key of this.shownChunkKeys) {
        if (!wanted.includes(key)) for (const thing of this.chunks.get(key) ?? []) thing.setVisible(false);
      }
      for (const key of wanted) {
        if (!this.shownChunkKeys.includes(key)) for (const thing of this.chunks.get(key) ?? []) thing.setVisible(true);
      }
      this.shownChunkKeys = wanted;
    }
    // Buchten und Verstecke werden bei jeder Änderung neu gemalt: Für sie genügt der Abstand zum Bild.
    for (const object of this.bayObjects) {
      const one = object as unknown as { x?: number; y?: number; setVisible(value: boolean): unknown };
      if (one.x === undefined || one.y === undefined) continue;
      one.setVisible(one.x > view.x - CHUNK_MARGIN && one.x < view.right + CHUNK_MARGIN && one.y > view.y - CHUNK_MARGIN && one.y < view.bottom + CHUNK_MARGIN);
    }
  }

  private addProp(prop: Prop, depth = DEPTH_PROPS): Phaser.GameObjects.Image {
    return this.add
      .image(prop.x, prop.y, prop.atlas, prop.frame)
      .setScale(prop.scale)
      .setRotation(prop.rotation)
      // Was weiter unten steht, verdeckt, was dahinter steht.
      .setDepth(depth + prop.y / 1_000_000);
  }

  /** Malt alle Buchten neu: Becken, Steg, Haupthaus, Turm, Mauer und wem sie gehört. */
  private drawBays(): void {
    this.shownBaysVersion = this.session.baysVersion;
    for (const object of this.bayObjects) object.destroy();
    this.bayObjects = [];
    const ts = this.session.world?.tileSize ?? 64;
    this.drawHideouts();

    for (const bay of this.session.bays) {
      const own = bay.id === this.session.you.bayId;
      const taken = bay.ownerId !== 0;
      const plotX = (bay.plot.x + 1) * ts;
      const plotY = (bay.plot.y + 0.5) * ts;

      // Becken: die eigene Bucht gelb, vergebene weiß, freie nur angedeutet.
      const basin = this.add.graphics().setPosition(bay.dock.x, bay.dock.y).setDepth(DEPTH_DOCK);
      const color = own ? 0xfff3a6 : 0xffffff;
      basin.fillStyle(color, taken ? 0.16 : 0.07).fillCircle(0, 0, this.session.bayRange);
      basin.lineStyle(4, color, taken ? 0.55 : 0.25).strokeCircle(0, 0, this.session.bayRange);
      this.bayObjects.push(basin);

      // Steg: Stufe 1 aus Holz, Stufe 2 ein steinerner Kai.
      if (bay.steg > 0) {
        const stone = bay.steg >= 2;
        const parts = pier(this.land, ts, { x: plotX, y: plotY }, bay.dock, stone ? 'gebaeude' : 'objekte', stone ? 'kai_senkrecht' : 'steg_senkrecht', 3);
        for (const part of parts) this.bayObjects.push(this.addProp(part, DEPTH_ON_LAND + 0.2));
      }

      // Mauer: ein Tor links, je nach Stufe aus Holz, Stein oder Eisen.
      if (bay.mauer > 0) {
        const gate =
          bay.mauer === 1
            ? this.add.image(0, 0, 'gebaeude', 'mauer_holz_tor')
            : bay.mauer === 2
              ? this.add.image(0, 0, 'tiles', 'steintor')
              : this.add.image(0, 0, 'gebaeude', 'mauer_eisen_tor');
        gate.setPosition(plotX - ts * 0.82, plotY + 4).setScale(0.6).setDepth(DEPTH_PROPS + plotY / 1_000_000);
        this.bayObjects.push(gate);
      }

      // Haupthaus in der Mitte. Es wächst mit jeder Stufe.
      if (bay.haupthaus > 0) {
        const house = this.add.image(plotX, plotY - 6, 'gebaeude', `haupthaus_${Math.min(3, bay.haupthaus)}`);
        house.setScale(Math.min(0.75, 104 / house.width)).setDepth(DEPTH_PROPS + plotY / 1_000_000);
        this.bayObjects.push(house);
      }

      // Turm rechts.
      if (bay.tuerme > 0) {
        const tower = this.add
          .image(plotX + ts * 0.86, plotY + 2, 'gebaeude', `turm_${Math.min(3, bay.tuerme)}`)
          .setScale(0.58)
          .setDepth(DEPTH_PROPS + (plotY + 1) / 1_000_000);
        this.bayObjects.push(tower);
      }

      // Nach einem Überfall des bösen Piraten: Trümmer und Rauch, bis aufgeräumt ist.
      if (bay.ruins) {
        const rubble = this.add
          .image(plotX + ts * 0.3, plotY + 14, 'gebaeude', 'truemmer_klein')
          .setScale(0.8)
          .setDepth(DEPTH_PROPS + (plotY + 3) / 1_000_000);
        const smoke = this.add.sprite(plotX + ts * 0.3, plotY - 26, 'effekte', 'rauch_1').setDepth(DEPTH_PROPS + 1);
        smoke.play({ key: 'rauch', repeat: -1 });
        this.bayObjects.push(rubble, smoke);
      }

      // Die Flagge des Besitzers.
      if (taken) {
        const flag = placeFlag(this, plotX - 4, plotY - ts * 0.72, bay.ownerFlag, 40)
          .setDepth(DEPTH_PROPS + (plotY + 2) / 1_000_000);
        this.bayObjects.push(flag);
      }

      const owner = own ? 'Deine Bucht' : taken ? `Bucht von ${bay.ownerName}` : 'Freie Bucht';
      const label = this.add
        .text(plotX, bay.plot.y * ts - (taken ? 40 : 10), `${owner}\n${bay.name}`, {
          ...TEXT_STYLE,
          fontSize: '15px',
          align: 'center',
          color: own ? '#fff3a6' : '#ffffff',
          stroke: '#6b4420',
        })
        .setOrigin(0.5, 1)
        .setAlpha(taken ? 1 : 0.7)
        .setDepth(DEPTH_MAP_NAME);
      this.bayObjects.push(label);
    }
  }

  /** Verstecke: frei nur angedeutet, beansprucht mit Hütte, Feuer und der Flagge des Besitzers. */
  private drawHideouts(): void {
    const ts = this.session.world?.tileSize ?? 64;
    for (const hideout of this.session.hideouts) {
      const own = hideout.ownerId === this.session.selfId;
      const taken = hideout.ownerId !== 0;
      const x = (hideout.plot.x + 1) * ts;
      const y = (hideout.plot.y + 0.5) * ts;
      const basin = this.add.graphics().setPosition(hideout.dock.x, hideout.dock.y).setDepth(DEPTH_DOCK);
      const color = own ? 0xfff3a6 : taken ? 0xffffff : 0xffc46b;
      basin.fillStyle(color, taken ? 0.14 : 0.05).fillCircle(0, 0, this.session.bayRange);
      basin.lineStyle(3, color, taken ? 0.5 : 0.3).strokeCircle(0, 0, this.session.bayRange);
      this.bayObjects.push(basin);

      const hut = this.add
        .image(x, y - 4, 'objekte', taken ? 'holzhuette' : 'signalfeuer')
        .setScale(taken ? 0.62 : 0.6)
        .setAlpha(taken ? 1 : 0.85)
        .setDepth(DEPTH_PROPS + y / 1_000_000);
      this.bayObjects.push(hut);
      if (taken) {
        const fire = this.add.image(x + ts * 0.6, y + 10, 'objekte', 'lagerfeuer').setScale(0.5).setDepth(DEPTH_PROPS + (y + 1) / 1_000_000);
        const flag = placeFlag(this, x - ts * 0.55, y - ts * 0.5, hideout.ownerFlag, 34)
          .setDepth(DEPTH_PROPS + (y + 2) / 1_000_000);
        this.bayObjects.push(fire, flag);
      }
      const owner = own ? 'Dein Versteck' : taken ? `Versteck von ${hideout.ownerName}` : 'Freies Versteck';
      const label = this.add
        .text(x, hideout.plot.y * ts - (taken ? 34 : 22), `${owner}\n${hideout.name}`, {
          ...TEXT_STYLE,
          fontSize: '14px',
          align: 'center',
          color: own ? '#fff3a6' : '#ffffff',
          stroke: '#6b4420',
        })
        .setOrigin(0.5, 1)
        .setAlpha(taken ? 1 : 0.75)
        .setDepth(DEPTH_MAP_NAME);
      this.bayObjects.push(label);
    }
  }

  /** Die Festung der Piratenbande wächst mit jeder Stufe, die alle gemeinsam bezahlt haben. */
  private drawIsland(): void {
    const island = this.session.island;
    this.shownIslandLevel = island?.level ?? -1;
    this.islandObject?.destroy();
    this.islandObject = null;
    const port = this.session.ports.find((p) => p.id === island?.portId);
    if (!island || !port) return;
    const ts = this.session.world?.tileSize ?? 64;
    const x = (port.fort.x + FORT_TILES.length / 2) * ts;
    const y = (port.fort.y + FORT_TILES.length / 2) * ts;
    const frame = island.level > 0 ? `inselfestung_${Math.min(3, island.level)}` : 'baustelle_gross';
    this.islandObject = this.add
      .image(x, y, 'gebaeude', frame)
      .setScale(island.level > 0 ? 0.9 : 1)
      .setDepth(DEPTH_PROPS + y / 1_000_000);
    if (island.level > 0) this.playOnce('aufgewertet', x, y - 40, 0, 1.4);
  }

  // -------------------------------------------------------------------------
  // Schiffe und Kugeln
  // -------------------------------------------------------------------------

  private syncShips(states: ShipState[]): void {
    const seen = new Set<number>();
    for (const state of states) {
      const info = this.session.ships.get(state.id);
      // Erst anzeigen, wenn auch Name und Art bekannt sind.
      if (!info) continue;
      seen.add(state.id);

      let view = this.ships.get(state.id);
      if (
        view &&
        (view.info.look !== info.look || view.info.flag !== info.flag || view.info.ship !== info.ship || view.info.name !== info.name || view.info.kind !== info.kind || view.info.model !== info.model)
      ) {
        this.removeShip(state.id, view);
        view = undefined;
      }
      if (!view) {
        const own = state.id === this.session.selfId;
        const art = shipFrame(info, 0);
        const sprite = this.add
          .image(state.x, state.y, art.key, art.frame)
          .setScale(SHIP_SCALE)
          .setDepth(DEPTH_SHIP + (own ? 1 : 0));
        const wake = this.add.sprite(state.x, state.y, 'effekte', 'kielwasser_1').setScale(0.6).setDepth(DEPTH_WAKE).setVisible(false);
        wake.play('kielwasser');
        const label = this.add
          .text(state.x, state.y, info.name, {
            ...TEXT_STYLE,
            fontSize: info.kind === 'player' ? '18px' : '15px',
            color: own ? '#fff3a6' : colorOf(info).label,
          })
          .setOrigin(0.5)
          .setDepth(DEPTH_LABEL);
        const bar = this.add.graphics().setDepth(DEPTH_LABEL);
        const flag = info.flag ? placeFlag(this, state.x, state.y, info.flag, SHIP_FLAG_HEIGHT).setDepth(DEPTH_LABEL) : null;
        const title = info.ship
          ? this.add
              .text(state.x, state.y, info.ship, { ...TEXT_STYLE, fontSize: '14px', color: own ? '#fff3a6' : '#ffffff' })
              .setOrigin(0.5)
              .setDepth(DEPTH_LABEL)
          : null;
        view = { sprite, wake, fire: null, label, flag, title, bar, info, state: 0, hp: -1 };
        this.ships.set(state.id, view);
      }
      view.info = info;

      // Je kaputter das Schiff, desto zerrissener die Segel. Ganz am Ende brennt es.
      const part = state.hp / Math.max(1, info.maxHp);
      const damage = damageState(part);
      if (damage !== view.state) {
        view.state = damage;
        const art = shipFrame(info, damage);
        view.sprite.setTexture(art.key, art.frame);
        if (damage === 2 && !view.fire) {
          view.fire = this.add.sprite(state.x, state.y, 'effekte', 'feuer_1').setScale(0.8).setDepth(DEPTH_SHIP + 2);
          view.fire.play('feuer');
        } else if (damage < 2 && view.fire) {
          view.fire.destroy();
          view.fire = null;
        }
      }
      if (state.hp !== view.hp) {
        view.hp = state.hp;
        const color = part > 0.5 ? 0x5fd35f : part > 0.25 ? 0xf2c230 : 0xe2574c;
        view.bar.clear();
        view.bar.fillStyle(0x1d4f6e, 0.9).fillRect(-BAR_WIDTH / 2 - 2, -2, BAR_WIDTH + 4, 9);
        view.bar.fillStyle(color, 1).fillRect(-BAR_WIDTH / 2, 0, BAR_WIDTH * Math.min(1, Math.max(0, part)), 5);
      }

      const rotation = state.h + SPRITE_TURN;
      const half = view.sprite.displayHeight / 2;
      view.sprite
        .setPosition(state.x, state.y)
        .setRotation(rotation)
        // Durchscheinend, solange das Schiff nach dem Neustart geschützt ist.
        .setAlpha(state.p ? 0.55 : 1);
      // Kielwasser hinter dem Heck, umso deutlicher, je schneller das Schiff fährt.
      const behind = half + 22;
      view.wake
        .setPosition(state.x - Math.cos(state.h) * behind, state.y - Math.sin(state.h) * behind)
        .setRotation(rotation)
        .setVisible(state.v > 25 && !prefs.fewEffects)
        .setAlpha(Math.min(0.9, state.v / 160));
      view.fire?.setPosition(state.x, state.y - 6);
      // Beim eigenen Schiff sitzen Balken und Name etwas höher: Darunter liegen die Punkte der Lade-Anzeige.
      const lift = state.id === this.session.selfId ? 14 : 0;
      view.bar.setPosition(state.x, state.y - half - 12 - lift);
      // Von unten nach oben: Balken, Name des Schiffs, Flagge mit dem Namen des Kapitäns.
      view.title?.setPosition(state.x, state.y - half - 26 - lift);
      const nameY = state.y - half - 28 - lift - (view.title ? 18 : 0);
      view.label.setPosition(state.x + (view.flag ? SHIP_FLAG_HEIGHT / 2 : 0), nameY);
      view.flag?.setPosition(view.label.x - view.label.width / 2 - SHIP_FLAG_HEIGHT / 2 - 1, nameY - 2);
    }

    for (const [id, view] of this.ships) {
      if (!seen.has(id)) this.removeShip(id, view);
    }
  }

  private removeShip(id: number, view: ShipView): void {
    view.sprite.destroy();
    view.wake.destroy();
    view.fire?.destroy();
    view.label.destroy();
    view.flag?.destroy();
    view.title?.destroy();
    view.bar.destroy();
    this.ships.delete(id);
  }

  private syncBalls(view: View): void {
    const seen = new Set<number>();
    for (const ball of view.balls) {
      seen.add(ball.id);
      let image = this.balls.get(ball.id);
      if (!image) {
        image = this.add.image(ball.x, ball.y, KENNEY_SHIPS, 'cannonBall.png').setScale(1.3).setDepth(DEPTH_BALL);
        this.balls.set(ball.id, image);
        this.muzzleFlash(ball.x, ball.y, view.ships);
      }
      image.setPosition(ball.x, ball.y);
    }
    for (const [id, image] of this.balls) {
      if (seen.has(id)) continue;
      image.destroy();
      this.balls.delete(id);
    }
  }

  /** Der nächste Strudel rauscht umso lauter, je näher er ist. */
  private hearWhirlpool(atSea: boolean): void {
    let nearest: number | null = null;
    let best = Infinity;
    for (const thing of atSea ? this.session.sea : []) {
      if (thing.kind !== 'whirlpool') continue;
      const distance = Math.hypot(thing.x - this.ear.x, thing.y - this.ear.y);
      if (distance >= best) continue;
      best = distance;
      nearest = thing.id;
    }
    this.sounds.setWhirlpool(nearest, best);
  }

  /**
   * Läuft das eigene Schiff in ein Hafenbecken ein, erklingt die Hafeneinfahrt.
   * portId: der Hafen, in dessen Becken das Schiff liegt, leer auf offener See, null ohne Schiff.
   * Wer im Becken ins Spiel kommt oder dort wieder auftaucht, ist nicht eingelaufen.
   */
  private noteArrival(portId: string | null): void {
    const before = this.basinPort;
    this.basinPort = portId;
    if (portId === null || portId === '' || before !== '') return;
    const now = performance.now();
    if (now - this.arrivedAt < ARRIVAL_PAUSE_MS) return;
    this.arrivedAt = now;
    this.sounds.play('arrive');
  }

  /** Mündungsfeuer am Schiff, das gerade geschossen hat: Es ist das nächste an der neuen Kugel. */
  private muzzleFlash(x: number, y: number, ships: ShipState[]): void {
    let nearest: ShipState | null = null;
    let best = 90;
    for (const ship of ships) {
      const distance = Math.hypot(ship.x - x, ship.y - y);
      if (distance < best) {
        best = distance;
        nearest = ship;
      }
    }
    if (!nearest) return;
    this.sounds.playAt('cannon', x, y, this.ear);
    // Das Bild zeigt nach rechts und wird in Schussrichtung gedreht.
    this.playOnce('muendungsfeuer', x, y, Math.atan2(y - nearest.y, x - nearest.x), 0.6);
  }

  // -------------------------------------------------------------------------
  // Treffer, Einschläge, sinkende Schiffe
  // -------------------------------------------------------------------------

  /** Spielt eine Animation aus animationen.json einmal ab und räumt sie danach weg. */
  private playOnce(animation: string, x: number, y: number, rotation = 0, scale = 1, repeat = 0): void {
    const sprite = this.add.sprite(x, y, 'effekte').setRotation(rotation).setScale(scale).setDepth(DEPTH_FX);
    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
    sprite.play({ key: animation, repeat });
  }

  private showFx(fx: FxMsg): void {
    // Hören kann man weiter, als man sieht.
    const model = fx.kind === 'sunk' && fx.id !== undefined ? this.session.ships.get(fx.id)?.model : undefined;
    if (model === 'piratenkoenig' || model === 'schatzgaleone') {
      // Ein gemeinsamer Erfolg der Bande: Das hören alle gleich laut, egal wo sie gerade sind.
      this.sounds.play(model === 'piratenkoenig' ? 'bossDown' : 'galleonDown');
    } else {
      const noise = fx.kind === 'hit' ? 'hit' : fx.kind === 'splash' ? 'splash' : fx.kind === 'land' ? 'land' : fx.kind === 'dig' ? 'dig' : 'sunk';
      this.sounds.playAt(noise, fx.x, fx.y, this.ear);
    }

    // Nur zeigen, was in der Nähe des Bildausschnitts liegt.
    const cam = this.cameras.main;
    if (Math.abs(fx.x - cam.midPoint.x) > cam.width || Math.abs(fx.y - cam.midPoint.y) > cam.height) return;

    if (fx.kind === 'hit') {
      this.playOnce('holzsplitter', fx.x, fx.y, 0, 0.9);
    } else if (fx.kind === 'splash') {
      if (!prefs.fewEffects) this.playOnce('wassertreffer', fx.x, fx.y);
    } else if (fx.kind === 'land') {
      if (!prefs.fewEffects) this.playOnce('baustaub', fx.x, fx.y, 0, 0.45);
    } else if (fx.kind === 'dig') {
      // Am Schatzort wird gegraben: erst die Schaufel, dann steht die offene Truhe da.
      const y = fx.y + 44;
      this.playOnce('graben', fx.x, y, 0, 1.2, 2);
      this.time.delayedCall(1200, () => {
        const chest = this.add.image(fx.x, y, 'objekte', 'truhe_offen').setDepth(DEPTH_PROPS + 1);
        const glitter = this.add.sprite(fx.x, y - 20, 'effekte', 'funkeln_1').setScale(1.4).setDepth(DEPTH_PROPS + 2);
        glitter.play('funkeln');
        this.tweens.add({
          targets: [chest, glitter],
          alpha: 0,
          delay: 9000,
          duration: 1500,
          onComplete: () => {
            chest.destroy();
            glitter.destroy();
          },
        });
      });
    } else {
      // Versenkt: Explosion, dann geht das Wrack unter.
      const info = fx.id === undefined ? undefined : this.session.ships.get(fx.id);
      const view = fx.id === undefined ? undefined : this.ships.get(fx.id);
      const shown = view?.info ?? info;
      if (shown) {
        const art = shipFrame(shown, WRECK);
        const wreck = this.add
          .image(fx.x, fx.y, art.key, art.frame)
          .setScale(SHIP_SCALE)
          .setRotation(view ? view.sprite.rotation : 0)
          .setDepth(DEPTH_WRECK);
        this.tweens.add({ targets: wreck, alpha: 0, scale: SHIP_SCALE * 0.8, duration: 2600, onComplete: () => wreck.destroy() });
      }
      this.playOnce('explosion', fx.x, fx.y, 0, 1.2);
      this.time.delayedCall(700, () => this.playOnce('untergang', fx.x, fx.y, 0, 1.1));
    }
  }

  // -------------------------------------------------------------------------
  // Anzeigen am Bildrand
  // -------------------------------------------------------------------------

  private createHud(worldWidth: number, worldHeight: number): void {
    const fixed = <T extends Phaser.GameObjects.Components.ScrollFactor & Phaser.GameObjects.Components.Depth>(
      object: T,
    ): T => {
      object.setScrollFactor(0);
      object.setDepth(DEPTH_HUD);
      return object;
    };

    this.playersDots = fixed(this.add.graphics());
    this.playersText = fixed(this.add.text(0, 0, '', { ...TEXT_STYLE, lineSpacing: 6 }));
    this.wantedText = fixed(
      this.add.text(0, 0, 'Gesucht! Patrouillen jagen dich.', { ...TEXT_STYLE, color: '#ffd0c8', stroke: '#8c1f14' }),
    )
      .setOrigin(0, 1)
      .setVisible(false);
    this.helpText = fixed(
      this.add.text(
        0,
        0,
        'Ruder: ← → oder A D     Segel: ↑ ↓ oder W S     Feuern: Q links, E rechts, Leertaste beide     An Land gehen: H     Fracht: F     Seekarte: M     Logbuch: L     Rangliste: R     Signale: 1 bis 4     Menü: Esc',
        { ...TEXT_STYLE, fontSize: '15px', strokeThickness: 3 },
      ),
    ).setOrigin(0.5, 1);

    // Nachladen: je ein Balken für die linke und die rechte Breitseite.
    this.reloadBars = fixed(this.add.graphics());
    // Die Punkte am eigenen Schiff liegen in der Welt, nicht fest am Bildrand.
    this.reloadDots = this.add.graphics().setDepth(DEPTH_SHIP + 3);
    const small = { ...TEXT_STYLE, fontSize: '14px', strokeThickness: 3 };
    this.reloadLeftText = fixed(this.add.text(0, 0, 'Q  Backbord', small)).setOrigin(1, 1);
    this.reloadRightText = fixed(this.add.text(0, 0, 'Steuerbord  E', small)).setOrigin(0, 1);

    // Seekarte: Das Land wird einmal gemalt, die Schiffe in jedem Bild.
    this.mapScale = MAP_WIDTH / worldWidth;
    this.mapHeight = worldHeight * this.mapScale;
    const tile = (this.session.world?.tileSize ?? 64) * this.mapScale;
    // Die Seekarte ändert sich nie: Sie wird einmal gemalt und dann als fertiges Bild gezeigt.
    // Sonst müsste der Rechner in jedem Bild Hunderte Rechtecke neu berechnen.
    const chart = this.make.graphics({ x: 0, y: 0 }, false);
    const EDGE = 4;
    chart.fillStyle(0x1d4f6e, 0.55).fillRect(0, 0, MAP_WIDTH + 2 * EDGE, this.mapHeight + 2 * EDGE);
    chart.fillStyle(0x7fcdee, 0.9).fillRect(EDGE, EDGE, MAP_WIDTH, this.mapHeight);
    chart.fillStyle(0xf3deb0, 1);
    const world = this.session.world;
    if (world) {
      const block = world.blockTiles * tile;
      world.rows.forEach((row, by) => {
        // Zusammenhängendes Land einer Zeile als ein Rechteck.
        let start = -1;
        for (let bx = 0; bx <= row.length; bx++) {
          const isLand = row[bx] === '#';
          if (isLand && start < 0) start = bx;
          if (!isLand && start >= 0) {
            chart.fillRect(EDGE + start * block, EDGE + by * block, (bx - start) * block, block + 0.5);
            start = -1;
          }
        }
      });
    }
    // Häfen als rote Punkte.
    for (const port of this.session.ports) {
      const x = (port.fort.x + 1) * tile;
      const y = (port.fort.y + 1) * tile;
      chart.fillStyle(0x6b4420, 1).fillCircle(EDGE + x, EDGE + y, 4);
      chart.fillStyle(0xe2574c, 1).fillCircle(EDGE + x, EDGE + y, 2.5);
    }
    if (this.textures.exists('seekarte')) this.textures.remove('seekarte');
    chart.generateTexture('seekarte', MAP_WIDTH + 2 * EDGE, Math.ceil(this.mapHeight) + 2 * EDGE);
    chart.destroy();
    this.mapBack = fixed(this.add.image(0, 0, 'seekarte')).setOrigin(0);
    this.mapDots = fixed(this.add.graphics());

    // Windrose mit Pfeil: Er zeigt, wohin der Wind weht. Mit dem Wind im Rücken ist man am schnellsten.
    this.windRose = fixed(this.add.image(0, 0, 'symbole', 'windrose')).setScale(0.62).setAlpha(0.9);
    this.windArrow = fixed(this.add.image(0, 0, 'symbole', 'windpfeil')).setScale(0.62);
    this.windText = fixed(this.add.text(0, 0, 'Wind', { ...TEXT_STYLE, fontSize: '15px', strokeThickness: 3 })).setOrigin(1, 0.5);
  }

  private layoutHud(): void {
    const { width, height } = this.scale;
    this.playersText.setPosition(MARGIN + 22, MARGIN);
    this.playersDots.setPosition(MARGIN, MARGIN);
    this.wantedText.setPosition(MARGIN, height - MARGIN - 190);
    const showHelp = width >= 1840 && prefs.keyHelp;
    this.helpText.setPosition(width / 2, height - MARGIN).setVisible(showHelp);
    const reloadY = height - MARGIN - (showHelp ? 30 : 4);
    this.reloadBars.setPosition(width / 2, reloadY);
    this.reloadLeftText.setPosition(width / 2 - RELOAD_WIDTH - 22, reloadY + 4);
    this.reloadRightText.setPosition(width / 2 + RELOAD_WIDTH + 22, reloadY + 4);
    this.mapBack.setPosition(width - MAP_WIDTH - MARGIN - 4, MARGIN - 4);
    // Der verzierte Rahmen ist ein HTML-Element genau über der kleinen Seekarte.
    const frame = document.getElementById('minimap-frame');
    if (frame) {
      frame.hidden = false;
      // Auf jeder Seite acht Pixel größer als die Karte: Das Seil liegt genau auf ihrem Rand.
      frame.style.width = `${MAP_WIDTH + 24}px`;
      frame.style.height = `${Math.ceil(this.mapHeight) + 24}px`;
    }
    this.mapDots.setPosition(width - MAP_WIDTH - MARGIN, MARGIN);
    const windX = width - MARGIN - 40;
    const windY = MARGIN + this.mapHeight + 50;
    this.windRose.setPosition(windX, windY);
    this.windArrow.setPosition(windX, windY);
    this.windText.setPosition(windX - 44, windY);
  }

  /** Zwei Balken: voll und hell heißt geladen, sonst füllt er sich beim Nachladen. */
  private drawReload(): void {
    const now = performance.now();
    const { left, right, durationMs } = this.session.reload;
    const part = (until: number): number => 1 - Math.min(1, Math.max(0, (until - now) / durationMs));
    // Am eigenen Schiff: ein Punkt an jeder Seite. Grün heißt geladen, sonst füllt er sich wie eine Uhr.
    this.reloadDots.clear();
    if (this.ownAfloat) {
      for (const [side, value] of [
        [-1, part(left)],
        [1, part(right)],
      ] as const) {
        const out = this.ownHeading + (side * Math.PI) / 2;
        const x = this.ear.x + Math.cos(out) * RELOAD_DOT_DISTANCE;
        const y = this.ear.y + Math.sin(out) * RELOAD_DOT_DISTANCE;
        this.reloadDots.fillStyle(0x1d4f6e, 0.85).fillCircle(x, y, 9);
        if (value >= 1) {
          this.reloadDots.fillStyle(0x7ddc5a, 1).fillCircle(x, y, 6.5);
        } else {
          this.reloadDots.fillStyle(0xe2574c, 1);
          this.reloadDots.slice(x, y, 6.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, value), false).fillPath();
        }
      }
    }
    this.reloadBars.clear();
    for (const [side, value] of [
      [-1, part(left)],
      [1, part(right)],
    ] as const) {
      const x = side < 0 ? -RELOAD_WIDTH - 12 : 12;
      this.reloadBars.fillStyle(0x1d4f6e, 0.75).fillRect(x - 2, -12, RELOAD_WIDTH + 4, 14);
      this.reloadBars.fillStyle(value >= 1 ? 0x7ddc5a : 0xe2574c, 1);
      // Der linke Balken füllt sich zur Mitte hin, der rechte von der Mitte weg.
      const w = RELOAD_WIDTH * value;
      this.reloadBars.fillRect(side < 0 ? x + RELOAD_WIDTH - w : x, -10, w, 10);
    }
  }

  /** Rufe der anderen: eine Sprechblase über dem Schiff und ein Zeichen auf der kleinen Seekarte. */
  private drawSignals(states: ShipState[]): void {
    const now = performance.now();
    const recent = this.session.recentSignals(SIGNAL_MAP_MS);
    for (const signal of recent) {
      // Auf der Seekarte: ein Ring in der Farbe des Kapitäns, der auf- und zugeht.
      const state = states.find((one) => one.id === signal.from);
      const x = (state ? state.x : signal.x) * this.mapScale;
      const y = (state ? state.y : signal.y) * this.mapScale;
      const pulse = 5 + 4 * Math.abs(Math.sin((now - signal.at) / 260));
      this.mapDots.lineStyle(2.5, signal.kind === 'help' ? 0xe2574c : 0xfff3a6, 1).strokeCircle(x, y, pulse);
    }
    // Sprechblasen: eine je Kapitän, solange der Ruf frisch ist.
    const speaking = new Map(this.session.recentSignals(SIGNAL_BUBBLE_MS).map((signal) => [signal.from, signal]));
    for (const [id, bubble] of this.bubbles) {
      const signal = speaking.get(id);
      const state = states.find((one) => one.id === id);
      if (!signal || !state) {
        bubble.destroy();
        this.bubbles.delete(id);
        continue;
      }
      bubble.setText(SIGNAL_TEXT[signal.kind]).setPosition(state.x, state.y - (this.ships.get(id)?.title ? 114 : 96));
    }
    for (const [id, signal] of speaking) {
      const state = states.find((one) => one.id === id);
      if (!state || this.bubbles.has(id)) continue;
      const bubble = this.add
        .text(state.x, state.y - 92, SIGNAL_TEXT[signal.kind], {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '20px',
          fontStyle: 'bold',
          color: '#3b2a1a',
          backgroundColor: '#fff8e6',
          padding: { x: 10, y: 5 },
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH_MAP_NAME + 1);
      this.bubbles.set(id, bubble);
    }
  }

  private drawPlayerList(): void {
    this.shownRosterVersion = this.session.rosterVersion;
    const players = [...this.session.ships.values()].filter((s) => s.kind === 'player').sort((a, b) => a.id - b.id);
    this.playersText.setText(players.map((p) => (p.id === this.session.selfId ? `${p.name} (du)` : p.name)));
    this.playersDots.clear();
    const lineHeight = players.length > 0 ? this.playersText.height / players.length : 0;
    players.forEach((p, index) => {
      this.playersDots.fillStyle(0x1d4f6e, 1).fillCircle(8, lineHeight * (index + 0.5) - 2, 8);
      this.playersDots.fillStyle(colorOf(p).color, 1).fillCircle(8, lineHeight * (index + 0.5) - 2, 6);
    });
  }

  /** Ein rotes Kreuz auf der kleinen Karte: am Schatzort oder am Schiff mit einem Gefangenen. */
  private drawCross(x: number, y: number, r: number): void {
    for (const [width, color] of [[4, 0xffffff], [2.4, 0xd0261e]] as const) this.mapDots.lineStyle(width, color, 1).lineBetween(x - r, y - r, x + r, y + r).lineBetween(x - r, y + r, x + r, y - r);
  }

  private drawMapDots(states: ShipState[]): void {
    this.mapDots.clear();
    // Die eigene Bucht als gelbes Viereck.
    const home = this.session.bays.find((bay) => bay.id === this.session.you.bayId);
    if (home) {
      const x = home.dock.x * this.mapScale;
      const y = home.dock.y * this.mapScale;
      this.mapDots.fillStyle(0x6b4420, 1).fillRect(x - 4, y - 4, 8, 8);
      this.mapDots.fillStyle(0xfff3a6, 1).fillRect(x - 2.5, y - 2.5, 5, 5);
    }
    // Signale: ein blinkendes Ausrufezeichen dort, wo gerufen wurde.
    this.drawSignals(states);
    // Verstecke: eigene gelb, die der anderen weiß, freie nur als kleiner Punkt.
    for (const hideout of this.session.hideouts) {
      const x = hideout.dock.x * this.mapScale;
      const y = hideout.dock.y * this.mapScale;
      if (hideout.ownerId === 0) {
        this.mapDots.fillStyle(0x6b4420, 0.55).fillCircle(x, y, 1.6);
        continue;
      }
      this.mapDots.fillStyle(0x6b4420, 1).fillRect(x - 3, y - 3, 6, 6);
      this.mapDots.fillStyle(hideout.ownerId === this.session.selfId ? 0xfff3a6 : 0xffffff, 1).fillRect(x - 1.8, y - 1.8, 3.6, 3.6);
    }
    // Flaschenpost: erst zu sehen, wenn sie in Sichtweite des eigenen Schiffs treibt.
    const self = states.find((state) => state.id === this.session.selfId);
    for (const piece of this.session.quests.hunt?.pieces ?? []) {
      if (piece.where !== 'bottle' || piece.x === undefined || piece.y === undefined || !self) continue;
      if (Math.hypot(piece.x - self.x, piece.y - self.y) > BOTTLE_SIGHT) continue;
      this.mapDots.fillStyle(0x1d4f6e, 1).fillCircle(piece.x * this.mapScale, piece.y * this.mapScale, 3.2);
      this.mapDots.fillStyle(0x9be36b, 1).fillCircle(piece.x * this.mapScale, piece.y * this.mapScale, 2.2);
    }
    // Treibgut, Strudel und Krake in Sichtweite.
    this.seaThings.drawOnMap(this.mapDots, this.session.sea, self, this.mapScale);
    this.encounters.drawOnMap(this.mapDots, self, this.mapScale);
    // Wohin der Auftrag oder die Wettfahrt führt: ein goldener Ring um den Hafen.
    const goal = destination(this.session);
    if (goal) {
      const [x, y] = [goal.mark.x * this.mapScale, goal.mark.y * this.mapScale];
      if (goal.ship) this.drawCross(x, y, 5 + Math.sin(this.time.now / 250));
      else {
        const radius = 6 + 1.5 * Math.sin(this.time.now / 250);
        this.mapDots.lineStyle(4, 0x6b4420, 1).strokeCircle(x, y, radius);
        this.mapDots.lineStyle(2.2, 0xffd23f, 1).strokeCircle(x, y, radius);
      }
    }
    // Mit der ganzen Karte: ein rotes Kreuz am Schatzort.
    const target = this.session.you.map.target;
    if (target) this.drawCross(target.x * this.mapScale, target.y * this.mapScale, 5);
    // Der böse Pirat: sein Ziel blinkt rot, er selbst ist ein schwarzer Punkt mit rotem Rand.
    const boss = this.session.boss;
    if (boss.target && (boss.state === 'sailing' || boss.state === 'raiding')) {
      const x = boss.target.x * this.mapScale;
      const y = boss.target.y * this.mapScale;
      const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 180);
      this.mapDots.lineStyle(2.5, 0xd0261e, 0.4 + 0.6 * pulse).strokeCircle(x, y, 6 + 3 * pulse);
    }
    const galleonId = this.session.quests.fleet?.galleonId ?? -1;
    for (const state of states) {
      const info = this.session.ships.get(state.id);
      if (!info) continue;
      const own = state.id === this.session.selfId;
      const x = state.x * this.mapScale;
      const y = state.y * this.mapScale;
      if (state.id === boss.shipId) {
        this.mapDots.fillStyle(0xd0261e, 1).fillCircle(x, y, 5.5);
        this.mapDots.fillStyle(0x1b1b1b, 1).fillCircle(x, y, 3.8);
        continue;
      }
      if (state.id === this.session.you.contract?.shipId) {
        // Das Handelsschiff, das der Kapitän gerade beschützt.
        this.mapDots.fillStyle(0x1f5e3a, 1).fillCircle(x, y, 5);
        this.mapDots.fillStyle(0x8df0a8, 1).fillCircle(x, y, 3.4);
        continue;
      }
      if (state.id === galleonId) {
        // Die Schatzgaleone: ein goldener Punkt, den man nicht übersieht.
        this.mapDots.fillStyle(0x6b4420, 1).fillCircle(x, y, 5.5);
        this.mapDots.fillStyle(0xffd23f, 1).fillCircle(x, y, 4);
        continue;
      }
      if (info.kind !== 'player') {
        // Computerschiffe als kleine Punkte.
        this.mapDots.fillStyle(0x1d4f6e, 1).fillCircle(x, y, 2.6);
        this.mapDots.fillStyle(colorOf(info).color, 1).fillCircle(x, y, 1.7);
        continue;
      }
      this.mapDots.fillStyle(own ? 0xffffff : 0x1d4f6e, 1).fillCircle(x, y, own ? 5 : 4);
      this.mapDots.fillStyle(colorOf(info).color, 1).fillCircle(x, y, own ? 3.5 : 3);
    }
  }
}
