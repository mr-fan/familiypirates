// Die Spielszene: Meer, Inseln, Schiffe, Kamera und Tastatur.
// Phaser zeigt nur an. Wo die Schiffe sind, bestimmt allein der Server.

import * as Phaser from 'phaser';
import type { PortInfo, Rudder, ShipState } from '../../../shared/protocol.ts';
import { createMapLayers, createWaterTexture } from '../mapArt.ts';
import type { Session } from '../session.ts';
import { FORT_TILES, buildMapTiles, landGrid, type Grid } from '../tiles.ts';
import type { TradePanel } from '../tradePanel.ts';

const PACK = 'assets/kenney_pirate_pack';

/** Schiffsbild und Farbe je Aussehen (look), das der Server vergibt. */
const LOOKS = [
  { frame: 'ship (1).png', color: 0xf7ecd4 },
  { frame: 'ship (3).png', color: 0xe2574c },
  { frame: 'ship (5).png', color: 0x5d8fc9 },
  { frame: 'ship (4).png', color: 0x6fc144 },
  { frame: 'ship (6).png', color: 0xf2b81f },
  { frame: 'ship (2).png', color: 0x5d6b70 },
];

// Die Schiffsbilder zeigen mit dem Bug nach unten, Kurs 0 heißt aber "nach Osten".
const SPRITE_TURN = -Math.PI / 2;
const SHIP_SCALE = 0.8;
const LABEL_OFFSET = 58;
const SAIL_TEXT = ['eingeholt', 'halb gesetzt', 'voll gesetzt'];
/** Nur für die Anzeige: Pixel pro Sekunde je Knoten. */
const PIXELS_PER_KNOT = 24;

const MAP_WIDTH = 230;
const MARGIN = 14;

/** Der Hinweis erscheint erst etwas innerhalb der Reichweite, damit der Server sicher zustimmt. */
const TRADE_RANGE_MARGIN = 12;

const DEPTH_SEA = 0;
const DEPTH_DOCK = 1;
const DEPTH_SHALLOW = 2;
const DEPTH_LAND = 3;
const DEPTH_ON_LAND = 4;
const DEPTH_MAP_NAME = 5;
const DEPTH_SHIP = 10;
const DEPTH_LABEL = 11;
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
  look: number;
  name: string;
}

function lookOf(look: number): { frame: string; color: number } {
  return LOOKS[look % LOOKS.length] ?? { frame: 'ship (1).png', color: 0xffffff };
}

export class SeaScene extends Phaser.Scene {
  private readonly session: Session;
  private readonly trade: TradePanel;
  private readonly ships = new Map<number, ShipView>();
  private land!: Grid;
  private keys!: Record<'left' | 'right' | 'a' | 'd', Phaser.Input.Keyboard.Key>;

  private statusText!: Phaser.GameObjects.Text;
  private helpText!: Phaser.GameObjects.Text;
  private playersText!: Phaser.GameObjects.Text;
  private playersDots!: Phaser.GameObjects.Graphics;
  private mapBack!: Phaser.GameObjects.Graphics;
  private mapDots!: Phaser.GameObjects.Graphics;
  private mapScale = 1;
  private shownPlayersVersion = -1;
  private shownStatus = '';

