// Die Spielszene: Meer, Inseln, Schiffe, Kugeln, Kamera und Tastatur.
// Phaser zeigt nur an. Wo die Schiffe sind und wer trifft, bestimmt allein der Server.

import * as Phaser from 'phaser';
import type { BayInfo, FxMsg, PortInfo, Rudder, ShipInfo, ShipKind, ShipState } from '../../../shared/protocol.ts';
import type { BayPanel } from '../bayPanel.ts';
import type { View } from '../interpolation.ts';
import { createMapLayers, createWaterTexture } from '../mapArt.ts';
import type { Session } from '../session.ts';
import { FORT_TILES, buildMapTiles, landGrid, sheetPosition, type Grid } from '../tiles.ts';
import type { PortPanel } from '../portPanel.ts';

const PACK = 'assets/kenney_pirate_pack';

// Die Schiffsbilder im Kenney-Paket: Nummer 1 bis 6 sind die Farben (Weiß,
// Schwarz, Rot, Grün, Blau, Gelb). Plus 6 und plus 12 zeigen dasselbe Schiff
// beschädigt, plus 18 als Wrack.
const SHIP_WHITE = 1;
const SHIP_BLACK = 2;
const SHIP_RED = 3;
const SHIP_GREEN = 4;
const SHIP_BLUE = 5;
const SHIP_YELLOW = 6;

/** Spieler fahren Rot, Blau oder Gelb (look vom Server). */
const PLAYER_SHIPS = [
  { ship: SHIP_RED, color: 0xe2574c },
  { ship: SHIP_BLUE, color: 0x5d8fc9 },
  { ship: SHIP_YELLOW, color: 0xf2b81f },
];
/** Computerschiffe erkennt man an der Farbe: Händler weiß, Piraten schwarz, Patrouillen grün. */
const NPC_SHIPS: Record<Exclude<ShipKind, 'player'>, { ship: number; color: number; label: string }> = {
  merchant: { ship: SHIP_WHITE, color: 0xf7ecd4, label: '#f4ecd8' },
  pirate: { ship: SHIP_BLACK, color: 0x3a4347, label: '#ffb3a8' },
  patrol: { ship: SHIP_GREEN, color: 0x6fc144, label: '#c9f5b0' },
};

// Die Schiffsbilder zeigen mit dem Bug nach unten, Kurs 0 heißt aber "nach Osten".
const SPRITE_TURN = -Math.PI / 2;
const SHIP_SCALE = 0.8;
const LABEL_OFFSET = 62;
const BAR_OFFSET = 46;
const BAR_WIDTH = 46;
const SAIL_TEXT = ['eingeholt', 'halb gesetzt', 'voll gesetzt'];
/** Nur für die Anzeige: Pixel pro Sekunde je Knoten. */
const PIXELS_PER_KNOT = 24;

const MAP_WIDTH = 230;
const MARGIN = 14;
const RELOAD_WIDTH = 130;

// Kacheln für die Türme und die Mauer einer Bucht (zwei Kacheln nebeneinander).
const TOWER = 13;
const TOWER_WALL_RIGHT = 46;
const TOWER_WALL_LEFT = 30;
const WALL_END_LEFT = 64;
const WALL_END_RIGHT = 80;
const BAY_TILES = [TOWER, TOWER_WALL_RIGHT, TOWER_WALL_LEFT, WALL_END_LEFT, WALL_END_RIGHT];

/** Der Hinweis erscheint erst etwas innerhalb der Reichweite, damit der Server sicher zustimmt. */
const TRADE_RANGE_MARGIN = 12;

const DEPTH_SEA = 0;
const DEPTH_DOCK = 1;
const DEPTH_SHALLOW = 2;
const DEPTH_LAND = 3;
const DEPTH_ON_LAND = 4;
const DEPTH_MAP_NAME = 5;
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
  label: Phaser.GameObjects.Text;
  bar: Phaser.GameObjects.Graphics;
  info: ShipInfo;
  /** Zuletzt gezeigter Schadenszustand und Rumpf, um nur bei Änderung neu zu malen. */
  level: number;
  hp: number;
}

function shipNumber(info: ShipInfo): number {
  if (info.kind === 'player') return (PLAYER_SHIPS[info.look % PLAYER_SHIPS.length] ?? PLAYER_SHIPS[0])?.ship ?? SHIP_RED;
  return NPC_SHIPS[info.kind].ship;
}

