// Lädt und prüft die Datendateien aus data/.
// Spielwerte stehen dort und nicht im Code (Netzwerkregel 6).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CONTRACT_KINDS,
  RELATIVE_BONUSES,
  CAMPAIGNS,
  DIFFICULTIES,
  EXAM_TASKS,
  FOE_FIGURES,
  FOE_VOICES,
  FOE_KINDS,
  ID_PATTERN,
  MUSIC_OCCASIONS,
  NATIONS,
  PORT_VIEWS,
  SAIL_LEVELS,
  SETTING_KEYS,
  SHIP_MODELS,
  isSettingValue,
  type CampaignLength,
  type Cost,
  type ContractKind,
  type Difficulty,
  type ExamTask,
  type FeatureInfo,
  type FoeFigure,
  type FoeVoice,
  type FoeKind,
  type LandmarkInfo,
  CARD_FIGURES,
  type CardGuest,
  RESCUE_SOURCES,
  type RescueSource,
  PUZZLE_KINDS,
  PUZZLE_LOOKS,
  type PuzzleKind,
  type PuzzleLook,
  type MusicList,
  type Nation,
  type PortPrice,
  type PortView,
  type RelativeBonus,
  type SettingKey,
  type ShipModel,
} from '../../shared/protocol.ts';

export interface GameConfig {
  port: number;
  maxPlayers: number;
  tickRate: number;
  startShip: string;
  /** Gold, mit dem ein neuer Kapitän beginnt. */
  startGold: number;
  /** So nah (in Pixeln) muss ein Schiff am Hafenbecken sein, um zu handeln. */
  tradeRange: number;
  /** Abstand zwischen zwei automatischen Speicherungen. */
  saveIntervalSeconds: number;
  /** Dürfen Spieler sich gegenseitig beschießen? */
  pvp: boolean;
  /** So nah (in Pixeln) muss ein Schiff an einer Bucht sein, um an Land zu gehen. */
  bayRange: number;
  /** Kapitänsprüfung: Gold je Aufgabe und für alle zusammen. Fehlt der Abschnitt, gibt es keine Prüfung. */
  exam: { rewards: Record<ExamTask, number>; bonus: number } | null;
  /** Verstecke: ab welcher Stufe des Haupthauses, wie viele je Stufe, und was eines kostet. */
  hideouts: { minMainHouse: number; perLevel: number; gold: number; goods: Record<string, number> };
  crew: CrewConfig;
  bay: BayConfig;
  combat: CombatConfig;
  wind: WindConfig;
}

export interface CrewConfig {
  /** Preis für einen Matrosen in der Taverne. */
  hirePrice: number;
  /** Anteil der Crew, der beim Versenken verloren geht (0 bis 1). */
  sinkLoss: number;
  /** Ganz ohne Crew dauert das Nachladen so viel mal länger. */
  slowestReloadFactor: number;
}

export interface BayConfig {
  /** Reparatur am eigenen Steg in Rumpfpunkten pro Sekunde. */
  repairPerSecond: number;
  /** Lagerplätze je Stufe des Lagers. */
  storagePerLevel: number;
  /** Zusätzliche Plätze für Crew je Stufe der Taverne. */
  crewPerLevel: number;
  /** So weit schießen die Türme (Pixel) und so lange laden sie nach. */
  towerRange: number;
  towerReloadSeconds: number;
}

/** Ein Ausbau fürs Schiff. Die Wirkung gilt je Stufe. */
export interface UpgradeDef {
  name: string;
  text: string;
  hull: number;
  cannons: number;
  speedPercent: number;
  cargo: number;
  levels: Cost[];
}

/** Die Gebäude der eigenen Bucht. Was sie bewirken, steht im Code und in game.json ("bay"). */
export const BUILDING_IDS = ['haupthaus', 'steg', 'lager', 'werft', 'taverne', 'tuerme', 'mauer'] as const;
export type BuildingId = (typeof BUILDING_IDS)[number];

export interface BuildingDef {
  name: string;
  text: string;
  levels: Cost[];
}

export interface IslandData {
  /** Hafen, in dem man einzahlt. */
  port: string;
  name: string;
  levels: (Cost & { name: string })[];
}

export interface BayData {
  name: string;
  /** Linke der zwei Landkacheln für Türme und Mauer. */
  plot: [number, number];
  /** Mitte des Beckens in Kacheln, Kommazahlen erlaubt (muss im Wasser liegen). */
  dock: [number, number];
}

export interface CombatConfig {
  /** Geschwindigkeit der Kugeln in Pixeln pro Sekunde. */
  ballSpeed: number;
  /** So weit fliegt eine Kugel in Pixeln. */
  ballRange: number;
  /** Schaden je Treffer in Rumpfpunkten. */
  ballDamage: number;
  /** Streuung der Kugeln einer Breitseite in Grad. */
  spreadDegrees: number;
  /** So lange bleibt ein versenkter Spieler weg. */
  respawnSeconds: number;
  /** So lange ist ein Spieler nach dem Neustart geschützt. */
  protectSeconds: number;
  /** Anteil der Ladung, den ein versenkter Spieler verliert (0 bis 1). */
  sinkCargoLoss: number;
  /** Reparatur im Hafenbecken in Rumpfpunkten pro Sekunde. */
  repairPerSecond: number;
  /** So lange jagt eine Patrouille einen Spieler, dessen Angriff sie gesehen hat. */
  wantedSeconds: number;
  /** So lange wehrt sich ein Handelsschiff gegen den, der es beschossen hat. */
  defendSeconds: number;
}

export interface WindConfig {
  /** Richtung, in die der Wind im Mittel weht: 0 = nach Osten, 90 = nach Süden. */
  blowsTowardDegrees: number;
  /** So weit dreht der Wind höchstens nach beiden Seiten. */
  swingDegrees: number;
  /** Etwa so oft sucht sich der Wind eine neue Richtung. */
  changeSeconds: number;
  /** Anteil der Geschwindigkeit, der genau gegen den Wind bleibt (0 bis 1). */
  headwindFactor: number;
}

export type NpcBehavior = 'merchant' | 'pirate' | 'patrol';

/** Eine Sorte Computerschiffe. */
export interface NpcDef {
  name: string;
  behavior: NpcBehavior;
  /** Schiffstyp aus ships.json. */
  ship: string;
  /** Anzahl auf der Karte. Bei Patrouillen: Anzahl je Hafen. */
  count: number;
  /** So weit sieht das Schiff Gegner (Pixel). */
  sightRange: number;
  /** So lange dauert es, bis nach dem Versenken ein neues kommt. */
  respawnSeconds: number;
  /** Beute: Gold von/bis und Wareneinheiten von/bis. */
  lootGold: [number, number];
  lootCargo: [number, number];
}

export interface ShipType {
  name: string;
  /** Kollisionsradius in Pixeln. */
  radius: number;
  /** Höchstgeschwindigkeit in Pixeln pro Sekunde. */
  maxSpeed: number;
  acceleration: number;
  deceleration: number;
  /** Drehgeschwindigkeit bei voller Fahrt in Bogenmaß pro Sekunde. */
  turnRate: number;
  /** Anteil der Drehgeschwindigkeit, der auch im Stand bleibt (0 bis 1). */
  minTurnFactor: number;
  /** Anteil der Höchstgeschwindigkeit je Segelstellung. */
  sailSpeedFactors: number[];
  /** Zusätzliches Abbremsen, solange das Schiff an Land oder Kartenrand schrammt. */
  groundingDrag: number;
  /** Platz im Laderaum in Einheiten. */
  cargoCapacity: number;
  /** Rumpfpunkte eines heilen Schiffs. */
  hull: number;
  /** Kugeln je Breitseite. */
  cannons: number;
  /** Nachladezeit je Seite. */
  reloadSeconds: number;
  /** Plätze für Crew. */
  crew: number;
  /** Welches Schiffsbild gezeigt wird. */
  model: ShipModel;
  /** Beschreibung für die Werft. */
  text: string;
  /** Preis in der Werft. Fehlt er, kann man das Schiff nicht kaufen. */
  price: Cost | null;
  /** So hoch muss die Werft in der eigenen Bucht sein, um es zu kaufen. */
  needsYard: number;
}

export interface GoodType {
  name: string;
  /** Name des Symbols im Paket Piratenspiel-Assets, z. B. "zucker". */
  symbol: string;
}

export interface PortData {
  name: string;
  nation: string;
  /** Flagge der Patrouillen dieses Hafens. */
  flag: Nation;
  info: string;
  /** Stadtbild für die Hafenansicht. */
  view: PortView;
  /** Gibt es hier einen Gouverneur? */
  governor: boolean;
  /** Stellt jemand hier Kaperbriefe der Nation aus, unter deren Flagge der Hafen steht? */
  letters: boolean;
  /** Linke obere Ecke der Festung (2 x 2 Kacheln, muss auf Land stehen). */
  fort: [number, number];
  /** Mitte des Hafenbeckens in Kacheln, Kommazahlen erlaubt (muss im Wasser liegen). */
  dock: [number, number];
  prices: Record<string, PortPrice>;
}

/** Ein Schatzort mit den Hinweisen, die auf den Kartenteilen stehen. */
export interface LandmarkData extends LandmarkInfo {
  /** Auf welcher Insel, z. B. "auf Jamaika". */
  island: string;
  /** Wo dort, z. B. "an der Westspitze". */
  coast: string;
  /** Rätselspruch zum Ort selbst. */
  hint: string;
  /** Welches Rätsel dort wartet, und wie es aussieht. */
  puzzle: PuzzleKind;
  look: PuzzleLook;
}

/** Sonderaufträge: jemanden von einem Piratenschiff befreien, aus rescues.json. */
export interface RescueConfig {
  /** Wann der erste kommt, wie lange Pause ist und wie lange er aushängt. */
  firstSeconds: number;
  pauseSeconds: number;
  offerSeconds: number;
  ship: string;
  hullFactor: number;
  /** So viel Rumpf bleibt immer übrig: Versenken lässt sich das Schiff nicht. */
  keepHull: number;
  /** Höchste Fahrt im Vergleich zum Schiff des Verfolgers, und mit zerfetzten Segeln. */
  pace: number;
  lamePace: number;
  /** Wie weit weg es auftaucht, von bis (Pixel). */
  distance: [number, number];
  /** Ab dieser Nähe flieht es (Pixel). */
  fleeRange: number;
  lootGold: [number, number];
  gold: Record<RescueSource, [number, number]>;
  reputation: number;
  /** Ware, die der Händler zum Dank verschenkt. */
  goods: number;
  pirates: string[];
}

/** Das Kartenspiel in den Tavernen, aus cards.json. */
export interface CardsConfig {
  /** Um so viel Gold kann man spielen. 0 heißt: nur zum Spaß. */
  stakes: number[];
  /** So lange überlegt ein Gast, von bis. */
  drawSeconds: [number, number];
  /** So lange ist zu sehen, was gezogen wurde. */
  showSeconds: number;
  /** Tut ein Kapitän so lange nichts, zieht er irgendeine Karte. */
  idleSeconds: number;
  /** Wird so lange nicht gespielt, stehen alle auf. */
  closeSeconds: number;
  /** So oft ruft ein Kapitän höchstens alle anderen an den Tisch. */
  callSeconds: number;
  guests: Record<CardGuest, string>;
  levels: Record<
    Difficulty,
    {
      /** Wie oft das Gesicht eines Gastes die Wahrheit sagt, und wie oft es lügt. Sonst bleibt es ruhig. */
      honest: number;
      bluff: number;
      /** Wie oft ein Gast auf eine herausgeschobene Karte hereinfällt. */
      fooled: number;
      /** Wie oft er selbst den Piraten herausschiebt, wenn er ihn hat. */
      lure: number;
    }
  >;
}