  constructor(session: Session, trade: TradePanel) {
    super('sea');
    this.session = session;
    this.trade = trade;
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

    // Hafenbecken: Der helle Kreis zeigt, wo man handeln kann. Er liegt unter
    // dem Land, deshalb ist nur der Teil im Wasser zu sehen.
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

    this.cameras.main.setBounds(0, 0, width, height);
    this.cameras.main.setBackgroundColor(0x9bdcf5);
    this.cameras.main.centerOn(width / 2, height / 2);

    this.createInput();
    this.createHud(width, height);
    this.layoutHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layoutHud, this);
  }

  override update(): void {
    this.readRudder();

    const states = this.session.sampleShips();
    this.syncShips(states);

    const own = states.find((s) => s.id === this.session.selfId);
    if (own) {
      this.cameras.main.centerOn(own.x, own.y);
      const { gold, cargo, capacity } = this.session.you;
      const used = Object.values(cargo).reduce((sum, n) => sum + n, 0);
      const knots = Math.round(own.v / PIXELS_PER_KNOT);
      const status =
        `Gold: ${gold}\nLaderaum: ${used} von ${capacity}\n` +
        `Segel: ${SAIL_TEXT[own.s] ?? ''}\nFahrt: ${knots} Knoten`;
      if (status !== this.shownStatus) {
        this.shownStatus = status;
        this.statusText.setText(status);
      }
    }
    this.trade.setNearby(own ? this.portInRange(own) : null);

    this.drawMapDots(states);
    if (this.shownPlayersVersion !== this.session.playersVersion) this.drawPlayerList();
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

    // Segel: jeder Tastendruck eine Stufe.
    keyboard.on('keydown', (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === 'KeyE') {
        this.trade.toggle();
      } else if (event.code === 'Escape') {
        this.trade.close();
      } else if (event.code === 'ArrowUp' || event.code === 'KeyW') {
        // Wer Segel setzt, legt ab.
        this.trade.close();
        this.session.changeSails(1);
      } else if (event.code === 'ArrowDown' || event.code === 'KeyS') {
        this.session.changeSails(-1);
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

  // -------------------------------------------------------------------------
  // Schiffe
  // -------------------------------------------------------------------------

  private syncShips(states: ShipState[]): void {
    const seen = new Set<number>();
    for (const state of states) {
      const info = this.session.players.get(state.id);
      // Erst anzeigen, wenn auch der Name bekannt ist.
      if (!info) continue;
      seen.add(state.id);

      let view = this.ships.get(state.id);
      if (view && (view.look !== info.look || view.name !== info.name)) {
        this.removeShip(state.id, view);
        view = undefined;
      }
      if (!view) {
        const own = state.id === this.session.selfId;
        const sprite = this.add
          .image(state.x, state.y, 'ships', lookOf(info.look).frame)
          .setScale(SHIP_SCALE)
          .setDepth(DEPTH_SHIP + (own ? 1 : 0));
        const label = this.add
          .text(state.x, state.y, info.name, { ...TEXT_STYLE, color: own ? '#fff3a6' : '#ffffff' })
          .setOrigin(0.5)
          .setDepth(DEPTH_LABEL);
        view = { sprite, label, look: info.look, name: info.name };
        this.ships.set(state.id, view);
      }

      view.sprite.setPosition(state.x, state.y).setRotation(state.h + SPRITE_TURN);
      view.label.setPosition(state.x, state.y - LABEL_OFFSET);
    }

    for (const [id, view] of this.ships) {
      if (!seen.has(id)) this.removeShip(id, view);
    }
  }

  private removeShip(id: number, view: ShipView): void {
    view.sprite.destroy();
    view.label.destroy();
    this.ships.delete(id);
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
    this.helpText = fixed(
      this.add.text(0, 0, 'Ruder: ← → oder A D     Segel setzen: ↑ oder W     Segel einholen: ↓ oder S     Im Hafen handeln: E', {
        ...TEXT_STYLE,
        fontSize: '15px',
        strokeThickness: 3,
      }),
    ).setOrigin(0.5, 1);

    // Seekarte: Die Inseln werden einmal gemalt, die Schiffe in jedem Bild.
    this.mapScale = MAP_WIDTH / worldWidth;
    const mapHeight = worldHeight * this.mapScale;
    const tile = (this.session.world?.tileSize ?? 64) * this.mapScale;
    this.mapBack = fixed(this.add.graphics());
    this.mapBack.fillStyle(0x1d4f6e, 0.55).fillRect(-4, -4, MAP_WIDTH + 8, mapHeight + 8);
    this.mapBack.fillStyle(0x7fcdee, 0.9).fillRect(0, 0, MAP_WIDTH, mapHeight);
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
  }

  private layoutHud(): void {
    const { width, height } = this.scale;
    this.playersText.setPosition(MARGIN + 22, MARGIN);
    this.playersDots.setPosition(MARGIN, MARGIN);
    this.statusText.setPosition(MARGIN, height - MARGIN);
    this.helpText.setPosition(width / 2, height - MARGIN).setVisible(width >= 1100);
    this.mapBack.setPosition(width - MAP_WIDTH - MARGIN, MARGIN);
    this.mapDots.setPosition(width - MAP_WIDTH - MARGIN, MARGIN);
  }

  private drawPlayerList(): void {
    this.shownPlayersVersion = this.session.playersVersion;
    const players = [...this.session.players.values()].sort((a, b) => a.id - b.id);
    this.playersText.setText(players.map((p) => (p.id === this.session.selfId ? `${p.name} (du)` : p.name)));
    this.playersDots.clear();
    const lineHeight = players.length > 0 ? this.playersText.height / players.length : 0;
    players.forEach((p, index) => {
      this.playersDots.fillStyle(0x1d4f6e, 1).fillCircle(8, lineHeight * (index + 0.5) - 2, 8);
      this.playersDots.fillStyle(lookOf(p.look).color, 1).fillCircle(8, lineHeight * (index + 0.5) - 2, 6);
    });
  }

  private drawMapDots(states: ShipState[]): void {
    this.mapDots.clear();
    for (const state of states) {
      const info = this.session.players.get(state.id);
      if (!info) continue;
      const own = state.id === this.session.selfId;
      const x = state.x * this.mapScale;
      const y = state.y * this.mapScale;
      this.mapDots.fillStyle(own ? 0xffffff : 0x1d4f6e, 1).fillCircle(x, y, own ? 5 : 4);
      this.mapDots.fillStyle(lookOf(info.look).color, 1).fillCircle(x, y, own ? 3.5 : 3);
    }
  }
}