function shipColor(info: ShipInfo): number {
  if (info.kind === 'player') return (PLAYER_SHIPS[info.look % PLAYER_SHIPS.length] ?? PLAYER_SHIPS[0])?.color ?? 0xffffff;
  return NPC_SHIPS[info.kind].color;
}

function shipFrame(ship: number, level: number): string {
  return `ship (${ship + 6 * level}).png`;
}

export class SeaScene extends Phaser.Scene {
  private readonly session: Session;
  private readonly trade: PortPanel;
  private readonly bay: BayPanel;
  private readonly ships = new Map<number, ShipView>();
  /** Alles, was für die Buchten auf der Karte gemalt wurde. Wird bei Änderungen neu aufgebaut. */
  private bayObjects: Phaser.GameObjects.GameObject[] = [];
  private shownBaysVersion = -1;
  private readonly balls = new Map<number, Phaser.GameObjects.Image>();
  private land!: Grid;
  private keys!: Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

  private statusText!: Phaser.GameObjects.Text;
  private wantedText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private playersText!: Phaser.GameObjects.Text;
  private playersDots!: Phaser.GameObjects.Graphics;
  private mapBack!: Phaser.GameObjects.Graphics;
  private mapDots!: Phaser.GameObjects.Graphics;
  private windArrow!: Phaser.GameObjects.Graphics;
  private windText!: Phaser.GameObjects.Text;
  private reloadBars!: Phaser.GameObjects.Graphics;
  private reloadLeftText!: Phaser.GameObjects.Text;
  private reloadRightText!: Phaser.GameObjects.Text;
  private mapScale = 1;
  private mapHeight = 0;
  private shownRosterVersion = -1;
  private shownStatus = '';

  constructor(session: Session, trade: PortPanel, bay: BayPanel) {
    super('sea');
    this.session = session;
    this.trade = trade;
    this.bay = bay;
  }

  preload(): void {
    this.load.atlasXML(
      'ships',
      `${PACK}/Spritesheet/shipsMiscellaneous_sheet.png`,
      `${PACK}/Spritesheet/shipsMiscellaneous_sheet.xml`,
    );
    this.load.image('tiles', `${PACK}/Tilesheet/tiles_sheet.png`);
  }