/** Die Rätsel am Schatzort, aus puzzles.json. */
export interface PuzzleConfig {
  /** Rührt sich so lange nichts, geht das Rätsel in die Pause. */
  idleSeconds: number;
  /** Gold je Extra-Münze, und wie viele es höchstens gibt. */
  coinGold: number;
  maxCoins: number;
  levels: Record<
    Difficulty,
    {
      /** par: Mit weniger Löchern gibt es Extra-Münzen. relative: nur wärmer oder kälter. hintAfter: ab so vielen Versuchen hilft der Papagei. */
      dig: { cols: number; rows: number; par: number; relative: boolean; hintAfter: number };
      /** loops: zusätzliche Durchgänge. dark: nur der Schein der Fackel. */
      maze: { cols: number; rows: number; coins: number; loops: number; dark: boolean; hintAfter: number };
      /** tolerance: Grad. zone: Größe des grünen Bereichs (0 bis 1). seconds: Dauer eines Hüpfers. */
      lock: { pins: number; tolerance: number; zone: number; seconds: number; hintAfter: number };
    }
  >;
}

/** Eine Ware wird in einem Hafen eine Weile dringend gesucht. */
/** Gesuchte oder besonders billige Waren. */
export interface OfferConfig {
  /** So lange gilt ein Angebot. Ist noch Platz, kommt nach der Pause das nächste. */
  seconds: number;
  pauseSeconds: number;
  /** So viele davon gibt es höchstens zugleich. */
  most: number;
}

export interface DemandConfig extends OfferConfig {
  /** Der Verkaufspreis steigt in dieser Zeit auf das So-und-so-Fache. */
  sellFactor: number;
}

export interface BargainConfig extends OfferConfig {
  /** Der Kaufpreis sinkt in dieser Zeit auf diesen Anteil. */
  buyFactor: number;
}

export interface Relative {
  /** Kennung: steht im Spielstand und ist der Name des Bildes. */
  id: string;
  /** z. B. "Tante". */
  name: string;
  female: boolean;
  /** z. B. "die Bäuerin". */
  role: string;
  /** Was der Verwandte in der Bucht bewirkt und wie stark (siehe RELATIVE_BONUSES). */
  bonus: RelativeBonus;
  value: number;
  /** Nur bei "produce": welche Ware ins Lager kommt. */
  good: string;
}

/** Schatzkarte in drei Teilen. */
export interface HuntConfig {
  /** Pause zwischen zwei Suchen. */
  pauseSeconds: number;
  /** So nah (Pixel) muss ein Schiff an die Flaschenpost, an den Schatzort und an den anderen Kapitän beim Übergeben. */
  bottleRange: number;
  digRange: number;
  giveRange: number;
  /** Preis eines Kartenteils in der Taverne: kaufen und verkaufen. */
  piecePrice: number;
  pieceSellPrice: number;
  /** Ist der Besitzer eines Teils so lange nicht im Spiel, treibt es als Flaschenpost wieder im Meer. */
  holderAwaySeconds: number;
  /** Gold im Schatz und Dank der Familie, jeweils von/bis. */
  treasureGold: [number, number];
  familyGold: [number, number];
  /**
   * Wie oft die Karte zu einem Verwandten statt zu einem Schatz führt (0 bis 1), je nachdem,
   * wie viele Verwandte noch fehlen: der erste Wert gilt, wenn einer fehlt, der zweite bei zweien und so weiter.
   * Fehlen mehr, als die Liste lang ist, gilt der letzte Wert.
   */
  familyChances: number[];
  relatives: Relative[];
}

/** Die Schatzflotte: eine Galeone mit Geleit, die über die Karte zieht. */
export interface FleetConfig {
  firstAfterSeconds: number;
  everySeconds: number;
  galleonName: string;
  galleonShip: string;
  escortName: string;
  escortShip: string;
  nation: Nation;
  /**
   * Weg in Kacheln: Start, Zwischenpunkte, Ziel. Alle im Wasser. Eine dritte
   * Zahl heißt: Dort liegt die Flotte so viele Sekunden vor Anker.
   */
  route: [number, number, number][];
  /** Ein Geleitschiff je Spieler, höchstens so viele. */
  maxEscorts: number;
  /** Je weiterem Spieler wird der Rumpf der Galeone um diesen Anteil stärker. */
  hullPerExtraPlayer: number;
  /** So weit sehen die Geleitschiffe Angreifer. */
  sightRange: number;
  /** Beute der Galeone: Gold je Spieler (von/bis) und Waren, Beute eines Geleitschiffs. */
  lootGoldPerPlayer: [number, number];
  lootCargo: [number, number];
  escortLootGold: [number, number];
}

/** Ereignisse auf See: Treibgut, Strudel, Krake. everySeconds zählt je Kapitän, nur in Fahrt auf offener See. */
export interface SeaConfig {
  flotsam: {
    /** So viel treibt höchstens rund um einen Kapitän. 0 schaltet Treibgut ab. */
    perCaptain: number;
    everySeconds: number;
    staySeconds: number;
    /** So nah muss man heranfahren (Pixel). */
    range: number;
    gold: [number, number];
    goods: [number, number];
    /** Wie oft Haie darum kreisen (0 bis 1). Dann ist doppelt so viel darin. */
    richChance: number;
  };
  whirlpool: {
    /** 0 schaltet Strudel ab. */
    everySeconds: number;
    staySeconds: number;
    /** So weit zieht er, und ab hier schleudert er das Schiff hinaus (Pixel). */
    range: number;
    core: number;
    /** Zug nach innen und im Kreis, am stärksten in der Mitte (Pixel pro Sekunde). */
    pull: number;
    swirl: number;
    damage: number;
  };
  kraken: {
    /** 0 schaltet die Krake ab. */
    everySeconds: number;
    staySeconds: number;
    speed: number;
    /** Wie groß sie ist, für Treffer (Pixel). */
    radius: number;
    gripRange: number;
    /** So schnell kommt ein festgehaltenes Schiff höchstens voran. */
    heldSpeed: number;
    holdSeconds: number;
    damagePerSecond: number;
    /** So viele Treffer vertreiben sie. */
    hits: number;
    gold: [number, number];
  };
}

export interface EventsConfig {
  demand: DemandConfig;
  bargain: BargainConfig;
  hunt: HuntConfig;
  fleet: FleetConfig;
  sea: SeaConfig;
  encounters: EncounterConfig;
  weather: WeatherConfig;
}

/** Friedliche Begegnungen auf See. */
export const ENCOUNTER_KINDS = ['castaway', 'dolphins', 'whale', 'market', 'ghost'] as const;
export type EncounterKind = (typeof ENCOUNTER_KINDS)[number];

export interface EncounterConfig {
  /** So oft begegnet einem Kapitän etwas, in Sekunden Fahrt auf offener See. 0 schaltet alles ab. */
  everySeconds: number;
  /** Wie oft was kommt, im Vergleich zueinander. 0 = nie. */
  weights: Record<EncounterKind, number>;
  staySeconds: Record<EncounterKind, number>;
  /** So nah muss man an ein Floß heran (Pixel). */
  reach: number;
  rescueGold: [number, number];
  /** Ab dieser Nähe begleiten einen die Delfine, so lange und mit so viel Schwung. */
  dolphinRange: number;
  dolphinSeconds: number;
  dolphinSpeed: number;
  /** Preis beim Marktschiff als Teil des billigsten Hafenpreises, und wie viel es dabeihat. */
  marketPrice: number;
  marketStock: [number, number];
  /** Wie viele Stücke Treibgut das Geisterschiff zurücklässt. */
  ghostLoot: number;
}

export interface WeatherConfig {
  /** 0 schaltet Flaute und Sturm ab. */
  everySeconds: number;
  calmSeconds: number;
  /** Fahrt aller Schiffe bei Flaute, 1 = normal. */
  calmSpeed: number;
  stormSeconds: number;
  /** Fahrt im Sturm, genau mit dem Wind und genau gegen ihn. */
  stormWith: number;
  stormAgainst: number;
}

/** Aufträge, große Lieferung und Wettfahrt. */
export interface ContractsConfig {
  /** Wie viele Aufträge ein Hafen anbietet. 0 schaltet Aufträge ab. */
  offers: number;
  refreshSeconds: number;
  /** Ansehen für einen erfüllten Auftrag eines Gouverneurs. */
  reputation: number;
  /** Der Piratenkönig vergibt kein Ansehen, zahlt aber so viel mehr (0,25 = ein Viertel). */
  pirateBonus: number;
  deliveryAmount: [number, number];
  /** So viel Gold soll der Einkauf für eine Lieferung höchstens kosten. */
  deliveryBudget: number;
  /** Lohn für die Ware, im Vergleich zum billigsten Einkaufspreis. */
  deliveryFactor: number;
  kinds: Record<ContractKind, { weight: number; need: number; gold: number; goldPerDistance: number; distance: [number, number] }>;
  escort: { ship: string; hullFactor: number; raiderShip: string; raiderHullFactor: number; raiders: number; raiderGold: [number, number] };
  relief: { everySeconds: number; seconds: number; goods: string[]; perCaptain: number; factor: number; reputation: number };
  race: { pauseSeconds: number; gatherSeconds: number; aloneSeconds: number; distance: [number, number]; parSpeed: number; gold: number; consolation: number };
}

/** Eine Nation: ihr Name und mit wem sie im Krieg liegt. */
export interface NationDef {
  name: string;
  enemies: Nation[];
}

/** Was es bringt, bei einer Nation geachtet zu sein. */
export interface RespectConfig {
  /** Ab diesem Ansehen ist ein Kapitän dort geachtet. */
  at: number;
  /** Um so viel Prozent sind die Preise in ihren Häfen besser. */
  pricePercent: number;
  /** Ein Kartenteil in der Taverne kostet nur diesen Anteil. */
  pieceFactor: number;
  /** So lange hat ein Gouverneur nach einer Neuigkeit nichts Neues zu erzählen (Sekunden, je Nation). */
  newsSeconds: number;
  /** Wie oft es statt einer Neuigkeit ein Kartenteil gibt, wenn noch eins zu haben ist (0 bis 1). */
  pieceChance: number;
  /** Ist ein Pirat so nah an einem geachteten Kapitän, kommt die Patrouille zu Hilfe (Pixel). */
  helpRange: number;
}

/** Ansehen bei den Nationen und Kaperbriefe. */
export interface DiplomacyConfig {
  nations: Record<Nation, NationDef>;
  letterPrice: number;
  /** Eine Begnadigung kostet so viel Gold je Punkt, den das Ansehen im Minus ist. */
  pardonGoldPerPoint: number;
  /** Prisengeld: So viel Gold zahlt eine Nation je versenktem Schiff ihrer Feinde, wenn man ihren Kaperbrief hat. */
  bounty: number;
  /**
   * Ab diesem Ansehen gilt ein Kapitän als Verbündeter der Nation. Ihre Patrouillen
   * sehen dann weg, wenn er Schiffe ihrer Feinde angreift, wie bei einem Kaperbrief.
   */
  allyAt: number;
  respect: RespectConfig;
  /** Wie sich das Ansehen ändert, wenn man ein Schiff versenkt. */
  sinkMerchant: number;
  sinkPatrol: number;
  sinkGalleon: number;
  /** Mit Kaperbrief: Ansehen beim Aussteller je versenktem Feind. */
  privateer: number;
  /** Bei allen Nationen: je versenktem Piraten und für den bösen Piraten. */
  sinkPirate: number;
  sinkBoss: number;
  /** Bei der Nation eines Hafens: für alle, die den bösen Piraten versenken, bevor er dort plündert. */
  defendPort: number;
  /** Wer eine gesuchte Ware liefert, bekommt je so vielen Einheiten einen Punkt. */
  unitsPerPoint: number;
}

export interface BossLevel {
  /** Rumpf im Vergleich zum Schiffstyp. */
  hullFactor: number;
  /** So viele Begleiter fahren mit. */
  escorts: number;
  lootGold: [number, number];
}

/** Der böse Pirat: Er überfällt Buchten und Häfen und wird jedes Mal stärker. */
export interface BossConfig {
  name: string;
  /** Ein Satz zu ihm, der bei seinem ersten Auftritt unter dem Steckbrief steht. */
  intro: string;
  /** Zeigt bei jedem Auftritt ein Szenenbild: beim ersten den Steckbrief, danach den Piratenangriff. */
  scene: boolean;
  ship: string;
  escortName: string;
  escortShip: string;
  firstAfterSeconds: number;
  /** Pause zwischen zwei Überfällen. */
  restSeconds: number;
  hullPerExtraPlayer: number;
  sightRange: number;
  /** Eine Stufe je Überfall. Danach kommt der große Angriff auf die Pirateninsel. */
  levels: BossLevel[];
  final: BossLevel;
  raid: {
    /**
     * Er überfällt nur Buchten, deren Mauer und Türme mindestens so hoch ausgebaut
     * sind. 0 = jede Bucht mit Haupthaus.
     */
    minWall: number;
    minTowers: number;
    /** So lange beschießt er sein Ziel, bevor er plündert. Jede Stufe der Mauer verlängert das. */
    bombardSeconds: number;
    secondsPerWallLevel: number;
    /** Anteil der Waren im Lager, den er mitnimmt. Jede Stufe der Mauer senkt ihn um diesen Anteil. */
    storageLoss: number;
    lossPerWallLevel: number;
    /** So lange bleibt der Handelsposten eines geplünderten Hafens geschlossen. */
    portClosedSeconds: number;
    /** So lange sieht man an einer geplünderten Bucht Trümmer. */
    ruinsSeconds: number;
  };
  fortress: {
    /** Er taucht erst auf, wenn die Festung der Pirateninsel mindestens diese Stufe hat. */
    minLevel: number;
    /** So lange hält die Pirateninsel dem großen Angriff stand: Grundwert und je Stufe der Festung. */
    baseSeconds: number;
    secondsPerLevel: number;
    /** So oft schießen die Kanonen der Festung (eine je Stufe). */
    reloadSeconds: number;
    /** Fällt die Festung, geht dieser Anteil des schon Eingezahlten verloren. */
    haveLoss: number;
  };
}

/** Ruhm für die Rangliste. */
export interface FameConfig {
  lootPerGold: number;
  pirate: number;
  treasure: number;
  relative: number;
  galleon: number;
  boss: number;
  buildingLevel: number;
  islandGold: number;
  islandGood: number;
  victory: number;
}

export interface LabelData {
  name: string;
  x: number;
  y: number;
  kind: 'land' | 'sea';
}

/** Wo die Karte auf der Erde liegt. Damit lassen sich Spielstände einer kleineren Karte umrechnen. */
export interface RegionData {
  west: number;
  north: number;
  degreesPerBlock: number;
}

export interface WorldData {
  /** Fehlt bei Karten ohne Bezug zur Erde (Testkarten). */
  region: RegionData | null;
  /** Verstecke, die Kapitäne beanspruchen können. Gleicher Aufbau wie Buchten. */
  hideouts: BayData[];
  tileSize: number;
  /**
   * Ein Zeichen in "rows" steht für blockTiles x blockTiles Kacheln.
   * Mindestens 2, weil die Küstenkacheln aus dem Kenney-Paket nur für Land
   * passen, das überall wenigstens zwei Kacheln breit ist.
   */
  blockTiles: number;
  /** Die Karte von Nord nach Süd: '#' = Land, '.' = Wasser. Alle Zeilen gleich lang. */
  rows: string[];
  /** Startplätze in Kacheln. */
  spawns: [number, number][];
  /** Beschriftungen, Position in Kacheln. */
  labels: LabelData[];
  /** Plätze für die Buchten der Spieler. */
  bays: BayData[];
  /** Landschaft, gleiche Größe wie rows (siehe WorldInfo). */
  landscape: string[];
  /** Berge und anderes Große auf dem Land. */
  features: FeatureInfo[];
  /** Schatzorte. */
  landmarks: LandmarkData[];
}

/** Eine Stufe der Schwierigkeit: Name, ein Satz dazu und die Werte der Regler. */
export interface DifficultyDef {
  name: string;
  text: string;
  values: Record<SettingKey, number>;
}

export interface CampaignDef {
  name: string;
  text: string;
  /** So viele Überfälle mehr oder weniger als in campaign.json, bevor der große Angriff kommt. */
  extraRaids: number;
  /** Faktor auf die Pause zwischen zwei Überfällen und auf die Zeit bis zum ersten. */
  pause: number;
  first: number;
}

/** Was sich im Einstellungsmenü wählen lässt (settings.json). */
export interface SettingsConfig {
  levels: Record<Difficulty, DifficultyDef>;
  /**
   * Schonmodus: Faktor auf den Schaden (0 = gar keiner) und auf den Verlust beim
   * Versenken. leftAlone: Patrouillen und Handelsschiffe schießen nicht auf den
   * Kapitän, auch wenn er sie angreift. Piraten greifen weiter an.
   */
  gentle: { damage: number; sinkLoss: number; leftAlone: boolean };
  /** Zur Auswahl bei einem neuen Spiel. */
  startGold: number[];
  startShips: string[];
  campaigns: Record<CampaignLength, CampaignDef>;
  /** Um so viel hält der böse Pirat mit jeder weiteren Kampagne mehr aus (0.25 = ein Viertel). */
  roundHull: number;
}

export interface Config {
  game: GameConfig;
  ships: Record<string, ShipType>;
  world: WorldData;
  goods: Record<string, GoodType>;
  ports: Record<string, PortData>;
  npcs: Record<string, NpcDef>;
  upgrades: Record<string, UpgradeDef>;
  buildings: Record<BuildingId, BuildingDef>;
  island: IslandData;
  events: EventsConfig;
  contracts: ContractsConfig;
  fencing: FencingConfig;
  puzzles: PuzzleConfig;
  cards: CardsConfig;
  rescues: RescueConfig;
  diplomacy: DiplomacyConfig;
  boss: BossConfig;
  fame: FameConfig;
  /** Welche Musikdatei zu welchem Anlass spielt. Die Dateien selbst liegen im Ordner musik/. */
  music: MusicList;
  settings: SettingsConfig;
}

export class ConfigError extends Error {}

function fail(file: string, message: string): never {
  throw new ConfigError(`${file}: ${message}`);
}

function readJson(dataDir: string, file: string): unknown {
  let text: string;
  try {
    text = readFileSync(join(dataDir, file), 'utf8');
  } catch {
    return fail(file, 'Datei nicht gefunden.');
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    return fail(file, `kein gültiges JSON (${(err as Error).message}).`);
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(file: string, obj: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = obj[key];
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return fail(file, `"${key}" muss eine Zahl zwischen ${min} und ${max} sein.`);
  }
  return value;
}

function int(file: string, obj: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = num(file, obj, key, min, max);
  if (!Number.isInteger(value)) return fail(file, `"${key}" muss eine ganze Zahl sein.`);
  return value;
}

function str(file: string, obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.length === 0) {
    return fail(file, `"${key}" muss ein Text sein.`);
  }
  return value;
}

function bool(file: string, obj: Record<string, unknown>, key: string): boolean {
  const value = obj[key];
  if (typeof value !== 'boolean') return fail(file, `"${key}" muss true oder false sein.`);
  return value;
}

function parseCrew(raw: unknown): CrewConfig {
  const file = 'game.json ("crew")';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    hirePrice: int(file, raw, 'hirePrice', 0, 100000),
    sinkLoss: num(file, raw, 'sinkLoss', 0, 1),
    slowestReloadFactor: num(file, raw, 'slowestReloadFactor', 1, 10),
  };
}

function parseBay(raw: unknown): BayConfig {
  const file = 'game.json ("bay")';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    repairPerSecond: num(file, raw, 'repairPerSecond', 0, 10000),
    storagePerLevel: int(file, raw, 'storagePerLevel', 0, 10000),
    crewPerLevel: int(file, raw, 'crewPerLevel', 0, 1000),
    towerRange: num(file, raw, 'towerRange', 0, 5000),
    towerReloadSeconds: num(file, raw, 'towerReloadSeconds', 0.5, 600),
  };
}

function parseCost(where: string, raw: unknown, goods: Record<string, GoodType>): Cost {
  if (!isObject(raw)) return fail(where, 'erwartet { "gold": ..., "goods": { ... } }.');
  const gold = int(where, raw, 'gold', 0, 10_000_000);
  const rawGoods = raw.goods ?? {};
  if (!isObject(rawGoods)) return fail(where, '"goods" muss ein Objekt sein.');
  const cost: Cost = { gold, goods: {} };
  for (const [good, amount] of Object.entries(rawGoods)) {
    if (!goods[good]) return fail(where, `Die Ware "${good}" gibt es in goods.json nicht.`);
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) {
      return fail(where, `Die Menge für "${good}" muss eine ganze Zahl ab 1 sein.`);
    }
    cost.goods[good] = amount;
  }
  return cost;
}

function parseLevels(where: string, raw: unknown, goods: Record<string, GoodType>): Cost[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    return fail(where, '"levels" muss eine Liste mit 1 bis 20 Stufen sein.');
  }
  return raw.map((level, index) => parseCost(`${where}, Stufe ${index + 1}`, level, goods));
}

function parseUpgrades(raw: unknown, goods: Record<string, GoodType>): Record<string, UpgradeDef> {
  const file = 'upgrades.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const upgrades: Record<string, UpgradeDef> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!ID_PATTERN.test(key)) return fail(where, 'Kennungen bestehen aus Kleinbuchstaben, Ziffern und "_".');
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    const effect = (name: string, max: number): number => (value[name] === undefined ? 0 : num(where, value, name, 0, max));
    upgrades[key] = {
      name: str(where, value, 'name'),
      text: str(where, value, 'text'),
      hull: effect('hull', 100000),
      cannons: Math.floor(effect('cannons', 20)),
      speedPercent: effect('speedPercent', 100),
      cargo: Math.floor(effect('cargo', 10000)),
      levels: parseLevels(where, value.levels, goods),
    };
  }
  return upgrades;
}

function parseBuildings(raw: unknown, goods: Record<string, GoodType>): Record<BuildingId, BuildingDef> {
  const file = 'buildings.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const unknown = Object.keys(raw).find((key) => !BUILDING_IDS.some((id) => id === key));
  if (unknown) return fail(file, `Das Gebäude "${unknown}" kennt das Spiel nicht. Erlaubt: ${BUILDING_IDS.join(', ')}.`);
  const one = (id: BuildingId): BuildingDef => {
    const where = `${file} ("${id}")`;
    const value = raw[id];
    if (!isObject(value)) return fail(where, 'fehlt oder ist kein Objekt.');
    return {
      name: str(where, value, 'name'),
      text: str(where, value, 'text'),
      levels: parseLevels(where, value.levels, goods),
    };
  };
  return {
    haupthaus: one('haupthaus'),
    steg: one('steg'),
    lager: one('lager'),
    werft: one('werft'),
    taverne: one('taverne'),
    tuerme: one('tuerme'),
    mauer: one('mauer'),
  };
}