  create(): void {
    const world = this.session.world;
    if (!world) throw new Error('Die Szene braucht die Karte vom Server.');
    const width = world.width * world.tileSize;
    const height = world.height * world.tileSize;
    this.land = landGrid(world);

    createWaterTexture(this, 'tiles', 'water', world.tileSize);
    this.add.tileSprite(0, 0, width, height, 'water').setOrigin(0).setDepth(DEPTH_SEA);

    // Hafenbecken: Der helle Kreis zeigt, wo man handeln kann und sicher ist.
    // Er liegt unter dem Land, deshalb ist nur der Teil im Wasser zu sehen.
    const docks = this.add.graphics().setDepth(DEPTH_DOCK);
    for (const port of this.session.ports) {
      docks.fillStyle(0xffffff, 0.16).fillCircle(port.dock.x, port.dock.y, this.session.tradeRange);
      docks.lineStyle(4, 0xffffff, 0.55).strokeCircle(port.dock.x, port.dock.y, this.session.tradeRange);
    }

    createMapLayers(this, 'tiles', buildMapTiles(world, this.session.ports, this.land), world.tileSize, {
      shallow: DEPTH_SHALLOW,
      land: DEPTH_LAND,
      top: DEPTH_ON_LAND,
    });
    for (const label of world.labels) {
      const sea = label.kind === 'sea';
      this.add
        .text(label.x * world.tileSize, label.y * world.tileSize, label.name, {
          ...TEXT_STYLE,
          fontSize: sea ? '26px' : '20px',
          fontStyle: sea ? 'italic' : 'bold',
          stroke: sea ? '#3f8fb8' : '#2f6b3a',
        })
        .setOrigin(0.5)
        .setAlpha(sea ? 0.6 : 0.9)
        .setDepth(DEPTH_MAP_NAME);
    }
    for (const port of this.session.ports) {
      this.add
        .text(
          (port.fort.x + FORT_TILES.length / 2) * world.tileSize,
          port.fort.y * world.tileSize - 12,
          port.name,
          { ...TEXT_STYLE, color: '#fff3a6', stroke: '#6b4420' },
        )
        .setOrigin(0.5)
        .setDepth(DEPTH_MAP_NAME);
    }

    // Einzelne Kacheln für die Buchten aus dem Kachelbild herauslösen.
    const tiles = this.textures.get('tiles');
    for (const tile of BAY_TILES) {
      const { sx, sy } = sheetPosition(tile, world.tileSize);
      tiles.add(`tile${tile}`, 0, sx, sy, world.tileSize, world.tileSize);
    }

    this.cameras.main.setBounds(0, 0, width, height);
    this.cameras.main.setBackgroundColor(0x9bdcf5);
    this.cameras.main.centerOn(width / 2, height / 2);

    this.createInput();
    this.createHud(width, height);
    this.layoutHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layoutHud, this);
    this.session.onFx = (fx) => this.showFx(fx);
  }

  override update(): void {
    this.readRudder();

    const view = this.session.sampleView();
    this.syncShips(view.ships);
    this.syncBalls(view);

    const own = view.ships.find((s) => s.id === this.session.selfId);
    if (own) {
      this.cameras.main.centerOn(own.x, own.y);
      const { gold, cargo, capacity } = this.session.you;
      const used = Object.values(cargo).reduce((sum, n) => sum + n, 0);
      const knots = Math.round(own.v / PIXELS_PER_KNOT);
      const maxHp = this.session.ships.get(own.id)?.maxHp ?? own.hp;
      const status =
        `Gold: ${gold}\nLaderaum: ${used} von ${capacity}\n` +
        `Crew: ${this.session.you.crew} von ${this.session.you.maxCrew}\nRumpf: ${own.hp} von ${maxHp}\n` +
        `Segel: ${SAIL_TEXT[own.s] ?? ''}\nFahrt: ${knots} Knoten`;
      if (status !== this.shownStatus) {
        this.shownStatus = status;
        this.statusText.setText(status);
      }
    }
    this.wantedText.setVisible(this.session.you.wanted);
    this.trade.setNearby(own ? this.portInRange(own) : null);
    if (this.shownBaysVersion !== this.session.baysVersion) this.drawBays();
    this.bay.setNearby(own ? this.bayInRange(own) : null);

    this.windArrow.setRotation(view.wind);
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
          // Im Hafen oder in der eigenen Bucht an Land gehen.
          if (!this.trade.toggle()) this.bay.toggle();
          break;
        case 'Escape':
          this.trade.back();
          this.bay.close();
          break;
        case 'ArrowUp':
        case 'KeyW':
          // Wer Segel setzt, legt ab.
          this.trade.close();
          this.bay.close();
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

  // -------------------------------------------------------------------------
  // Buchten
  // -------------------------------------------------------------------------

  /** Malt alle Buchten neu: Becken, Steg, Türme, Mauer und wem sie gehört. */
  private drawBays(): void {
    this.shownBaysVersion = this.session.baysVersion;
    for (const object of this.bayObjects) object.destroy();
    this.bayObjects = [];
    const ts = this.session.world?.tileSize ?? 64;

    for (const bay of this.session.bays) {
      const own = bay.id === this.session.you.bayId;
      const taken = bay.ownerId !== 0;
      const plotX = (bay.plot.x + 1) * ts;
      const plotY = (bay.plot.y + 0.5) * ts;

      // Becken: die eigene Bucht gelb, vergebene weiß, freie nur angedeutet.
      const basin = this.add.graphics().setDepth(DEPTH_DOCK);
      const color = own ? 0xfff3a6 : 0xffffff;
      basin.fillStyle(color, taken ? 0.16 : 0.07).fillCircle(bay.dock.x, bay.dock.y, this.session.bayRange);
      basin.lineStyle(4, color, taken ? 0.55 : 0.25).strokeCircle(bay.dock.x, bay.dock.y, this.session.bayRange);
      this.bayObjects.push(basin);

      // Steg: Planken vom Bauplatz ins Becken.
      if (bay.steg > 0) {
        const jetty = this.add.graphics().setDepth(DEPTH_ON_LAND);
        const angle = Math.atan2(bay.dock.y - plotY, bay.dock.x - plotX);
        const length = Math.hypot(bay.dock.x - plotX, bay.dock.y - plotY) - 34;
        jetty.setPosition(plotX, plotY).setRotation(angle);
        jetty.fillStyle(0x6b4420, 1).fillRect(20, -9, length - 20, 18);
        jetty.fillStyle(0xb98a4e, 1).fillRect(22, -7, length - 24, 14);
        jetty.fillStyle(0x6b4420, 0.8);
        for (let x = 34; x < length - 6; x += 12) jetty.fillRect(x, -7, 2, 14);
        this.bayObjects.push(jetty);
      }

      // Türme und Mauer auf den zwei Kacheln des Bauplatzes.
      const wall = bay.mauer > 0;
      const left = bay.tuerme >= 1 ? (wall ? TOWER_WALL_RIGHT : TOWER) : wall ? WALL_END_LEFT : 0;
      const right = bay.tuerme >= 2 ? (wall ? TOWER_WALL_LEFT : TOWER) : wall ? WALL_END_RIGHT : 0;
      [left, right].forEach((tile, index) => {
        if (!tile) return;
        const image = this.add
          .image((bay.plot.x + index + 0.5) * ts, plotY, 'tiles', `tile${tile}`)
          .setDepth(DEPTH_ON_LAND + 0.5);
        this.bayObjects.push(image);
      });

      const owner = own ? 'Deine Bucht' : taken ? `Bucht von ${bay.ownerName}` : 'Freie Bucht';
      const label = this.add
        .text(plotX, bay.plot.y * ts - 10, `${owner}\n${bay.name}`, {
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
      if (view && (view.info.look !== info.look || view.info.name !== info.name || view.info.kind !== info.kind)) {
        this.removeShip(state.id, view);
        view = undefined;
      }
      if (!view) {
        const own = state.id === this.session.selfId;
        const sprite = this.add
          .image(state.x, state.y, 'ships', shipFrame(shipNumber(info), 0))
          .setScale(SHIP_SCALE)
          .setDepth(DEPTH_SHIP + (own ? 1 : 0));
        const color = own ? '#fff3a6' : info.kind === 'player' ? '#ffffff' : NPC_SHIPS[info.kind].label;
        const label = this.add
          .text(state.x, state.y, info.name, {
            ...TEXT_STYLE,
            fontSize: info.kind === 'player' ? '18px' : '15px',
            color,
          })
          .setOrigin(0.5)
          .setDepth(DEPTH_LABEL);
        const bar = this.add.graphics().setDepth(DEPTH_LABEL);
        view = { sprite, label, bar, info, level: 0, hp: -1 };
        this.ships.set(state.id, view);
      }

      // Je kaputter das Schiff, desto zerrissener die Segel.
      const part = state.hp / Math.max(1, info.maxHp);
      const level = part > 0.66 ? 0 : part > 0.33 ? 1 : 2;
      if (level !== view.level) {
        view.level = level;
        view.sprite.setFrame(shipFrame(shipNumber(info), level));
      }
      if (state.hp !== view.hp) {
        view.hp = state.hp;
        const color = part > 0.5 ? 0x5fd35f : part > 0.25 ? 0xf2c230 : 0xe2574c;
        view.bar.clear();
        view.bar.fillStyle(0x1d4f6e, 0.9).fillRect(-BAR_WIDTH / 2 - 2, -2, BAR_WIDTH + 4, 9);
        view.bar.fillStyle(color, 1).fillRect(-BAR_WIDTH / 2, 0, BAR_WIDTH * Math.min(1, Math.max(0, part)), 5);
      }

      view.sprite
        .setPosition(state.x, state.y)
        .setRotation(state.h + SPRITE_TURN)
        // Durchscheinend, solange das Schiff nach dem Neustart geschützt ist.
        .setAlpha(state.p ? 0.55 : 1);
      view.label.setPosition(state.x, state.y - LABEL_OFFSET);
      view.bar.setPosition(state.x, state.y - BAR_OFFSET);
    }

    for (const [id, view] of this.ships) {
      if (!seen.has(id)) this.removeShip(id, view);
    }
  }

  private removeShip(id: number, view: ShipView): void {
    view.sprite.destroy();
    view.label.destroy();
    view.bar.destroy();
    this.ships.delete(id);
  }

  private syncBalls(view: View): void {
    const seen = new Set<number>();
    for (const ball of view.balls) {
      seen.add(ball.id);
      let image = this.balls.get(ball.id);
      if (!image) {
        image = this.add.image(ball.x, ball.y, 'ships', 'cannonBall.png').setScale(1.3).setDepth(DEPTH_BALL);
        this.balls.set(ball.id, image);
      }
      image.setPosition(ball.x, ball.y);
    }
    for (const [id, image] of this.balls) {
      if (seen.has(id)) continue;
      image.destroy();
      this.balls.delete(id);
    }
  }

  // -------------------------------------------------------------------------
  // Treffer, Einschläge, sinkende Schiffe
  // -------------------------------------------------------------------------

  private showFx(fx: FxMsg): void {
    // Nur zeigen, was in der Nähe des Bildausschnitts liegt.
    const cam = this.cameras.main;
    if (Math.abs(fx.x - cam.midPoint.x) > cam.width || Math.abs(fx.y - cam.midPoint.y) > cam.height) return;

    if (fx.kind === 'hit') {
      this.puff(fx.x, fx.y, 'explosion3.png', 0.7, 1.3, 320);
    } else if (fx.kind === 'sunk') {
      const info = fx.id === undefined ? undefined : this.session.ships.get(fx.id);
      const view = fx.id === undefined ? undefined : this.ships.get(fx.id);
      const number = view ? shipNumber(view.info) : info ? shipNumber(info) : SHIP_WHITE;
      const wreck = this.add
        .image(fx.x, fx.y, 'ships', `ship (${18 + number}).png`)
        .setScale(SHIP_SCALE)
        .setRotation(view ? view.sprite.rotation : 0)
        .setDepth(DEPTH_WRECK);
      this.tweens.add({ targets: wreck, alpha: 0, scale: SHIP_SCALE * 0.8, duration: 2600, onComplete: () => wreck.destroy() });
      this.puff(fx.x, fx.y, 'explosion1.png', 0.6, 1.5, 650);
    } else {
      // Einschlag im Wasser (weiß) oder an Land (sandfarben).
      const ring = this.add.circle(fx.x, fx.y, 5, fx.kind === 'splash' ? 0xffffff : 0xd9c9a0, 0.85).setDepth(DEPTH_FX);
      this.tweens.add({ targets: ring, scale: 3.2, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
    }
  }

  private puff(x: number, y: number, frame: string, from: number, to: number, duration: number): void {
    const image = this.add.image(x, y, 'ships', frame).setScale(from).setDepth(DEPTH_FX);
    this.tweens.add({ targets: image, scale: to, alpha: 0, duration, onComplete: () => image.destroy() });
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
    this.statusText = fixed(this.add.text(0, 0, '', { ...TEXT_STYLE, lineSpacing: 4 })).setOrigin(0, 1);
    this.wantedText = fixed(
      this.add.text(0, 0, 'Gesucht! Patrouillen jagen dich.', { ...TEXT_STYLE, color: '#ffd0c8', stroke: '#8c1f14' }),
    )
      .setOrigin(0, 1)
      .setVisible(false);
    this.helpText = fixed(
      this.add.text(
        0,
        0,
        'Ruder: ← → oder A D     Segel: ↑ ↓ oder W S     Feuern: Q links, E rechts, Leertaste beide     An Land gehen: H',
        { ...TEXT_STYLE, fontSize: '15px', strokeThickness: 3 },
      ),
    ).setOrigin(0.5, 1);

    // Nachladen: je ein Balken für die linke und die rechte Breitseite.
    this.reloadBars = fixed(this.add.graphics());
    const small = { ...TEXT_STYLE, fontSize: '14px', strokeThickness: 3 };
    this.reloadLeftText = fixed(this.add.text(0, 0, 'Q  Backbord', small)).setOrigin(1, 1);
    this.reloadRightText = fixed(this.add.text(0, 0, 'Steuerbord  E', small)).setOrigin(0, 1);

    // Seekarte: Das Land wird einmal gemalt, die Schiffe in jedem Bild.
    this.mapScale = MAP_WIDTH / worldWidth;
    this.mapHeight = worldHeight * this.mapScale;
    const tile = (this.session.world?.tileSize ?? 64) * this.mapScale;
    this.mapBack = fixed(this.add.graphics());
    this.mapBack.fillStyle(0x1d4f6e, 0.55).fillRect(-4, -4, MAP_WIDTH + 8, this.mapHeight + 8);
    this.mapBack.fillStyle(0x7fcdee, 0.9).fillRect(0, 0, MAP_WIDTH, this.mapHeight);
    this.mapBack.fillStyle(0xf3deb0, 1);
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
            this.mapBack.fillRect(start * block, by * block, (bx - start) * block, block + 0.5);
            start = -1;
          }
        }
      });
    }
    // Häfen als rote Punkte.
    for (const port of this.session.ports) {
      const x = (port.fort.x + 1) * tile;
      const y = (port.fort.y + 1) * tile;
      this.mapBack.fillStyle(0x6b4420, 1).fillCircle(x, y, 4);
      this.mapBack.fillStyle(0xe2574c, 1).fillCircle(x, y, 2.5);
    }
    this.mapDots = fixed(this.add.graphics());

    // Windpfeil: zeigt, wohin der Wind weht. Mit dem Wind im Rücken ist man am schnellsten.
    this.windArrow = fixed(this.add.graphics());
    this.windArrow.fillStyle(0x1d4f6e, 0.55).fillCircle(0, 0, 24);
    this.windArrow.fillStyle(0xffffff, 1);
    this.windArrow.fillRect(-16, -3, 22, 6);
    this.windArrow.fillTriangle(4, -11, 4, 11, 20, 0);
    this.windText = fixed(this.add.text(0, 0, 'Wind', { ...TEXT_STYLE, fontSize: '15px', strokeThickness: 3 })).setOrigin(1, 0.5);
  }

  private layoutHud(): void {
    const { width, height } = this.scale;
    this.playersText.setPosition(MARGIN + 22, MARGIN);
    this.playersDots.setPosition(MARGIN, MARGIN);
    this.statusText.setPosition(MARGIN, height - MARGIN);
    this.wantedText.setPosition(MARGIN, height - MARGIN - 190);
    const showHelp = width >= 1250;
    this.helpText.setPosition(width / 2, height - MARGIN).setVisible(showHelp);
    const reloadY = height - MARGIN - (showHelp ? 30 : 4);
    this.reloadBars.setPosition(width / 2, reloadY);
    this.reloadLeftText.setPosition(width / 2 - RELOAD_WIDTH - 22, reloadY + 4);
    this.reloadRightText.setPosition(width / 2 + RELOAD_WIDTH + 22, reloadY + 4);
    this.mapBack.setPosition(width - MAP_WIDTH - MARGIN, MARGIN);
    this.mapDots.setPosition(width - MAP_WIDTH - MARGIN, MARGIN);
    this.windArrow.setPosition(width - MARGIN - 26, MARGIN + this.mapHeight + 40);
    this.windText.setPosition(width - MARGIN - 60, MARGIN + this.mapHeight + 40);
  }

  /** Zwei Balken: voll und hell heißt geladen, sonst füllt er sich beim Nachladen. */
  private drawReload(): void {
    const now = performance.now();
    const { left, right, durationMs } = this.session.reload;
    const part = (until: number): number => 1 - Math.min(1, Math.max(0, (until - now) / durationMs));
    this.reloadBars.clear();
    for (const [side, value] of [
      [-1, part(left)],
      [1, part(right)],
    ] as const) {
      const x = side < 0 ? -RELOAD_WIDTH - 12 : 12;
      this.reloadBars.fillStyle(0x1d4f6e, 0.75).fillRect(x - 2, -12, RELOAD_WIDTH + 4, 14);
      this.reloadBars.fillStyle(value >= 1 ? 0xfff3a6 : 0xc8442f, 1);
      // Der linke Balken füllt sich zur Mitte hin, der rechte von der Mitte weg.
      const w = RELOAD_WIDTH * value;
      this.reloadBars.fillRect(side < 0 ? x + RELOAD_WIDTH - w : x, -10, w, 10);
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
      this.playersDots.fillStyle(shipColor(p), 1).fillCircle(8, lineHeight * (index + 0.5) - 2, 6);
    });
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
    for (const state of states) {
      const info = this.session.ships.get(state.id);
      if (!info) continue;
      const own = state.id === this.session.selfId;
      const x = state.x * this.mapScale;
      const y = state.y * this.mapScale;
      if (info.kind !== 'player') {
        // Computerschiffe als kleine Punkte.
        this.mapDots.fillStyle(0x1d4f6e, 1).fillCircle(x, y, 2.6);
        this.mapDots.fillStyle(shipColor(info), 1).fillCircle(x, y, 1.7);
        continue;
      }
      this.mapDots.fillStyle(own ? 0xffffff : 0x1d4f6e, 1).fillCircle(x, y, own ? 5 : 4);
      this.mapDots.fillStyle(shipColor(info), 1).fillCircle(x, y, own ? 3.5 : 3);
    }
  }
}