function parseIsland(raw: unknown, goods: Record<string, GoodType>, ports: Record<string, PortData>): IslandData {
  const file = 'island.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const port = str(file, raw, 'port');
  if (!ports[port]) return fail(file, `Den Hafen "${port}" gibt es in ports.json nicht.`);
  if (!Array.isArray(raw.levels) || raw.levels.length === 0) return fail(file, '"levels" muss mindestens eine Stufe enthalten.');
  const levels = raw.levels.map((level, index) => {
    const where = `${file}, Stufe ${index + 1}`;
    if (!isObject(level)) return fail(where, 'erwartet ein Objekt.');
    return { name: str(where, level, 'name'), ...parseCost(where, level, goods) };
  });
  return { port, name: str(file, raw, 'name'), levels };
}

function parseCombat(raw: unknown): CombatConfig {
  const file = 'game.json ("combat")';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    ballSpeed: num(file, raw, 'ballSpeed', 50, 5000),
    ballRange: num(file, raw, 'ballRange', 50, 5000),
    ballDamage: num(file, raw, 'ballDamage', 0, 10000),
    spreadDegrees: num(file, raw, 'spreadDegrees', 0, 45),
    respawnSeconds: num(file, raw, 'respawnSeconds', 0, 600),
    protectSeconds: num(file, raw, 'protectSeconds', 0, 600),
    sinkCargoLoss: num(file, raw, 'sinkCargoLoss', 0, 1),
    repairPerSecond: num(file, raw, 'repairPerSecond', 0, 10000),
    wantedSeconds: num(file, raw, 'wantedSeconds', 0, 3600),
    defendSeconds: num(file, raw, 'defendSeconds', 0, 3600),
  };
}

function parseWind(raw: unknown): WindConfig {
  const file = 'game.json ("wind")';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    blowsTowardDegrees: num(file, raw, 'blowsTowardDegrees', -360, 360),
    swingDegrees: num(file, raw, 'swingDegrees', 0, 180),
    changeSeconds: num(file, raw, 'changeSeconds', 1, 3600),
    headwindFactor: num(file, raw, 'headwindFactor', 0.1, 1),
  };
}

function range(where: string, obj: Record<string, unknown>, key: string): [number, number] {
  const [low, high] = pair(where, obj, key, true);
  if (low < 0 || high < low) return fail(where, `"${key}" muss die Form [von, bis] haben, mit von <= bis.`);
  return [low, high];
}

function parseNpcs(raw: unknown, ships: Record<string, ShipType>): Record<string, NpcDef> {
  const file = 'npcs.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const npcs: Record<string, NpcDef> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!ID_PATTERN.test(key)) return fail(where, 'Kennungen bestehen aus Kleinbuchstaben, Ziffern und "_".');
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    const behavior = value.behavior;
    if (behavior !== 'merchant' && behavior !== 'pirate' && behavior !== 'patrol') {
      return fail(where, '"behavior" muss "merchant", "pirate" oder "patrol" sein.');
    }
    const ship = str(where, value, 'ship');
    if (!ships[ship]) return fail(where, `Das Schiff "${ship}" gibt es in ships.json nicht.`);
    npcs[key] = {
      name: str(where, value, 'name'),
      behavior,
      ship,
      count: int(where, value, 'count', 0, 50),
      sightRange: num(where, value, 'sightRange', 0, 5000),
      respawnSeconds: num(where, value, 'respawnSeconds', 1, 3600),
      lootGold: range(where, value, 'lootGold'),
      lootCargo: range(where, value, 'lootCargo'),
    };
  }
  return npcs;
}

function parseExam(raw: unknown): GameConfig['exam'] {
  const file = 'game.json ("exam")';
  if (raw === undefined) return null;
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const rewards = {} as Record<ExamTask, number>;
  for (const task of EXAM_TASKS) rewards[task] = int(file, raw, task, 0, 100_000);
  return { rewards, bonus: int(file, raw, 'bonus', 0, 100_000) };
}

function parseHideoutRules(raw: unknown): GameConfig['hideouts'] {
  const file = 'game.json ("hideouts")';
  // Fehlt der Abschnitt, gibt es keine Verstecke zu beanspruchen.
  if (raw === undefined) return { minMainHouse: 99, perLevel: 0, gold: 0, goods: {} };
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const goods: Record<string, number> = {};
  if (raw.goods !== undefined) {
    if (!isObject(raw.goods)) return fail(file, '"goods" muss ein Objekt sein.');
    for (const [good, amount] of Object.entries(raw.goods)) {
      if (!ID_PATTERN.test(good) || typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 999) {
        return fail(file, `"goods": "${good}" braucht eine ganze Zahl von 1 bis 999.`);
      }
      goods[good] = amount;
    }
  }
  return {
    minMainHouse: int(file, raw, 'minMainHouse', 1, 99),
    perLevel: int(file, raw, 'perLevel', 0, 10),
    gold: int(file, raw, 'gold', 0, 1_000_000),
    goods,
  };
}

function parseGame(raw: unknown): GameConfig {
  const file = 'game.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  return {
    port: int(file, raw, 'port', 1, 65535),
    maxPlayers: int(file, raw, 'maxPlayers', 1, 32),
    tickRate: int(file, raw, 'tickRate', 5, 60),
    startShip: str(file, raw, 'startShip'),
    startGold: int(file, raw, 'startGold', 0, 1_000_000),
    tradeRange: num(file, raw, 'tradeRange', 32, 2000),
    saveIntervalSeconds: num(file, raw, 'saveIntervalSeconds', 1, 3600),
    pvp: bool(file, raw, 'pvp'),
    bayRange: num(file, raw, 'bayRange', 32, 2000),
    hideouts: parseHideoutRules(raw.hideouts),
    exam: parseExam(raw.exam),
    crew: parseCrew(raw.crew),
    bay: parseBay(raw.bay),
    combat: parseCombat(raw.combat),
    wind: parseWind(raw.wind),
  };
}

function parseShips(raw: unknown): Record<string, ShipType> {
  const file = 'ships.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const ships: Record<string, ShipType> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    const factors = value.sailSpeedFactors;
    if (
      !Array.isArray(factors) ||
      factors.length !== SAIL_LEVELS ||
      !factors.every((f) => typeof f === 'number' && f >= 0 && f <= 1)
    ) {
      return fail(where, `"sailSpeedFactors" braucht genau ${SAIL_LEVELS} Zahlen zwischen 0 und 1.`);
    }
    ships[key] = {
      name: str(where, value, 'name'),
      radius: num(where, value, 'radius', 4, 200),
      maxSpeed: num(where, value, 'maxSpeed', 1, 2000),
      acceleration: num(where, value, 'acceleration', 1, 10000),
      deceleration: num(where, value, 'deceleration', 1, 10000),
      turnRate: num(where, value, 'turnRate', 0.1, 20),
      minTurnFactor: num(where, value, 'minTurnFactor', 0, 1),
      sailSpeedFactors: factors as number[],
      groundingDrag: num(where, value, 'groundingDrag', 0, 100000),
      cargoCapacity: int(where, value, 'cargoCapacity', 0, 10000),
      hull: num(where, value, 'hull', 1, 100000),
      cannons: int(where, value, 'cannons', 0, 20),
      reloadSeconds: num(where, value, 'reloadSeconds', 0.2, 120),
      crew: int(where, value, 'crew', 1, 1000),
      model: SHIP_MODELS.find((m) => m === value.model) ?? fail(where, `"model" muss eines von ${SHIP_MODELS.join(', ')} sein.`),
      text: typeof value.text === 'string' ? value.text : '',
      // Der Preis wird geprüft, sobald die Waren bekannt sind (siehe loadConfig).
      price: value.price === undefined ? null : (value.price as Cost),
      needsYard: value.needsYard === undefined ? 0 : int(where, value, 'needsYard', 0, 20),
    };
  }
  if (Object.keys(ships).length === 0) return fail(file, 'enthält kein Schiff.');
  return ships;
}

function parseWorld(raw: unknown): WorldData {
  const file = 'world.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const tileSize = int(file, raw, 'tileSize', 8, 512);
  const blockTiles = int(file, raw, 'blockTiles', 2, 8);

  const rows = raw.rows;
  if (!Array.isArray(rows) || rows.length < 5 || !rows.every((r) => typeof r === 'string')) {
    return fail(file, '"rows" muss eine Liste aus mindestens 5 Textzeilen sein.');
  }
  const first = (rows as string[])[0] ?? '';
  if (first.length < 5 || first.length > 1000 || rows.length > 1000) {
    return fail(file, '"rows": Die Karte muss zwischen 5 und 1000 Zeichen breit und hoch sein.');
  }
  (rows as string[]).forEach((row, index) => {
    if (row.length !== first.length) {
      fail(file, `"rows": Zeile ${index + 1} ist ${row.length} Zeichen lang, die erste aber ${first.length}.`);
    }
    if (!/^[#.]+$/.test(row)) {
      fail(file, `"rows": Zeile ${index + 1} darf nur "#" (Land) und "." (Wasser) enthalten.`);
    }
  });
  const width = first.length * blockTiles;
  const height = rows.length * blockTiles;

  if (!Array.isArray(raw.spawns) || raw.spawns.length === 0) {
    return fail(file, '"spawns" muss mindestens einen Startplatz enthalten.');
  }
  const spawns = raw.spawns.map((entry, index): [number, number] => {
    const [sx, sy] = pair(`${file} (Startplatz ${index + 1})`, { entry }, 'entry', true);
    if (sx < 1 || sy < 1 || sx > width - 2 || sy > height - 2) {
      return fail(file, `Startplatz ${index + 1} liegt außerhalb der Karte oder zu nah am Rand.`);
    }
    return [sx, sy];
  });

  const rawLabels = raw.labels ?? [];
  if (!Array.isArray(rawLabels)) return fail(file, '"labels" muss eine Liste sein.');
  const labels = rawLabels.map((entry, index): LabelData => {
    const where = `${file} (Beschriftung ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    if (entry.kind !== 'land' && entry.kind !== 'sea') return fail(where, '"kind" muss "land" oder "sea" sein.');
    return {
      name: str(where, entry, 'name'),
      x: num(where, entry, 'x', 0, width),
      y: num(where, entry, 'y', 0, height),
      kind: entry.kind,
    };
  });

  const rawBays = raw.bays ?? [];
  if (!Array.isArray(rawBays)) return fail(file, '"bays" muss eine Liste sein.');
  const bays = rawBays.map((entry, index): BayData => {
    const where = `${file} (Bucht ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    return { name: str(where, entry, 'name'), plot: pair(where, entry, 'plot', true), dock: pair(where, entry, 'dock', false) };
  });

  const rawHideouts = raw.hideouts ?? [];
  if (!Array.isArray(rawHideouts)) return fail(file, '"hideouts" muss eine Liste sein.');
  const hideouts = rawHideouts.map((entry, index): BayData => {
    const where = `${file} (Versteck ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    return { name: str(where, entry, 'name'), plot: pair(where, entry, 'plot', true), dock: pair(where, entry, 'dock', false) };
  });

  let region: RegionData | null = null;
  if (raw.region !== undefined) {
    if (!isObject(raw.region)) return fail(file, '"region" muss ein Objekt sein.');
    region = {
      west: num(file, raw.region, 'west', -180, 180),
      north: num(file, raw.region, 'north', -90, 90),
      degreesPerBlock: num(file, raw.region, 'degreesPerBlock', 0.001, 10),
    };
  }

  const rawLandscape = raw.landscape ?? (rows as string[]).map((row) => '.'.repeat(row.length));
  if (
    !Array.isArray(rawLandscape) ||
    rawLandscape.length !== rows.length ||
    !rawLandscape.every((row) => typeof row === 'string' && row.length === first.length && /^[.DSUT]+$/.test(row))
  ) {
    return fail(file, '"landscape" muss so groß sein wie "rows" und darf nur ".", "D", "S", "U" und "T" enthalten.');
  }

  const rawFeatures = raw.features ?? [];
  if (!Array.isArray(rawFeatures)) return fail(file, '"features" muss eine Liste sein.');
  const features = rawFeatures.map((entry, index): FeatureInfo => {
    const where = `${file} (Landmarke ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    const sprite = str(where, entry, 'sprite');
    if (!/^[a-z0-9_]{1,40}$/.test(sprite)) return fail(where, '"sprite" ist kein gültiger Bildname.');
    return { sprite, x: num(where, entry, 'x', 0, width), y: num(where, entry, 'y', 0, height) };
  });

  const rawLandmarks = raw.landmarks ?? [];
  if (!Array.isArray(rawLandmarks)) return fail(file, '"landmarks" muss eine Liste sein.');
  const landmarks = rawLandmarks.map((entry, index): LandmarkData => {
    const where = `${file} (Schatzort ${index + 1})`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    const id = str(where, entry, 'id');
    if (!ID_PATTERN.test(id)) return fail(where, '"id" besteht aus Kleinbuchstaben, Ziffern und "_".');
    // Ohne eigene Angabe heißt das Bild wie der Ort.
    const sprite = entry.sprite === undefined ? id : str(where, entry, 'sprite');
    if (!ID_PATTERN.test(sprite)) return fail(where, '"sprite" ist kein gültiger Bildname.');
    // Ohne Angabe wird am Strand gegraben.
    const puzzle = entry.puzzle === undefined ? 'dig' : PUZZLE_KINDS.find((one) => one === entry.puzzle);
    if (!puzzle) return fail(where, `"puzzle" muss eines von ${PUZZLE_KINDS.join(', ')} sein.`);
    const looks: readonly PuzzleLook[] = PUZZLE_LOOKS[puzzle];
    const look = entry.look === undefined ? looks[0] : looks.find((one) => one === entry.look);
    if (!look) return fail(where, `"look" muss eines von ${looks.join(', ')} sein.`);
    return {
      id,
      puzzle,
      look,
      name: str(where, entry, 'name'),
      sprite,
      x: num(where, entry, 'x', 0, width),
      y: num(where, entry, 'y', 0, height),
      island: str(where, entry, 'island'),
      coast: str(where, entry, 'coast'),
      hint: str(where, entry, 'hint'),
    };
  });
  if (new Set(landmarks.map((l) => l.id)).size !== landmarks.length) {
    return fail(file, '"landmarks": Jede Kennung darf nur einmal vorkommen.');
  }

  return { tileSize, blockTiles, region, rows: rows as string[], spawns, labels, bays, hideouts, landscape: rawLandscape as string[], features, landmarks };
}

function parseEvents(raw: unknown, ships: Record<string, ShipType>, goods: Record<string, GoodType>): EventsConfig {
  const file = 'events.json';
  const goodIds = Object.keys(goods);
  if (!isObject(raw) || !isObject(raw.demand) || !isObject(raw.bargain) || !isObject(raw.hunt) || !isObject(raw.fleet) || !isObject(raw.sea)) {
    return fail(file, 'erwartet die Abschnitte "demand", "bargain", "hunt", "fleet" und "sea".');
  }
  const d = raw.demand;
  const demandWhere = `${file} ("demand")`;
  const demand: DemandConfig = {
    seconds: num(demandWhere, d, 'seconds', 10, 86400),
    pauseSeconds: num(demandWhere, d, 'pauseSeconds', 1, 86400),
    sellFactor: num(demandWhere, d, 'sellFactor', 1, 10),
    most: int(demandWhere, d, 'most', 0, 10),
  };

  const h = raw.hunt;
  const huntWhere = `${file} ("hunt")`;
  if (!Array.isArray(h.relatives) || h.relatives.length === 0) return fail(huntWhere, '"relatives" braucht mindestens einen Eintrag.');
  const relatives = h.relatives.map((entry, index): Relative => {
    const where = `${huntWhere}, Verwandter ${index + 1}`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    const bonus = RELATIVE_BONUSES.find((one) => one === entry.bonus);
    if (!bonus) return fail(where, `"bonus" muss eines von ${RELATIVE_BONUSES.join(', ')} sein.`);
    const id = str(where, entry, 'id');
    if (!/^[a-z_]{2,20}$/.test(id)) return fail(where, '"id" darf nur aus Kleinbuchstaben und Unterstrichen bestehen.');
    const good = bonus === 'produce' ? str(where, entry, 'good') : '';
    if (bonus === 'produce' && !goodIds.includes(good)) return fail(where, `die Ware "${good}" gibt es nicht.`);
    return {
      id,
      name: str(where, entry, 'name'),
      female: bool(where, entry, 'female'),
      role: str(where, entry, 'role'),
      bonus,
      // produce: Sekunden zwischen zwei Lieferungen, deshalb nie unter einer Minute.
      value: num(where, entry, 'value', bonus === 'produce' ? 60 : 1, bonus === 'produce' ? 86400 : 1000),
      good,
    };
  });
  if (new Set(relatives.map((one) => one.id)).size !== relatives.length) return fail(huntWhere, 'zwei Verwandte haben dieselbe "id".');
  if (!Array.isArray(h.familyChances) || h.familyChances.length === 0 || h.familyChances.some((one) => typeof one !== 'number' || !(one >= 0 && one <= 1))) {
    return fail(huntWhere, '"familyChances" braucht eine Liste von Zahlen zwischen 0 und 1: die Chance bei einem, zwei, drei ... fehlenden Verwandten.');
  }
  const familyChances = h.familyChances as number[];
  const hunt: HuntConfig = {
    pauseSeconds: num(huntWhere, h, 'pauseSeconds', 1, 86400),
    bottleRange: num(huntWhere, h, 'bottleRange', 20, 1000),
    digRange: num(huntWhere, h, 'digRange', 50, 2000),
    giveRange: num(huntWhere, h, 'giveRange', 50, 5000),
    piecePrice: int(huntWhere, h, 'piecePrice', 0, 100000),
    pieceSellPrice: int(huntWhere, h, 'pieceSellPrice', 0, 100000),
    holderAwaySeconds: num(huntWhere, h, 'holderAwaySeconds', 10, 86400),
    treasureGold: range(huntWhere, h, 'treasureGold'),
    familyGold: range(huntWhere, h, 'familyGold'),
    familyChances,
    relatives,
  };
  // Sonst könnte man ein Teil verkaufen und mit Gewinn zurückkaufen lassen.
  if (hunt.pieceSellPrice > hunt.piecePrice) return fail(huntWhere, '"pieceSellPrice" darf nicht größer sein als "piecePrice".');

  const f = raw.fleet;
  const fleetWhere = `${file} ("fleet")`;
  const galleonShip = str(fleetWhere, f, 'galleonShip');
  const escortShip = str(fleetWhere, f, 'escortShip');
  for (const ship of [galleonShip, escortShip]) {
    if (!ships[ship]) return fail(fleetWhere, `Das Schiff "${ship}" gibt es in ships.json nicht.`);
  }
  if (!Array.isArray(f.route) || f.route.length < 2 || f.route.length > 20) {
    return fail(fleetWhere, '"route" braucht mindestens Start und Ziel.');
  }
  const route = f.route.map((entry, index): [number, number, number] => {
    const where = `${fleetWhere}, Wegpunkt ${index + 1}`;
    if (!Array.isArray(entry) || entry.length < 2 || entry.length > 3 || !entry.every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return fail(where, 'erwartet [x, y] oder [x, y, Sekunden vor Anker].');
    }
    const rest = (entry[2] as number | undefined) ?? 0;
    if (rest < 0 || rest > 3600) return fail(where, 'Die Zeit vor Anker muss zwischen 0 und 3600 Sekunden liegen.');
    return [entry[0] as number, entry[1] as number, rest];
  });
  const fleet: FleetConfig = {
    firstAfterSeconds: num(fleetWhere, f, 'firstAfterSeconds', 1, 86400),
    everySeconds: num(fleetWhere, f, 'everySeconds', 10, 86400),
    galleonName: str(fleetWhere, f, 'galleonName'),
    galleonShip,
    escortName: str(fleetWhere, f, 'escortName'),
    escortShip,
    nation: NATIONS.find((n) => n === f.nation) ?? fail(fleetWhere, `"nation" muss eines von ${NATIONS.join(', ')} sein.`),
    route,
    maxEscorts: int(fleetWhere, f, 'maxEscorts', 0, 10),
    hullPerExtraPlayer: num(fleetWhere, f, 'hullPerExtraPlayer', 0, 5),
    sightRange: num(fleetWhere, f, 'sightRange', 0, 5000),
    lootGoldPerPlayer: range(fleetWhere, f, 'lootGoldPerPlayer'),
    lootCargo: range(fleetWhere, f, 'lootCargo'),
    escortLootGold: range(fleetWhere, f, 'escortLootGold'),
  };
  if (!isObject(raw.encounters) || !isObject(raw.weather)) return fail(file, 'erwartet auch die Abschnitte "encounters" und "weather".');
  const bargainWhere = `${file} ("bargain")`;
  const bargain: BargainConfig = {
    seconds: num(bargainWhere, raw.bargain, 'seconds', 10, 86400),
    pauseSeconds: num(bargainWhere, raw.bargain, 'pauseSeconds', 1, 86400),
    buyFactor: num(bargainWhere, raw.bargain, 'buyFactor', 0.1, 1),
    most: int(bargainWhere, raw.bargain, 'most', 0, 10),
  };
  return { demand, bargain, hunt, fleet, sea: parseSea(raw.sea), encounters: parseEncounters(raw.encounters), weather: parseWeather(raw.weather) };
}

function parseEncounters(raw: Record<string, unknown>): EncounterConfig {
  const file = 'events.json ("encounters")';
  const each = (key: string, min: number, max: number): Record<EncounterKind, number> => {
    const values = raw[key];
    if (!isObject(values)) return fail(file, `"${key}" braucht einen Wert für ${ENCOUNTER_KINDS.join(', ')}.`);
    return Object.fromEntries(ENCOUNTER_KINDS.map((kind) => [kind, num(`${file}, ${key}`, values, kind, min, max)])) as Record<EncounterKind, number>;
  };
  return {
    everySeconds: num(file, raw, 'everySeconds', 0, 86400),
    weights: each('weights', 0, 100),
    staySeconds: each('staySeconds', 5, 3600),
    reach: num(file, raw, 'reach', 40, 300),
    rescueGold: range(file, raw, 'rescueGold'),
    dolphinRange: num(file, raw, 'dolphinRange', 40, 600),
    dolphinSeconds: num(file, raw, 'dolphinSeconds', 1, 600),
    dolphinSpeed: num(file, raw, 'dolphinSpeed', 1, 2),
    marketPrice: num(file, raw, 'marketPrice', 0.05, 1),
    marketStock: range(file, raw, 'marketStock'),
    ghostLoot: int(file, raw, 'ghostLoot', 0, 8),
  };
}

function parseWeather(raw: Record<string, unknown>): WeatherConfig {
  const file = 'events.json ("weather")';
  return {
    everySeconds: num(file, raw, 'everySeconds', 0, 86400),
    calmSeconds: num(file, raw, 'calmSeconds', 1, 600),
    calmSpeed: num(file, raw, 'calmSpeed', 0.2, 1),
    stormSeconds: num(file, raw, 'stormSeconds', 1, 600),
    stormWith: num(file, raw, 'stormWith', 1, 2),
    stormAgainst: num(file, raw, 'stormAgainst', 0.2, 1),
  };
}

/** Einen Spruch gibt es immer als Paar: der Spott des Gegners und die Antwort, die sich darauf reimt. */
export interface Saying {
  /** Steht in Spielständen, nie umbenennen. */
  id: string;
  /** 1 (leicht) bis 4 (Blackbeard). */
  level: number;
  topic: string;
  /** Reimklang. Falsche Antworten kommen nie aus einem Spruch mit demselben Klang. */
  rhyme: string;
  taunt: string;
  answer: string;
}

export interface FoeDef {
  name: string;
  figure: FoeFigure;
  voice: FoeVoice;
  /** Aus welchen Stufen dieser Gegner seine Sprüche nimmt. */
  levels: number[];
  /** So viele Schritte muss man ihn zurückdrängen. */
  steps: number;
}

export interface FencingConfig {
  hullShare: number;
  range: number;
  /** So viel mehr Gold und Ladung gibt es im Vergleich zum Versenken. */
  goldFactor: number;
  cargoFactor: number;
  /** Anteil des Ansehens, das man im Vergleich zum Versenken verliert. */
  reputationFactor: number;
  /** So viele Schritte kann der Kapitän zurückweichen, bevor er ins Wasser fällt. */
  back: number;
  idleSeconds: number;
  restSeconds: number;
  foes: Record<FoeKind, FoeDef>;
  /** Anteil der Runden mit einem selbst gedichteten Spruch der Kapitäne, wenn es welche gibt. */
  ownShare: number;
  sayings: Saying[];
}

function parseFencing(raw: unknown): FencingConfig {
  const file = 'fencing.json';
  if (!isObject(raw) || !isObject(raw.foes) || !Array.isArray(raw.sayings)) return fail(file, 'erwartet die Abschnitte "foes" und "sayings".');
  const sayings = raw.sayings.map((entry: unknown, index): Saying => {
    const where = `${file} ("sayings"), Spruch ${index + 1}`;
    if (!isObject(entry)) return fail(where, 'erwartet ein Objekt.');
    return { id: str(where, entry, 'id'), level: int(where, entry, 'level', 1, 9), topic: str(where, entry, 'topic'), rhyme: str(where, entry, 'rhyme'), taunt: str(where, entry, 'taunt'), answer: str(where, entry, 'answer') };
  });
  const ids = new Set(sayings.map((one) => one.id));
  if (ids.size !== sayings.length) return fail(file, 'Zwei Sprüche haben dieselbe "id".');
  // Eine richtige und zwei falsche Antworten, die sich nicht reimen dürfen.
  if (new Set(sayings.map((one) => one.rhyme)).size < 3) return fail(file, '"sayings" braucht Sprüche mit mindestens drei verschiedenen Reimen.');
  const foeEntries = raw.foes;
  const foes = Object.fromEntries(
    FOE_KINDS.map((kind) => {
      const where = `${file} ("foes"), ${kind}`;
      const entry = foeEntries[kind];
      if (!isObject(entry)) return fail(where, 'fehlt.');
      const figure = FOE_FIGURES.find((one) => one === entry.figure);
      if (!figure) return fail(where, `"figure" muss eines von ${FOE_FIGURES.join(', ')} sein.`);
      const voice = FOE_VOICES.find((one) => one === entry.voice);
      if (!voice) return fail(where, `"voice" muss eines von ${FOE_VOICES.join(', ')} sein.`);
      const levels = entry.levels;
      if (!Array.isArray(levels) || levels.length === 0 || levels.some((level) => !sayings.some((one) => one.level === level))) {
        return fail(where, '"levels" muss Stufen nennen, zu denen es Sprüche gibt.');
      }
      return [kind, { name: str(where, entry, 'name'), figure, voice, levels: levels as number[], steps: int(where, entry, 'steps', 1, 12) }];
    }),
  ) as Record<FoeKind, FoeDef>;
  return {
    hullShare: num(file, raw, 'hullShare', 0, 1),
    range: num(file, raw, 'range', 60, 600),
    goldFactor: num(file, raw, 'goldFactor', 0, 10),
    cargoFactor: num(file, raw, 'cargoFactor', 0, 10),
    reputationFactor: num(file, raw, 'reputationFactor', 0, 1),
    back: int(file, raw, 'back', 1, 12),
    idleSeconds: num(file, raw, 'idleSeconds', 10, 3600),
    restSeconds: num(file, raw, 'restSeconds', 0, 3600),
    ownShare: num(file, raw, 'ownShare', 0, 1),
    foes,
    sayings,
  };
}

function parseRescues(raw: unknown, ships: Record<string, ShipType>): RescueConfig {
  const file = 'rescues.json';
  if (!isObject(raw) || !isObject(raw.gold)) return fail(file, 'erwartet ein Objekt mit dem Abschnitt "gold".');
  const span = (where: string, value: unknown, most: number): [number, number] => {
    if (!Array.isArray(value) || value.length !== 2 || !value.every((one) => typeof one === 'number' && Number.isFinite(one) && one >= 0 && one <= most) || value[0] > value[1]) {
      return fail(file, `${where} braucht zwei Zahlen: von und bis.`);
    }
    return [value[0] as number, value[1] as number];
  };
  const ship = str(file, raw, 'ship');
  if (!ships[ship]) return fail(file, `"ship": Das Schiff "${ship}" gibt es in ships.json nicht.`);
  const { pirates } = raw;
  if (!Array.isArray(pirates) || pirates.length === 0 || !pirates.every((one) => typeof one === 'string' && one.length > 0 && one.length <= 24)) return fail(file, '"pirates" braucht mindestens einen Namen, höchstens 24 Zeichen lang.');
  const rawGold = raw.gold;
  return {
    firstSeconds: num(file, raw, 'firstSeconds', 0, 1e7),
    pauseSeconds: num(file, raw, 'pauseSeconds', 0, 1e7),
    offerSeconds: num(file, raw, 'offerSeconds', 10, 1e7),
    ship,
    hullFactor: num(file, raw, 'hullFactor', 0.1, 10),
    keepHull: num(file, raw, 'keepHull', 0.05, 0.45),
    pace: num(file, raw, 'pace', 0.1, 0.95),
    lamePace: num(file, raw, 'lamePace', 0, 0.9),
    distance: span('"distance"', raw.distance, 20_000),
    fleeRange: num(file, raw, 'fleeRange', 100, 5000),
    lootGold: span('"lootGold"', raw.lootGold, 10_000),
    gold: Object.fromEntries(RESCUE_SOURCES.map((source) => [source, span(`"gold" (${source})`, rawGold[source], 10_000)])) as RescueConfig['gold'],
    reputation: int(file, raw, 'reputation', 0, 100),
    goods: int(file, raw, 'goods', 0, 50),
    pirates: pirates as string[],
  };
}

function parseCards(raw: unknown): CardsConfig {
  const file = 'cards.json';
  if (!isObject(raw) || !isObject(raw.guests) || !isObject(raw.levels)) return fail(file, 'erwartet die Abschnitte "guests" und "levels".');
  const { guests, levels, stakes, drawSeconds } = raw;
  const whole = (one: unknown): one is number => typeof one === 'number' && Number.isInteger(one) && one >= 0 && one <= 1000;
  if (!Array.isArray(stakes) || !stakes.every(whole) || !stakes.includes(0)) return fail(file, '"stakes" braucht ganze Zahlen, und 0 (nur zum Spaß) muss dabei sein.');
  if (!Array.isArray(drawSeconds) || drawSeconds.length !== 2 || !drawSeconds.every((one) => typeof one === 'number' && one >= 0.2 && one <= 30) || drawSeconds[0] > drawSeconds[1]) {
    return fail(file, '"drawSeconds" braucht zwei Zahlen: von und bis.');
  }
  return {
    stakes,
    drawSeconds: [drawSeconds[0] as number, drawSeconds[1] as number],
    showSeconds: num(file, raw, 'showSeconds', 0.2, 20),
    idleSeconds: num(file, raw, 'idleSeconds', 5, 600),
    closeSeconds: num(file, raw, 'closeSeconds', 10, 3600),
    callSeconds: num(file, raw, 'callSeconds', 0, 3600),
    guests: Object.fromEntries(CARD_FIGURES.map((id) => [id, str(`${file} ("guests")`, guests, id)])) as CardsConfig['guests'],
    levels: Object.fromEntries(
      DIFFICULTIES.map((id) => {
        const where = `${file} ("${id}")`;
        const level = levels[id];
        if (!isObject(level)) return fail(where, 'fehlt.');
        const part = (key: string): number => num(where, level, key, 0, 1);
        if (part('honest') + part('bluff') > 1) return fail(where, '"honest" und "bluff" dürfen zusammen höchstens 1 sein.');
        return [id, { honest: part('honest'), bluff: part('bluff'), fooled: part('fooled'), lure: part('lure') }];
      }),
    ) as CardsConfig['levels'],
  };
}

function parsePuzzles(raw: unknown): PuzzleConfig {
  const file = 'puzzles.json';
  if (!isObject(raw) || !isObject(raw.levels)) return fail(file, 'erwartet den Abschnitt "levels".');
  const entries = raw.levels;
  const levels = Object.fromEntries(
    DIFFICULTIES.map((id) => {
      const level = entries[id];
      const where = `${file} ("${id}")`;
      if (!isObject(level) || !isObject(level.dig) || !isObject(level.maze) || !isObject(level.lock)) return fail(where, 'erwartet "dig", "maze" und "lock".');
      const { dig, maze, lock } = level;
      const values: PuzzleConfig['levels'][Difficulty] = {
        dig: {
          cols: int(where, dig, 'cols', 4, 14),
          rows: int(where, dig, 'rows', 3, 9),
          par: int(where, dig, 'par', 1, 60),
          relative: bool(where, dig, 'relative'),
          hintAfter: int(where, dig, 'hintAfter', 1, 100),
        },
        maze: {
          cols: int(where, maze, 'cols', 4, 24),
          rows: int(where, maze, 'rows', 4, 14),
          coins: int(where, maze, 'coins', 0, 8),
          loops: int(where, maze, 'loops', 0, 40),
          dark: bool(where, maze, 'dark'),
          hintAfter: int(where, maze, 'hintAfter', 1, 2000),
        },
        lock: {
          pins: int(where, lock, 'pins', 1, 6),
          tolerance: num(where, lock, 'tolerance', 3, 40),
          zone: num(where, lock, 'zone', 0.1, 0.6),
          seconds: num(where, lock, 'seconds', 0.8, 10),
          hintAfter: int(where, lock, 'hintAfter', 1, 100),
        },
      };
      return [id, values];
    }),
  ) as PuzzleConfig['levels'];
  return { idleSeconds: num(file, raw, 'idleSeconds', 10, 3600), coinGold: int(file, raw, 'coinGold', 0, 1000), maxCoins: int(file, raw, 'maxCoins', 0, 20), levels };
}

function parseContracts(raw: unknown, ships: Record<string, ShipType>, goods: Record<string, GoodType>): ContractsConfig {
  const file = 'contracts.json';
  if (!isObject(raw) || !isObject(raw.kinds) || !isObject(raw.escort) || !isObject(raw.relief) || !isObject(raw.race)) {
    return fail(file, 'erwartet die Abschnitte "kinds", "escort", "relief" und "race".');
  }
  const { kinds: k, escort: e, relief: l, race: r } = raw;
  const kinds = Object.fromEntries(
    CONTRACT_KINDS.map((kind) => {
      const where = `${file} ("kinds"), ${kind}`;
      const entry = k[kind];
      if (!isObject(entry)) return fail(where, 'fehlt.');
      return [kind, { weight: num(where, entry, 'weight', 0, 100), need: int(where, entry, 'need', 1, 1000), gold: num(where, entry, 'gold', 0, 100000), goldPerDistance: num(where, entry, 'goldPerDistance', 0, 10), distance: range(where, entry, 'distance') }];
    }),
  ) as ContractsConfig['kinds'];
  const escort = {
    ship: str(`${file} ("escort")`, e, 'ship'),
    hullFactor: num(`${file} ("escort")`, e, 'hullFactor', 0.1, 50),
    raiderShip: str(`${file} ("escort")`, e, 'raiderShip'),
    raiderHullFactor: num(`${file} ("escort")`, e, 'raiderHullFactor', 0.1, 50),
    raiders: int(`${file} ("escort")`, e, 'raiders', 0, 2),
    raiderGold: range(`${file} ("escort")`, e, 'raiderGold'),
  };
  for (const ship of [escort.ship, escort.raiderShip]) if (!ships[ship]) return fail(file, `Das Schiff "${ship}" gibt es in ships.json nicht.`);
  const wanted = l.goods;
  if (!Array.isArray(wanted) || wanted.length === 0 || wanted.some((id) => typeof id !== 'string' || !goods[id])) return fail(`${file} ("relief")`, '"goods" braucht mindestens eine Ware aus goods.json.');
  return {
    offers: int(file, raw, 'offers', 0, 5),
    refreshSeconds: num(file, raw, 'refreshSeconds', 5, 86400),
    reputation: int(file, raw, 'reputation', 0, 100),
    pirateBonus: num(file, raw, 'pirateBonus', 0, 5),
    deliveryAmount: range(file, raw, 'deliveryAmount'),
    deliveryBudget: num(file, raw, 'deliveryBudget', 1, 100000),
    deliveryFactor: num(file, raw, 'deliveryFactor', 1, 20),
    kinds,
    escort,
    relief: {
      everySeconds: num(`${file} ("relief")`, l, 'everySeconds', 0, 86400),
      seconds: num(`${file} ("relief")`, l, 'seconds', 10, 86400),
      goods: wanted as string[],
      perCaptain: int(`${file} ("relief")`, l, 'perCaptain', 1, 1000),
      factor: num(`${file} ("relief")`, l, 'factor', 1, 20),
      reputation: int(`${file} ("relief")`, l, 'reputation', 0, 100),
    },
    race: {
      pauseSeconds: num(`${file} ("race")`, r, 'pauseSeconds', 0, 86400),
      gatherSeconds: num(`${file} ("race")`, r, 'gatherSeconds', 3, 600),
      aloneSeconds: num(`${file} ("race")`, r, 'aloneSeconds', 3, 600),
      distance: range(`${file} ("race")`, r, 'distance'),
      parSpeed: num(`${file} ("race")`, r, 'parSpeed', 0.1, 1),
      gold: int(`${file} ("race")`, r, 'gold', 0, 100000),
      consolation: int(`${file} ("race")`, r, 'consolation', 0, 100000),
    },
  };
}

function parseSea(raw: Record<string, unknown>): SeaConfig {
  const file = 'events.json ("sea")';
  const { flotsam: f, whirlpool: w, kraken: k } = raw;
  if (!isObject(f) || !isObject(w) || !isObject(k)) return fail(file, 'erwartet die Abschnitte "flotsam", "whirlpool" und "kraken".');
  const [fw, ww, kw] = [`${file}, flotsam`, `${file}, whirlpool`, `${file}, kraken`];
  const sea: SeaConfig = {
    flotsam: {
      perCaptain: int(fw, f, 'perCaptain', 0, 20),
      everySeconds: num(fw, f, 'everySeconds', 1, 86400),
      staySeconds: num(fw, f, 'staySeconds', 5, 86400),
      range: num(fw, f, 'range', 20, 300),
      gold: range(fw, f, 'gold'),
      goods: range(fw, f, 'goods'),
      richChance: num(fw, f, 'richChance', 0, 1),
    },
    whirlpool: {
      everySeconds: num(ww, w, 'everySeconds', 0, 86400),
      staySeconds: num(ww, w, 'staySeconds', 5, 86400),
      range: num(ww, w, 'range', 80, 600),
      core: num(ww, w, 'core', 10, 200),
      pull: num(ww, w, 'pull', 0, 300),
      swirl: num(ww, w, 'swirl', 0, 300),
      damage: num(ww, w, 'damage', 0, 1000),
    },
    kraken: {
      everySeconds: num(kw, k, 'everySeconds', 0, 86400),
      staySeconds: num(kw, k, 'staySeconds', 5, 600),
      speed: num(kw, k, 'speed', 0, 400),
      radius: num(kw, k, 'radius', 10, 200),
      gripRange: num(kw, k, 'gripRange', 20, 400),
      heldSpeed: num(kw, k, 'heldSpeed', 0, 100),
      holdSeconds: num(kw, k, 'holdSeconds', 1, 120),
      damagePerSecond: num(kw, k, 'damagePerSecond', 0, 100),
      hits: int(kw, k, 'hits', 1, 1000),
      gold: range(kw, k, 'gold'),
    },
  };
  if (sea.whirlpool.core >= sea.whirlpool.range) return fail(ww, '"core" muss kleiner sein als "range".');
  return sea;
}

function parseGoods(raw: unknown): Record<string, GoodType> {
  const file = 'goods.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const goods: Record<string, GoodType> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!ID_PATTERN.test(key)) return fail(where, 'Kennungen bestehen aus Kleinbuchstaben, Ziffern und "_".');
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    const symbol = value.symbol === undefined ? '' : str(where, value, 'symbol');
    if (!/^[a-z0-9_]{0,30}$/.test(symbol)) return fail(where, '"symbol" ist kein gültiger Bildname.');
    goods[key] = { name: str(where, value, 'name'), symbol };
  }
  if (Object.keys(goods).length === 0) return fail(file, 'enthält keine Ware.');
  return goods;
}

function pair(where: string, obj: Record<string, unknown>, key: string, whole: boolean): [number, number] {
  const value = obj[key];
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    !value.every((n) => typeof n === 'number' && Number.isFinite(n) && (!whole || Number.isInteger(n)))
  ) {
    return fail(where, `"${key}" muss die Form [x, y] haben.`);
  }
  return [value[0] as number, value[1] as number];
}

function portView(where: string, obj: Record<string, unknown>): PortView {
  const value = obj.view;
  const found = PORT_VIEWS.find((view) => view === value);
  if (!found) return fail(where, `"view" muss eines von ${PORT_VIEWS.join(', ')} sein.`);
  return found;
}

function portFlag(where: string, obj: Record<string, unknown>): Nation {
  const value = obj.flag;
  const found = NATIONS.find((nation) => nation === value);
  if (!found) return fail(where, `"flag" muss eines von ${NATIONS.join(', ')} sein.`);
  return found;
}

function parsePorts(raw: unknown, goods: Record<string, GoodType>): Record<string, PortData> {
  const file = 'ports.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const ports: Record<string, PortData> = {};
  for (const [key, value] of Object.entries(raw)) {
    const where = `${file} ("${key}")`;
    if (!ID_PATTERN.test(key)) return fail(where, 'Kennungen bestehen aus Kleinbuchstaben, Ziffern und "_".');
    if (!isObject(value)) return fail(where, 'erwartet ein Objekt.');
    if (!isObject(value.prices)) return fail(where, '"prices" muss ein Objekt sein.');
    const prices: Record<string, PortPrice> = {};
    for (const [good, price] of Object.entries(value.prices)) {
      const at = `${where}, Ware "${good}"`;
      if (!goods[good]) return fail(at, 'Diese Ware gibt es in goods.json nicht.');
      if (!isObject(price)) return fail(at, 'erwartet { "buy": ..., "sell": ... }.');
      const buy = int(at, price, 'buy', 1, 1_000_000);
      const sell = int(at, price, 'sell', 0, 1_000_000);
      // Sonst könnte man im selben Hafen kaufen und teurer wieder verkaufen.
      if (sell > buy) return fail(at, '"sell" darf nicht größer sein als "buy".');
      prices[good] = { buy, sell };
    }
    ports[key] = {
      name: str(where, value, 'name'),
      nation: str(where, value, 'nation'),
      flag: portFlag(where, value),
      info: str(where, value, 'info'),
      view: portView(where, value),
      governor: bool(where, value, 'governor'),
      letters: value.letters === undefined ? false : bool(where, value, 'letters'),
      fort: pair(where, value, 'fort', true),
      dock: pair(where, value, 'dock', false),
      prices,
    };
  }
  return ports;
}

/** Lädt alle Datendateien. Wirft ConfigError mit einer verständlichen Meldung. */
function parseDiplomacy(raw: unknown): DiplomacyConfig {
  const file = 'nations.json';
  if (!isObject(raw) || !isObject(raw.nations) || !isObject(raw.reputation)) {
    return fail(file, 'erwartet die Abschnitte "nations" und "reputation".');
  }
  const nations = {} as Record<Nation, NationDef>;
  for (const id of NATIONS) {
    const where = `${file} ("${id}")`;
    const entry = raw.nations[id];
    if (!isObject(entry)) return fail(where, 'Diese Nation fehlt.');
    if (!Array.isArray(entry.enemies)) return fail(where, '"enemies" muss eine Liste sein.');
    const enemies = entry.enemies.map((enemy) => NATIONS.find((n) => n === enemy && n !== id) ?? fail(where, `"enemies": "${String(enemy)}" ist keine andere Nation.`));
    nations[id] = { name: str(where, entry, 'name'), enemies };
  }
  // Krieg gilt in beide Richtungen.
  for (const id of NATIONS) {
    for (const enemy of nations[id].enemies) {
      if (!nations[enemy].enemies.includes(id)) fail(file, `${id} nennt ${enemy} als Feind, umgekehrt aber nicht.`);
    }
  }
  const r = raw.reputation;
  const respectWhere = `${file} ("respect")`;
  if (!isObject(raw.respect)) return fail(respectWhere, 'Dieser Abschnitt fehlt.');
  const where = `${file} ("reputation")`;
  return {
    nations,
    letterPrice: int(file, raw, 'letterPrice', 0, 1_000_000),
    pardonGoldPerPoint: num(file, raw, 'pardonGoldPerPoint', 0, 10_000),
    bounty: int(file, raw, 'bounty', 0, 1_000_000),
    allyAt: int(file, raw, 'allyAt', 1, 100),
    respect: {
      at: int(respectWhere, raw.respect, 'at', 1, 100),
      pricePercent: num(respectWhere, raw.respect, 'pricePercent', 0, 50),
      pieceFactor: num(respectWhere, raw.respect, 'pieceFactor', 0, 1),
      newsSeconds: num(respectWhere, raw.respect, 'newsSeconds', 1, 86400),
      pieceChance: num(respectWhere, raw.respect, 'pieceChance', 0, 1),
      helpRange: num(respectWhere, raw.respect, 'helpRange', 0, 10_000),
    },
    sinkMerchant: int(where, r, 'sinkMerchant', -100, 0),
    sinkPatrol: int(where, r, 'sinkPatrol', -100, 0),
    sinkGalleon: int(where, r, 'sinkGalleon', -100, 0),
    privateer: int(where, r, 'privateer', 0, 100),
    sinkPirate: int(where, r, 'sinkPirate', 0, 100),
    sinkBoss: int(where, r, 'sinkBoss', 0, 100),
    defendPort: int(where, r, 'defendPort', 0, 100),
    unitsPerPoint: int(where, r, 'unitsPerPoint', 1, 1000),
  };
}

function parseCampaign(raw: unknown, ships: Record<string, ShipType>): { boss: BossConfig; fame: FameConfig } {
  const file = 'campaign.json';
  if (!isObject(raw) || !isObject(raw.boss) || !isObject(raw.fame)) return fail(file, 'erwartet die Abschnitte "boss" und "fame".');
  const b = raw.boss;
  const where = `${file} ("boss")`;
  const level = (at: string, entry: unknown): BossLevel => {
    if (!isObject(entry)) return fail(at, 'erwartet ein Objekt.');
    return { hullFactor: num(at, entry, 'hullFactor', 0.1, 100), escorts: int(at, entry, 'escorts', 0, 6), lootGold: range(at, entry, 'lootGold') };
  };
  const ship = str(where, b, 'ship');
  const escortShip = str(where, b, 'escortShip');
  for (const id of [ship, escortShip]) if (!ships[id]) return fail(where, `Das Schiff "${id}" gibt es in ships.json nicht.`);
  if (!Array.isArray(b.levels) || b.levels.length < 1 || b.levels.length > 10) return fail(where, '"levels" braucht 1 bis 10 Stufen.');
  if (!isObject(b.raid) || !isObject(b.fortress)) return fail(where, 'erwartet die Abschnitte "raid" und "fortress".');
  const raidWhere = `${where}, "raid"`;
  const fortWhere = `${where}, "fortress"`;
  const boss: BossConfig = {
    name: str(where, b, 'name'),
    intro: typeof b.intro === 'string' ? b.intro : '',
    scene: b.scene === undefined ? false : bool(where, b, 'scene'),
    ship,
    escortName: str(where, b, 'escortName'),
    escortShip,
    firstAfterSeconds: num(where, b, 'firstAfterSeconds', 1, 864000),
    restSeconds: num(where, b, 'restSeconds', 1, 864000),
    hullPerExtraPlayer: num(where, b, 'hullPerExtraPlayer', 0, 5),
    sightRange: num(where, b, 'sightRange', 0, 5000),
    levels: b.levels.map((entry, index) => level(`${where}, Stufe ${index + 1}`, entry)),
    final: level(`${where}, "final"`, b.final),
    raid: {
      minWall: int(raidWhere, b.raid, 'minWall', 0, 10),
      minTowers: int(raidWhere, b.raid, 'minTowers', 0, 10),
      bombardSeconds: num(raidWhere, b.raid, 'bombardSeconds', 1, 3600),
      secondsPerWallLevel: num(raidWhere, b.raid, 'secondsPerWallLevel', 0, 3600),
      storageLoss: num(raidWhere, b.raid, 'storageLoss', 0, 1),
      lossPerWallLevel: num(raidWhere, b.raid, 'lossPerWallLevel', 0, 1),
      portClosedSeconds: num(raidWhere, b.raid, 'portClosedSeconds', 0, 86400),
      ruinsSeconds: num(raidWhere, b.raid, 'ruinsSeconds', 0, 86400),
    },
    fortress: {
      minLevel: int(fortWhere, b.fortress, 'minLevel', 0, 10),
      baseSeconds: num(fortWhere, b.fortress, 'baseSeconds', 1, 3600),
      secondsPerLevel: num(fortWhere, b.fortress, 'secondsPerLevel', 0, 3600),
      reloadSeconds: num(fortWhere, b.fortress, 'reloadSeconds', 0.5, 600),
      haveLoss: num(fortWhere, b.fortress, 'haveLoss', 0, 1),
    },
  };
  const f = raw.fame;
  const fameWhere = `${file} ("fame")`;
  const weight = (key: string): number => num(fameWhere, f, key, 0, 100_000);
  const fame: FameConfig = {
    lootPerGold: weight('lootPerGold'),
    pirate: weight('pirate'),
    treasure: weight('treasure'),
    relative: weight('relative'),
    galleon: weight('galleon'),
    boss: weight('boss'),
    buildingLevel: weight('buildingLevel'),
    islandGold: weight('islandGold'),
    islandGood: weight('islandGood'),
    victory: weight('victory'),
  };
  return { boss, fame };
}

/** Erlaubte Namen für Musikdateien: keine Pfade, nur MP3 oder OGG. */
export const MUSIC_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _.()'-]{0,79}\.(mp3|ogg)$/;

function parseMusic(raw: unknown): MusicList {
  const file = 'music.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  const music = {} as MusicList;
  for (const occasion of MUSIC_OCCASIONS) {
    const list = raw[occasion] ?? [];
    if (!Array.isArray(list) || list.length > 20) return fail(file, `"${occasion}" muss eine Liste mit höchstens 20 Dateinamen sein.`);
    music[occasion] = list.map((name) => {
      if (typeof name !== 'string' || !MUSIC_FILE_PATTERN.test(name)) {
        return fail(file, `"${occasion}": "${String(name)}" ist kein gültiger Dateiname (nur MP3 oder OGG, ohne Ordner).`);
      }
      return name;
    });
  }
  return music;
}

function parseSettings(raw: unknown, game: GameConfig, ships: Record<string, ShipType>): SettingsConfig {
  const file = 'settings.json';
  if (!isObject(raw)) return fail(file, 'erwartet ein Objekt.');
  if (!isObject(raw.levels)) return fail(file, '"levels" fehlt.');
  const levels = {} as Record<Difficulty, DifficultyDef>;
  for (const id of DIFFICULTIES) {
    const level = raw.levels[id];
    if (!isObject(level)) return fail(file, `Die Stufe "${id}" fehlt.`);
    const values = {} as Record<SettingKey, number>;
    for (const key of SETTING_KEYS) {
      const value = level[key];
      if (!isSettingValue(key, value)) return fail(file, `Stufe "${id}": "${key}" liegt nicht auf einer Stufe des Reglers.`);
      values[key] = value;
    }
    levels[id] = { name: str(file, level, 'name'), text: str(file, level, 'text'), values };
  }
  // "mittel" heißt: so wie in den anderen Dateien. Sonst würden die Regler lügen.
  if (SETTING_KEYS.some((key) => levels.mittel.values[key] !== 1)) return fail(file, 'In der Stufe "mittel" müssen alle Regler auf 1 stehen.');

  if (!isObject(raw.gentle)) return fail(file, '"gentle" fehlt.');
  const gentle = {
    damage: num(file, raw.gentle, 'damage', 0, 1),
    sinkLoss: num(file, raw.gentle, 'sinkLoss', 0, 1),
    leftAlone: raw.gentle.leftAlone === undefined ? false : bool(file, raw.gentle, 'leftAlone'),
  };

  if (!isObject(raw.start)) return fail(file, '"start" fehlt.');
  const gold = raw.start.gold;
  if (!Array.isArray(gold) || gold.length < 1 || gold.length > 6 || gold.some((g) => typeof g !== 'number' || !Number.isInteger(g) || g < 0 || g > 1_000_000)) {
    return fail(file, '"start.gold" muss eine Liste aus ein bis sechs ganzen Zahlen sein.');
  }
  const startShips = raw.start.ships;
  if (!Array.isArray(startShips) || startShips.length < 1 || startShips.length > 6) return fail(file, '"start.ships" muss eine Liste aus ein bis sechs Schiffen sein.');
  for (const id of startShips) {
    if (typeof id !== 'string' || !Object.hasOwn(ships, id)) return fail(file, `"start.ships": Das Schiff "${String(id)}" gibt es nicht in ships.json.`);
  }
  // Was in game.json als Vorgabe steht, muss auch zur Auswahl stehen.
  const startGold = [...new Set([...(gold as number[]), game.startGold])].sort((a, b) => a - b);
  const allShips = [...new Set([...(startShips as string[]), game.startShip])];

  if (!isObject(raw.campaigns)) return fail(file, '"campaigns" fehlt.');
  const campaigns = {} as Record<CampaignLength, CampaignDef>;
  for (const id of CAMPAIGNS) {
    const campaign = raw.campaigns[id];
    if (!isObject(campaign)) return fail(file, `Die Kampagne "${id}" fehlt.`);
    campaigns[id] = {
      name: str(file, campaign, 'name'),
      text: str(file, campaign, 'text'),
      extraRaids: int(file, campaign, 'extraRaids', -5, 10),
      pause: num(file, campaign, 'pause', 0.1, 10),
      first: num(file, campaign, 'first', 0.1, 10),
    };
  }
  return { levels, gentle, startGold, startShips: allShips, campaigns, roundHull: num(file, raw, 'roundHull', 0, 2) };
}

export function loadConfig(dataDir: string): Config {
  const game = parseGame(readJson(dataDir, 'game.json'));
  const ships = parseShips(readJson(dataDir, 'ships.json'));
  const world = parseWorld(readJson(dataDir, 'world.json'));
  if (!ships[game.startShip]) {
    fail('game.json', `"startShip": Das Schiff "${game.startShip}" gibt es in ships.json nicht.`);
  }
  const goods = parseGoods(readJson(dataDir, 'goods.json'));
  for (const [id, ship] of Object.entries(ships)) {
    if (ship.price !== null) ship.price = parseCost(`ships.json ("${id}"), Preis`, ship.price, goods);
  }
  const ports = parsePorts(readJson(dataDir, 'ports.json'), goods);
  const npcs = parseNpcs(readJson(dataDir, 'npcs.json'), ships);
  const upgrades = parseUpgrades(readJson(dataDir, 'upgrades.json'), goods);
  const buildings = parseBuildings(readJson(dataDir, 'buildings.json'), goods);
  const island = parseIsland(readJson(dataDir, 'island.json'), goods, ports);
  const events = parseEvents(readJson(dataDir, 'events.json'), ships, goods);
  const contracts = parseContracts(readJson(dataDir, 'contracts.json'), ships, goods);
  const fencing = parseFencing(readJson(dataDir, 'fencing.json'));
  const rescues = parseRescues(readJson(dataDir, 'rescues.json'), ships);
  const cards = parseCards(readJson(dataDir, 'cards.json'));
  const puzzles = parsePuzzles(readJson(dataDir, 'puzzles.json'));
  const diplomacy = parseDiplomacy(readJson(dataDir, 'nations.json'));
  const campaign = parseCampaign(readJson(dataDir, 'campaign.json'), ships);
  const music = parseMusic(readJson(dataDir, 'music.json'));
  const settings = parseSettings(readJson(dataDir, 'settings.json'), game, ships);
  return { game, ships, world, goods, ports, npcs, upgrades, buildings, island, events, contracts, fencing, puzzles, cards, rescues, diplomacy, ...campaign, music, settings };
}
