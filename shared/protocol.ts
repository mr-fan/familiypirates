// Nachrichten zwischen Client und Server.
// Diese Datei wird von beiden Seiten benutzt und darf deshalb weder
// Browser- noch Node-Funktionen verwenden.

import { flagCode, parseFlag } from './flag.ts';

/** Wird erhöht, sobald sich das Nachrichtenformat ändert. */
export const PROTOCOL_VERSION = 29;

export const NAME_MAX_LENGTH = 16;
/** So lang darf der Name eines Schiffs sein. */
export const SHIP_NAME_MAX_LENGTH = 18;
/** So viele Segelfarben gibt es für Kapitäne: Rot, Blau, Gelb und Grün. */
export const PLAYER_LOOKS = 4;
/** Längste Nachricht, die der Server von einem Client annimmt (Zeichen). */
export const MAX_CLIENT_MESSAGE_LENGTH = 512;
/** So lang darf ein selbst gedichteter Spott oder seine Antwort sein. Mehr passt nicht in die Sprechblase. */
export const SAYING_MAX_LENGTH = 60;
export const SAYING_MIN_LENGTH = 4;
/** Kennung eines selbst gedichteten Spruchs. */
export const OWN_SAYING_ID = /^eigen_[1-9][0-9]{0,6}$/;
/** Anzahl der Segelstellungen: 0 = eingeholt, 1 = halb, 2 = voll. */
export const SAIL_LEVELS = 3;
/** Mehr als so viele Einheiten lassen sich nicht auf einmal handeln. */
export const MAX_TRADE_AMOUNT = 99;
/** Kennungen für Waren und Häfen, wie sie in data/ stehen. */
export const ID_PATTERN = /^[a-z][a-z0-9_]{0,23}$/;

export type Rudder = -1 | 0 | 1;
export type Sails = 0 | 1 | 2;

// ---------------------------------------------------------------------------
// Client -> Server: nur Anmeldung und Eingaben.
// ---------------------------------------------------------------------------

export interface JoinMsg {
  type: 'join';
  protocol: number;
  name: string;
  /** Kennzeichen vom letzten Besuch, damit man sein Schiff wiederbekommt. */
  token?: string;
}

export interface InputMsg {
  type: 'input';
  /** -1 = nach Backbord (links), 1 = nach Steuerbord (rechts). */
  rudder: Rudder;
  sails: Sails;
}

export type TradeAction = 'buy' | 'sell';

/** Kaufen oder Verkaufen in einem Hafen. Ob das geht, entscheidet der Server. */
export interface TradeMsg {
  type: 'trade';
  port: string;
  good: string;
  action: TradeAction;
  amount: number;
}

/** Welche Breitseite feuern soll: links (Backbord), rechts (Steuerbord) oder beide. */
export type FireSide = 'left' | 'right' | 'both';

/** Wunsch zu feuern. Ob geladen ist, entscheidet der Server. */
export interface FireMsg {
  type: 'fire';
  side: FireSide;
}

/** Schiff in der Werft eines Hafens ausbauen (z. B. id "rumpf"). */
export interface UpgradeMsg {
  type: 'upgrade';
  id: string;
}

/** Matrosen in der Taverne eines Hafens anheuern. */
export interface HireMsg {
  type: 'hire';
  amount: number;
}

/** In der Werft eines Hafens ein anderes Schiff kaufen (z. B. id "brigg"). */
export interface BuyShipMsg {
  type: 'buyShip';
  id: string;
}

/** Ein Gebäude in der eigenen Bucht bauen oder ausbauen (z. B. id "steg"). */
export interface BuildMsg {
  type: 'build';
  id: string;
}

/** Waren ins Lager der eigenen Bucht legen oder herausholen. */
export interface StoreMsg {
  type: 'store';
  good: string;
  action: 'in' | 'out';
  amount: number;
}

/** Gold ("gold") oder eine Ware in die gemeinsame Pirateninsel einzahlen. */
export interface DonateMsg {
  type: 'donate';
  what: string;
  amount: number;
}

/** Eine Schatzkarte besteht aus so vielen Teilen. */
export const MAP_PIECES = 3;

/** Das Kartenteil kaufen, das in der Taverne dieses Hafens angeboten wird. */
export interface BuyPieceMsg {
  type: 'buyPiece';
}

/** Ein eigenes Kartenteil in der Taverne verkaufen (piece: 0 bis 2). */
export interface SellPieceMsg {
  type: 'sellPiece';
  piece: number;
}

/** Ein eigenes Kartenteil einem Kapitän in der Nähe geben. */
export interface GivePieceMsg {
  type: 'givePiece';
  piece: number;
  /** Nummer des Kapitäns, der das Teil bekommt. */
  to: number;
}

/** Am Schatzort das Rätsel beginnen oder fortsetzen. Geht nur mit der ganzen Karte. */
export interface DigMsg {
  type: 'dig';
}

/**
 * Eine Eingabe zum Rätsel am Schatzort.
 * dig: hier graben. step: im Labyrinth ein Feld weiter (0 oben, 1 rechts, 2 unten, 3 links).
 * pick: den Stift im Schloss festdrücken, mit dem Winkel des Dietrichs und wie lange der Stift schon hüpft.
 * hint: der Papagei soll helfen. leave: aufhören, das Rätsel wartet.
 */
export type PuzzleAction =
  | { action: 'dig'; cell: number }
  | { action: 'step'; dir: number }
  | { action: 'pick'; angle: number; ms: number }
  | { action: 'hint' }
  | { action: 'leave' };
export type PuzzleMsg = { type: 'puzzle' } & PuzzleAction;

/** Einen Sonderauftrag annehmen (im Hafen, der ihn vergibt) oder zurückgeben. */
export type RescueMsg = { type: 'rescue'; action: 'take'; source: RescueSource } | { type: 'rescue'; action: 'cancel' };

/**
 * Eine Eingabe am Kartentisch einer Taverne.
 * sit: hinsetzen (der Einsatz gilt nur, wenn der Tisch noch leer ist). stake: Einsatz ändern. start: Runde beginnen.
 * hover: die Hand schwebt über einer Karte des Nachbarn (-1: über keiner). draw: diese Karte ziehen.
 * raise: eine eigene Karte ein Stück herausschieben. shuffle: die eigenen Karten mischen. leave: aufstehen.
 */
export type CardAction =
  | { action: 'sit' | 'stake'; stake: number }
  | { action: 'hover' | 'draw' | 'raise'; index: number }
  | { action: 'start' | 'shuffle' | 'leave' };
export type CardsMsg = { type: 'cards' } & CardAction;

/**
 * Signale an die anderen Kapitäne: kurze Rufe ohne Tippen. Was gerufen wird,
 * steht fest. So kann niemand etwas Unpassendes schreiben.
 */
export const SIGNALS = ['ahoy', 'help', 'come', 'thanks'] as const;
export type SignalKind = (typeof SIGNALS)[number];

/** Was bei einem Signal gerufen wird. */
export const SIGNAL_TEXT: Record<SignalKind, string> = {
  ahoy: 'Ahoi!',
  help: 'Hilfe!',
  come: 'Komm her!',
  thanks: 'Danke!',
};

/** Ein Signal an alle geben. */
export interface SignalMsg {
  type: 'signal';
  kind: SignalKind;
}

/** Einen angebotenen Auftrag annehmen (index: Platz in der Liste) oder den laufenden zurückgeben. */
export interface ContractMsg {
  type: 'contract';
  action: 'take' | 'cancel';
  index: number;
}

/** Waren für die Stadt abgeben, die nach einem Sturm Hilfe braucht. */
export interface ReliefMsg {
  type: 'relief';
  amount: number;
}

/** Zur Wettfahrt rufen. */
export interface RaceMsg {
  type: 'race';
}

/** Beim Marktschiff kaufen. */
export interface MarketMsg {
  type: 'market';
  amount: number;
}

/** Der Spieler legt fest, ob sein Kapitän eine Frau oder ein Mann ist. Davon hängen Bilder und Anrede ab. */
export interface CaptainMsg {
  type: 'captain';
  female: boolean;
}

/** Der Spieler gestaltet sein Schiff: Name (leer = keiner), Segelfarbe und Flagge (siehe flag.ts). */
export interface StyleMsg {
  type: 'style';
  ship: string;
  look: number;
  flag: string;
}

/** Das freie Versteck beanspruchen, in dessen Becken das Schiff liegt. */
export interface ClaimMsg {
  type: 'claim';
}

/** Beim Gouverneur dieses Hafens einen Kaperbrief kaufen. */
export interface BuyLetterMsg {
  type: 'buyLetter';
}

/** Den Gouverneur dieses Hafens nach Neuigkeiten fragen. Das dürfen nur geachtete Kapitäne. */
export interface NewsMsg {
  type: 'news';
}

/** Sich beim Gouverneur dieses Hafens gegen Gold begnadigen lassen. */
export interface PardonMsg {
  type: 'pardon';
}

// ---------------------------------------------------------------------------
// Einstellungen: Schwierigkeit, Schonmodus, neues Spiel, Spielstände
// ---------------------------------------------------------------------------

/**
 * Regler für die Schwierigkeit. 1 heißt immer: so wie in den Dateien in data/.
 * pirates, patrols: wie viele unterwegs sind. enemyDamage: Schaden durch Gegner.
 * sinkLoss: Verlust beim Versenken. bossHull: wie viel der böse Pirat aushält.
 * bossPace: wie oft er kommt (2 = doppelt so oft).
 * hazards: wie oft Strudel und Krake kommen (0 = gar nicht).
 * puzzles: wie knifflig die Rätsel am Schatzort sind (unter 1 leicht, 1 mittel, darüber schwer).
 */
export const SETTING_RANGES = {
  pirates: { min: 0, max: 2, step: 0.5 },
  patrols: { min: 0, max: 2, step: 0.5 },
  enemyDamage: { min: 0.25, max: 2, step: 0.25 },
  sinkLoss: { min: 0, max: 2, step: 0.25 },
  bossHull: { min: 0.5, max: 2, step: 0.25 },
  bossPace: { min: 0.5, max: 2, step: 0.25 },
  hazards: { min: 0, max: 2, step: 0.5 },
  puzzles: { min: 0.5, max: 1.5, step: 0.5 },
} as const;
export type SettingKey = keyof typeof SETTING_RANGES;
export const SETTING_KEYS = Object.keys(SETTING_RANGES) as SettingKey[];

/** Die drei Stufen der Schwierigkeit. Was sie bedeuten, steht in data/settings.json. */
export const DIFFICULTIES = ['leicht', 'mittel', 'schwer'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Länge einer Kampagne: wie viele Überfälle vor dem großen Angriff kommen. */
export const CAMPAIGNS = ['kurz', 'mittel', 'lang'] as const;
export type CampaignLength = (typeof CAMPAIGNS)[number];

/** So lang darf der Name eines Spielstands sein. */
export const SLOT_NAME_MAX_LENGTH = 24;
/** So viele Spielstände mit Namen hebt der Server höchstens auf. */
export const MAX_SLOTS = 10;

/** Was für das ganze Spiel eingestellt ist. Das dürfen alle sehen, ändern nur der Spielleiter. */
export interface GameSettings {
  /** Die gewählte Stufe. 'eigen', wenn einzelne Regler verstellt sind. */
  level: Difficulty | 'eigen';
  pirates: number;
  patrols: number;
  enemyDamage: number;
  sinkLoss: number;
  bossHull: number;
  bossPace: number;
  hazards: number;
  puzzles: number;
  /** Dürfen Kapitäne sich gegenseitig beschießen? */
  pvp: boolean;
  /** Kommt der böse Pirat überhaupt? */
  boss: boolean;
  /** Nummern der Kapitäne im Schonmodus. */
  gentle: number[];
  /** Womit neue Kapitäne in diesem Spiel beginnen. */
  startGold: number;
  startShip: string;
  campaign: CampaignLength;
  /** Die wievielte Kampagne läuft. Mit jeder kommt der böse Pirat stärker zurück. */
  round: number;
}

/** Was es im Menü zur Auswahl gibt. Steht in data/settings.json. */
export interface SettingsOptions {
  levels: { id: Difficulty; name: string; text: string; values: Record<SettingKey, number> }[];
  campaigns: { id: CampaignLength; name: string; text: string }[];
  startGold: number[];
  startShips: { id: string; name: string }[];
}

/** Ein aufgehobener Spielstand. */
export interface SlotInfo {
  id: string;
  name: string;
  /** Wann er gesichert wurde (Millisekunden seit 1970). */
  savedAt: number;
  /** true bei Ständen, die der Server von selbst vor einem Neustart oder Laden anlegt. */
  auto: boolean;
  captains: string[];
  bossLevel: number;
  bossMax: number;
  bossDefeated: boolean;
  /** Stufe der Festung auf der Pirateninsel. */
  fortress: number;
}

/** Zahlen zu einem Kapitän, für die Statistik. */
export interface CaptainStats {
  id: number;
  name: string;
  look: number;
  flag: string;
  online: boolean;
  /** Zeit an Bord in Sekunden und gesegelte Strecke in Pixeln. */
  seconds: number;
  distance: number;
  shots: number;
  hits: number;
  /** Versenkte Schiffe nach Art. */
  merchants: number;
  patrols: number;
  pirates: number;
  galleons: number;
  boss: number;
  treasures: number;
  relatives: number;
  /** Gold aus Beute. */
  loot: number;
  /** Wie oft das eigene Schiff versenkt wurde und wie oft es auf Grund lief. */
  sunk: number;
  grounded: number;
  /** Erfüllte Aufträge, gewonnene Wettfahrten, gerettete Schiffbrüchige und beobachtete Wale. */
  contracts: number;
  races: number;
  castaways: number;
  whales: number;
  /** Gewonnene Fechtkämpfe beim Entern. */
  duels: number;
  /** Gewinn aus dem Handel und das beste einzelne Geschäft. */
  tradeProfit: number;
  bestDeal: number;
  bestDealText: string;
  /** Beiträge zur Pirateninsel. */
  islandGold: number;
  islandGoods: number;
}

/** Zahlen zur ganzen Piratenbande. */
export interface CrewStats {
  seconds: number;
  fortress: number;
  fortressName: string;
  treasures: number;
  relatives: number;
  galleons: number;
  raidsRepelled: number;
  raidsSuffered: number;
  /** Wie oft der böse Pirat endgültig besiegt wurde. */
  victories: number;
}

/** Bitte um die Statistik. */
export interface StatsRequestMsg {
  type: 'stats';
}

/** Die Spielleiter-Zahl: Wer sie kennt, darf Einstellungen ändern. */
export interface GmMsg {
  type: 'gm';
  pin: string;
}

/** Auf dieser Verbindung nicht mehr Spielleiter sein. */
export interface GmOffMsg {
  type: 'gmOff';
}

/** Eine Einstellung ändern. level: eine Stufe wählen. Sonst ein Regler oder ein Schalter. */
export interface SettingMsg {
  type: 'setting';
  key: SettingKey | 'level' | 'pvp' | 'boss';
  value: number | boolean | Difficulty;
}

/** Den Schonmodus für einen Kapitän an- oder ausschalten. */
export interface GentleMsg {
  type: 'gentle';
  id: number;
  on: boolean;
}

/**
 * Neu beginnen. fresh: alles neu. campaign: Die Kapitäne behalten alles,
 * der böse Pirat kommt stärker zurück.
 */
export interface NewGameMsg {
  type: 'newGame';
  mode: 'fresh' | 'campaign';
  startGold: number;
  startShip: string;
  campaign: CampaignLength;
}

/** Bitte um die Liste der Spielstände. */
export interface SlotsRequestMsg {
  type: 'slots';
}

export interface SaveSlotMsg {
  type: 'saveSlot';
  name: string;
}

export interface LoadSlotMsg {
  type: 'loadSlot';
  id: string;
}

export interface DeleteSlotMsg {
  type: 'deleteSlot';
  id: string;
}

/** Das beschädigte Schiff neben dem eigenen entern. */
export interface BoardMsg {
  type: 'board';
}

/** Antwort im Fechtkampf. round: auf welchen Spott, choice: die wievielte Antwort (ab 0). */
export interface AnswerMsg {
  type: 'answer';
  round: number;
  choice: number;
}

/** Den Fechtkampf aufgeben. */
export interface GiveUpMsg {
  type: 'giveUp';
}

/** Einen selbst gedichteten Spruch ins Spiel bringen. Die Antwort muss sich auf den Spott reimen. */
export interface AddSayingMsg {
  type: 'addSaying';
  taunt: string;
  answer: string;
}

/** Einen selbst gedichteten Spruch löschen. Das dürfen der Dichter und der Spielleiter. */
export interface RemoveSayingMsg {
  type: 'removeSaying';
  id: string;
}

export type ClientMsg =
  | JoinMsg
  | InputMsg
  | TradeMsg
  | FireMsg
  | UpgradeMsg
  | BuyShipMsg
  | HireMsg
  | BuildMsg
  | StoreMsg
  | DonateMsg
  | BuyPieceMsg
  | SellPieceMsg
  | GivePieceMsg
  | DigMsg
  | PuzzleMsg
  | RescueMsg
  | CardsMsg
  | BuyLetterMsg
  | PardonMsg
  | NewsMsg
  | ClaimMsg
  | BoardMsg
  | AnswerMsg
  | GiveUpMsg
  | AddSayingMsg
  | RemoveSayingMsg
  | SignalMsg
  | CaptainMsg
  | StyleMsg
  | ContractMsg
  | ReliefMsg
  | RaceMsg
  | MarketMsg
  | StatsRequestMsg
  | GmMsg
  | GmOffMsg
  | SettingMsg
  | GentleMsg
  | NewGameMsg
  | SlotsRequestMsg
  | SaveSlotMsg
  | LoadSlotMsg
  | DeleteSlotMsg;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

/** Schiffsbilder, die es gibt. Die Brigg ist das Schiff aus dem Kenney-Paket. */
export const SHIP_MODELS = ['schaluppe', 'brigg', 'fregatte', 'handelsschiff', 'schatzgaleone', 'piratenkoenig'] as const;
export type ShipModel = (typeof SHIP_MODELS)[number];

/** Landschaften, die als Fläche auf dem Land liegen. Buchstabe in world.json: D, S, U, T. */
export const ZONE_KINDS = ['dschungel', 'savanne', 'sumpf', 'teich'] as const;
export type ZoneKind = (typeof ZONE_KINDS)[number];

/** Etwas Großes auf dem Land, z. B. ein Berg. Nur zum Ansehen. */
export interface FeatureInfo {
  /** Bildname im Atlas "objekte". */
  sprite: string;
  /** Mitte in Kacheln. */
  x: number;
  y: number;
}

/** Ein markanter Punkt an Land, an dem ein Schatz liegen kann. */
export interface LandmarkInfo {
  /** Kennung, steht auch im Spielstand. */
  id: string;
  name: string;
  /** Bildname im Atlas "objekte", z. B. "schaedelfels". Mehrere Orte dürfen dasselbe Bild haben. */
  sprite: string;
  /** Mitte in Kacheln. */
  x: number;
  y: number;
}

/** Beschriftung auf der Karte, z. B. "Jamaika" oder "Karibisches Meer". */
export interface LabelInfo {
  name: string;
  /** Mitte der Schrift in Kacheln. */
  x: number;
  y: number;
  kind: 'land' | 'sea';
}

export interface WorldInfo {
  tileSize: number;
  /** Breite und Höhe in Kacheln. */
  width: number;
  height: number;
  /** Ein Zeichen in rows steht für blockTiles x blockTiles Kacheln. */
  blockTiles: number;
  /** Die Karte von Nord nach Süd: '#' = Land, '.' = Wasser. */
  rows: string[];
  /**
   * Landschaft, gleiche Größe wie rows: 'D' Dschungel, 'S' Savanne, 'U' Sumpf,
   * 'T' Teich, '.' nichts Besonderes. Nur zum Ansehen.
   */
  landscape: string[];
  features: FeatureInfo[];
  /** Schatzorte. Wo gerade ein Schatz liegt, verrät der Server nicht. */
  landmarks: LandmarkInfo[];
  labels: LabelInfo[];
}

export interface GoodInfo {
  id: string;
  name: string;
  /** Name des Symbols im Paket Piratenspiel-Assets, z. B. "zucker" für symbol_zucker. Leer = keins. */
  symbol: string;
}

export interface PortPrice {
  /** So viel Gold zahlt der Spieler für eine Einheit. */
  buy: number;
  /** So viel Gold bekommt der Spieler für eine Einheit. */
  sell: number;
}

/** Stadtbilder, die es für die Hafenansicht gibt (assets/szenen/stadt_<Name>.jpg). */
export const PORT_VIEWS = ['england', 'spanien', 'frankreich', 'holland', 'piratennest'] as const;
export type PortView = (typeof PORT_VIEWS)[number];

/** Nationen mit eigenen Schiffen und Flaggen (Bilder im Atlas "nationen"). */
export const NATIONS = ['england', 'spanien', 'frankreich', 'holland'] as const;
export type Nation = (typeof NATIONS)[number];

export interface PortInfo {
  id: string;
  name: string;
  /** Wem der Hafen Anfang des 18. Jahrhunderts gehört, z. B. "Spanien". */
  nation: string;
  /** Unter welcher Flagge die Patrouillen des Hafens fahren. */
  flag: Nation;
  /** Ein Satz Geschichte zum Hafen. */
  info: string;
  /** Welches Stadtbild beim Anlegen gezeigt wird. */
  view: PortView;
  /** Gibt es hier einen Gouverneur? In einem Piratennest nicht. */
  governor: boolean;
  /** Bekommt man hier Kaperbriefe der Nation, unter deren Flagge der Hafen steht? */
  letters: boolean;
  /** Linke obere Ecke der Festung (2 x 2 Kacheln) in Kacheln. */
  fort: { x: number; y: number };
  /** Mitte des Hafenbeckens in Pixeln. Nur hier in der Nähe kann man handeln. */
  dock: { x: number; y: number };
  /** Preise je Ware. Fehlt eine Ware, wird sie hier nicht gehandelt. */
  prices: Record<string, PortPrice>;
}

/** Eine Nation und ihre Feinde. */
export interface NationInfo {
  id: Nation;
  name: string;
  enemies: Nation[];
}

/** Was alle über Ansehen und Kaperbriefe wissen müssen. */
export interface DiplomacyInfo {
  nations: NationInfo[];
  letterPrice: number;
  /** Eine Begnadigung kostet so viel Gold je Punkt im Minus. */
  pardonGoldPerPoint: number;
  /** Prisengeld je versenktem Feind des Ausstellers. */
  bounty: number;
  /** Ab diesem Ansehen gilt man bei einer Nation als Verbündeter. */
  allyAt: number;
  /** Ab diesem Ansehen ist man dort geachtet: So viel Prozent bessere Preise, Hilfe und Neuigkeiten. */
  respectAt: number;
  pricePercent: number;
}

/** Der böse Pirat. Das dürfen alle wissen. */
export interface BossInfo {
  name: string;
  /** Wie oft er schon zugeschlagen hat und nach wie vielen Überfällen der große Angriff kommt. */
  level: number;
  maxLevel: number;
  /**
   * quiet: Er ist nicht zu sehen. sailing: Er segelt auf sein Ziel zu.
   * raiding: Er beschießt sein Ziel. leaving: Er zieht ab. defeated: Er ist endgültig besiegt.
   */
  state: 'quiet' | 'sailing' | 'raiding' | 'leaving' | 'defeated';
  /** true beim großen Angriff auf die Pirateninsel. */
  final: boolean;
  /** Nummer seines Schiffs, 0 = nicht auf See. */
  shipId: number;
  /** Sein Ziel: eine Bucht, ein Hafen oder die Pirateninsel. Ort in Pixeln. */
  target: { kind: 'bay' | 'port' | 'island'; name: string; x: number; y: number } | null;
  /** Beim Beschuss: so viele Sekunden bleiben, bis er plündert oder die Festung fällt. */
  secondsLeft: number;
  /** Häfen, deren Handelsposten geplündert und noch geschlossen ist. */
  closedPorts: string[];
  /** Buchten, die gerade in Trümmern liegen. */
  ruinedBays: number[];
  /** fortress = Er kommt erst, wenn die Festung der Pirateninsel steht. off = Er ist im Menü abgeschaltet. */
  waitsFor: 'fortress' | 'off' | null;
}

/** Ein Platz in der Rangliste. */
export interface RankEntry {
  id: number;
  name: string;
  look: number;
  /** Flagge und Schiffsname (leer = keiner). */
  flag: string;
  ship: string;
  online: boolean;
  /** Ruhm insgesamt. */
  fame: number;
  /** Woraus er sich zusammensetzt: Beute, Taten, Bucht, Pirateninsel. */
  loot: number;
  deeds: number;
  base: number;
  island: number;
  /** Zum Nachlesen: versenkte Piraten, Schätze, gerettete Verwandte, Schatzgaleonen, Siege über den bösen Piraten. */
  pirates: number;
  treasures: number;
  relatives: number;
  /** Kennungen der gefundenen Verwandten: So sehen alle, wem noch jemand fehlt. */
  family: string[];
  /** true: Der Kapitän ist eine Kapitänin. */
  female: boolean;
  galleons: number;
  boss: number;
}

/** Anlässe, zu denen Musik spielt. */
export const MUSIC_OCCASIONS = ['sea', 'port', 'tavern', 'bay', 'battle', 'boss', 'raid'] as const;
export type MusicOccasion = (typeof MUSIC_OCCASIONS)[number];

/** Dateinamen der Musikstücke je Anlass. Nur Stücke, die auf dem Server wirklich vorhanden sind. */
export type MusicList = Record<MusicOccasion, string[]>;

/** Was etwas kostet: Gold und Waren aus dem Laderaum. */
export interface Cost {
  gold: number;
  goods: Record<string, number>;
}

/** Ein Ausbau fürs Schiff oder ein Gebäude für die Bucht, mit den Kosten je Stufe. */
export interface BuildOption {
  id: string;
  name: string;
  text: string;
  levels: Cost[];
}

/** Ein Schiff, das man in der Werft kaufen kann. */
export interface ShipOffer {
  id: string;
  name: string;
  text: string;
  model: ShipModel;
  price: Cost;
  /** So hoch muss die Werft in der eigenen Bucht sein. */
  needsYard: number;
  hull: number;
  cannons: number;
  cargo: number;
  crew: number;
  /** Höchstgeschwindigkeit in Pixeln pro Sekunde. */
  speed: number;
}

/** Eine Bucht auf der Karte. Was alle sehen dürfen. */
export interface BayInfo {
  id: number;
  name: string;
  /** Linke der zwei Kacheln, auf denen Türme und Mauer stehen. */
  plot: { x: number; y: number };
  /** Mitte des Beckens vor der Bucht in Pixeln. */
  dock: { x: number; y: number };
  /** Nummer des Besitzers, 0 = noch frei. */
  ownerId: number;
  ownerName: string;
  /** Farbe des Besitzers (wie bei seinem Schiff). */
  ownerLook: number;
  ownerFlag: string;
  /** Ausbaustufen, die man von See aus sieht. */
  haupthaus: number;
  steg: number;
  tuerme: number;
  mauer: number;
  /** true, solange die Bucht nach einem Überfall in Trümmern liegt. */
  ruins: boolean;
}

/**
 * Ein Versteck: eine kleine Bucht irgendwo in der Karibik, die ein Kapitän
 * beanspruchen kann. Dann ist ihr Becken für alle ein sicherer Rückzugsort.
 */
export interface HideoutInfo {
  id: number;
  name: string;
  /** Linke der zwei Kacheln, auf denen Hütte und Flagge stehen. */
  plot: { x: number; y: number };
  /** Mitte des Beckens in Pixeln. */
  dock: { x: number; y: number };
  /** Nummer des Besitzers, 0 = noch frei. */
  ownerId: number;
  ownerName: string;
  ownerLook: number;
  ownerFlag: string;
}

/** Was ein Versteck kostet und ab wann man eines beanspruchen darf. */
export interface HideoutRules {
  /** So hoch muss das Haupthaus der eigenen Bucht sein. */
  minMainHouse: number;
  /** So viele Verstecke gibt es je Stufe des Haupthauses ab dieser Stufe. */
  perLevel: number;
  cost: Cost;
}

/** Die gemeinsame Pirateninsel. Die Beiträge sind für alle sichtbar. */
export interface IslandInfo {
  /** Hafen, in dem man einzahlt. */
  portId: string;
  name: string;
  /** Erreichte Stufe, 0 = noch nichts gebaut. */
  level: number;
  levelNames: string[];
  /** Was für die nächste Stufe schon da ist und was gebraucht wird. null = fertig ausgebaut. */
  have: Cost;
  need: Cost | null;
  /** Wer wie viel beigetragen hat. "Beutekasse" sammelt Reste aus geteilter Beute. */
  contributions: { name: string; gold: number; goods: Record<string, number> }[];
}

/** Wo ein Teil der Schatzkarte gerade ist. Das dürfen alle wissen. */
export interface PieceInfo {
  /** Flaschenpost im Meer, an Bord eines Piraten, in einer Taverne oder bei einem Kapitän. */
  where: 'bottle' | 'pirate' | 'tavern' | 'player';
  /** Bei 'bottle': Ort in Pixeln. */
  x?: number;
  y?: number;
  /** Bei 'tavern': der Hafen. */
  portId?: string;
  /** Bei 'player': der Kapitän. */
  holderId?: number;
  holderName?: string;
}

/** Wonach die Schatzkarte führt: zu einem Schatz oder zu einem verschollenen Verwandten. */
export type HuntKind = 'treasure' | 'family';

/** Was auf See passieren kann: Kiste und Fass zum Einsammeln, ein Strudel, die Krake. */
export type SeaThingKind = 'crate' | 'barrel' | 'whirlpool' | 'kraken' | 'castaway' | 'dolphins' | 'whale' | 'market' | 'ghost';

/** Was ein Marktschiff auf See verkauft. left: wie viel noch da ist. */
export interface MarketDeal {
  goodId: string;
  price: number;
  left: number;
}

/** So nah muss ein Kapitän am Marktschiff sein, um zu handeln (Pixel). */
export const MARKET_RANGE = 200;

/** Flaute oder Sturm. */
export type WeatherKind = 'calm' | 'storm';

export interface SeaThing {
  id: number;
  kind: SeaThingKind;
  x: number;
  y: number;
  /** Bei Treibgut: Haie kreisen darum, es ist doppelt so viel darin. */
  rich?: boolean;
  /** Bei der Krake: die Nummer des Schiffs, das sie festhält. 0 = keines. */
  holds?: number;
  /** Kurs in Bogenmaß, bei allem, was sich bewegt. */
  h?: number;
  /** Bei Schiffbrüchigen: eine Frau. */
  female?: boolean;
  /** Schiffbrüchige: gerettet, das Floß ist leer. Wal: taucht ab. */
  done?: boolean;
  /** Bei Delfinen: die Nummer des Kapitäns, den sie begleiten. */
  follows?: number;
  /** Beim Marktschiff. */
  deal?: MarketDeal;
}

/** Welche Aufträge es gibt: Lieferung, Brief, neue Häfen, Treibgut, Piraten, Geleitschutz, Krake. */
export const CONTRACT_KINDS = ['delivery', 'letter', 'explorer', 'flotsam', 'pirates', 'escort', 'kraken'] as const;
export type ContractKind = (typeof CONTRACT_KINDS)[number];

/** Ein Auftrag, wie ihn der Kapitän sieht. */
export interface ContractInfo {
  kind: ContractKind;
  title: string;
  text: string;
  gold: number;
  need: number;
  have: number;
  /** Zielhafen. Leer, wenn der Ort egal ist. */
  toId: string;
  /** Beim Geleitschutz: die Nummer des Handelsschiffs. */
  shipId?: number;
}

/** Wer einen Sonderauftrag vergibt: der Piratenkönig (familie), ein Gouverneur oder ein Handelsposten. */
export const RESCUE_SOURCES = ['familie', 'gouverneur', 'haendler'] as const;
export type RescueSource = (typeof RESCUE_SOURCES)[number];

/** Das Bild zur Bitte um Hilfe. Beim Gouverneur hängt es davon ab, wen er vermisst. */
export function rescuePicture(source: RescueSource, victim: string): ScenePicture {
  if (source === 'gouverneur') return victim === 'nichte' ? 'entfuehrt_nichte' : 'entfuehrt_neffe';
  return source === 'familie' ? 'entfuehrt_familie' : 'entfuehrt_haendler';
}

interface RescueTexts {
  source: RescueSource;
  /** Wer entführt wurde: Kennung eines Verwandten, "nichte", "neffe" oder "haendler". */
  victim: string;
  title: string;
  text: string;
  /** Was es dafür gibt, in Worten. */
  reward: string;
}

/** Ein Sonderauftrag, den man in diesem Hafen annehmen kann. */
export interface RescueOffer extends RescueTexts {
  portId: string;
}

/** Der laufende Sonderauftrag: Jemand muss von einem Piratenschiff befreit werden. */
export interface RescueInfo extends RescueTexts {
  pirate: string;
  /** Das Schiff des Piraten, solange es auf See ist. */
  shipId?: number;
}

/** Eine Stadt braucht nach einem Sturm Hilfe von allen. */
export interface ReliefInfo {
  portId: string;
  goodId: string;
  need: number;
  have: number;
}

/** Die Wettfahrt. gather: alle sammeln sich am Start. seconds: bis zum Start, oder allein die Zeit, die noch bleibt. */
export interface RaceInfo {
  phase: 'gather' | 'run';
  fromId: string;
  toId: string;
  seconds: number;
  racers: number[];
}

/** wanted: Ein Hafen sucht die Ware dringend und zahlt mehr. cheap: Dort gibt es sie gerade billig. */
export const MARKET_KINDS = ['wanted', 'cheap'] as const;
export type MarketKind = (typeof MARKET_KINDS)[number];

/** Ein besonderer Preis, der nur eine Weile gilt. */
export interface MarketOffer {
  kind: MarketKind;
  portId: string;
  goodId: string;
  buy: number;
  sell: number;
}

/** Die gemeinsamen Aufgaben: Schatzkarte, gesuchte und billige Waren, Schatzflotte, Gerüchte. */
export interface QuestsInfo {
  /** Die laufende Suche. null in der Pause zwischen zwei Suchen. */
  hunt: { id: number; kind: HuntKind; pieces: PieceInfo[] } | null;
  /** Die große Lieferung und die Wettfahrt, wenn gerade eine läuft. */
  relief: ReliefInfo | null;
  race: RaceInfo | null;
  /** Preis für ein Kartenteil in der Taverne (kaufen und verkaufen). */
  piecePrice: number;
  pieceSellPrice: number;
  /** So nah (in Pixeln) müssen zwei Schiffe sein, um ein Kartenteil zu übergeben. */
  giveRange: number;
  /** So nah muss ein Schiff am Schatzort liegen, um zu graben. */
  digRange: number;
  /** Was die Taverne geachteten Kapitänen für ein Kartenteil berechnet. */
  friendPiecePrice: number;
  /** Waren, die gerade gesucht oder besonders billig sind, mit den Preisen, die dort jetzt gelten. Je Hafen höchstens eine. */
  market: MarketOffer[];
  /** Die Schatzflotte, solange sie unterwegs ist: Nummer der Galeone. */
  fleet: { galleonId: number } | null;
  /** Was man sich in den Tavernen erzählt. */
  rumours: string[];
}

/** Die eigenen Kartenteile. Das erfährt nur der Spieler selbst. */
export interface MapState {
  /** Hinweis je Kartenteil. Leer, wenn man das Teil nicht hat. */
  hints: string[];
  /** Mit der ganzen Karte: der Schatzort in Pixeln. */
  target: { x: number; y: number; name: string; puzzle: PuzzleKind } | null;
}

/** Die Rätsel am Schatzort: Labyrinth, heiß oder kalt, Schloss knacken. */
export const PUZZLE_KINDS = ['maze', 'dig', 'lock'] as const;
export type PuzzleKind = (typeof PUZZLE_KINDS)[number];

/** Wie es dort aussieht: drei Labyrinthe, ein Strand, zwei Schlösser. */
export const PUZZLE_LOOKS = { maze: ['tempel', 'hoehle', 'lava'], dig: ['strand'], lock: ['truhe', 'huette'] } as const satisfies Record<PuzzleKind, readonly string[]>;
export type PuzzleLook = (typeof PUZZLE_LOOKS)[PuzzleKind][number];

/** Wie heiß es an einem Loch ist. Auf der schweren Stufe heißt es nur wärmer, kälter oder gleich. */
export const DIG_HEATS = ['kalt', 'lau', 'warm', 'heiss', 'waermer', 'kaelter', 'gleich', 'schatz'] as const;
export type DigHeat = (typeof DIG_HEATS)[number];

/** Was man beim Graben sonst noch findet. */
export const DIG_JUNK = ['stiefel', 'krebs', 'holzbein', 'flasche', 'knochen', 'kokosnuss', 'seestern', 'gabel'] as const;
export type DigJunk = (typeof DIG_JUNK)[number];

export interface DigHole {
  cell: number;
  heat: DigHeat;
  junk: DigJunk | null;
}

interface PuzzleBase {
  /** running: läuft. solved: geschafft. left: Der Kapitän macht eine Pause, das Rätsel wartet. */
  state: 'running' | 'solved' | 'left';
  /** Zählt bei jeder Änderung hoch. */
  turn: number;
  level: Difficulty;
  place: string;
  look: PuzzleLook;
  /** Beim Hilferuf: Kennung des Verwandten, der hier wartet. Sonst leer. */
  relative: string;
  /** Extra-Münzen bisher, und was eine wert ist. */
  coins: number;
  coinGold: number;
  /** Bietet der Papagei gerade Hilfe an? */
  hint: boolean;
}

export interface DigInfo extends PuzzleBase {
  kind: 'dig';
  cols: number;
  rows: number;
  holes: DigHole[];
  /** Hilfe: In einem dieser Felder liegt die Truhe. */
  zone: number[];
}

export interface MazeInfo extends PuzzleBase {
  kind: 'maze';
  cols: number;
  rows: number;
  /** Ein Zeichen (0 bis f) je Feld: in welche Richtungen es offen ist (DIRECTIONS in shared/puzzle.ts). */
  cells: string;
  at: number;
  goal: number;
  /** Felder, auf denen noch eine Münze liegt. */
  money: number[];
  /** Hilfe: die nächsten Felder auf dem richtigen Weg. */
  trail: number[];
  /** Nur der Schein der Fackel ist zu sehen. */
  dark: boolean;
}

export interface LockInfo extends PuzzleBase {
  kind: 'lock';
  pins: number;
  /** So viele Stifte sitzen schon. */
  set: number;
  last: 'set' | 'miss' | null;
  helped: boolean;
  /** Wo der Dietrich greift (Grad), und wie genau man treffen muss. */
  angle: number;
  tolerance: number;
  /** Zwischen diesen Höhen (0 bis 1) lässt sich der Stift festdrücken. */
  low: number;
  high: number;
  /** So lange dauert ein Hüpfer des Stifts. */
  seconds: number;
}

export type PuzzleInfo = DigInfo | MazeInfo | LockInfo;

/**
 * Die Kapitänsprüfung: fünf kleine Aufgaben zum Einstieg. Für jede gibt es
 * etwas Gold, für alle zusammen noch einmal einen Lohn.
 */
export const EXAM_TASKS = ['sea', 'buy', 'sell', 'build', 'pirate'] as const;
export type ExamTask = (typeof EXAM_TASKS)[number];

/** Was es für die Kapitänsprüfung gibt. bonus: der Lohn für alle fünf Aufgaben. */
export interface ExamInfo {
  rewards: Record<ExamTask, number>;
  bonus: number;
}

/** Was nur der Spieler selbst über sein Schiff und seine Bucht erfährt. */
export interface YouState {
  gold: number;
  /** Menge je Ware im Laderaum. */
  cargo: Record<string, number>;
  /** Platz im Laderaum in Einheiten. */
  capacity: number;
  /** true, solange Patrouillen den Spieler jagen. */
  wanted: boolean;
  /** Das eigene Schiff (Kennung aus ships.json). */
  shipType: string;
  /** Ausbaustufen des Schiffs je Ausbau. */
  upgrades: Record<string, number>;
  /** Höchste Stufe, die die Werften zurzeit bauen (hängt an der eigenen Werft). */
  maxUpgradeLevel: number;
  crew: number;
  maxCrew: number;
  /** Nummer der eigenen Bucht, 0 = keine. */
  bayId: number;
  /** Nummern der eigenen Verstecke und wie viele man zurzeit haben darf. */
  hideouts: number[];
  maxHideouts: number;
  /** Ausbaustufen der Gebäude in der eigenen Bucht. */
  buildings: Record<string, number>;
  /** Waren im Lager der Bucht und wie viel hineinpasst. */
  storage: Record<string, number>;
  storageCapacity: number;
  /** Die eigenen Teile der Schatzkarte. */
  map: MapState;
  /** Ansehen je Nation, von -100 bis 100. Im Minus greifen ihre Patrouillen sofort an. */
  reputation: Record<Nation, number>;
  /** Nationen, deren Kaperbrief man hat. */
  letters: Nation[];
  /** Nationen, deren Gouverneure gerade eine Neuigkeit für den Kapitän haben, und was er zuletzt erfahren hat. */
  news: { ready: Nation[]; text: string };
  /** Häfen, in denen man schon war: Ihre Preise stehen im Preisbuch. */
  visited: string[];
  /** Kennungen der Verwandten, die schon gefunden sind und in der Bucht wohnen. */
  family: string[];
  /** true: Der Kapitän ist eine Kapitänin. */
  female: boolean;
  /** Name des Schiffs (leer = keiner), Segelfarbe und Flagge. */
  ship: string;
  look: number;
  flag: string;
  /** Der laufende Auftrag, und was der Hafen anbietet, in dem das Schiff gerade liegt. */
  contract: ContractInfo | null;
  /** Sonderaufträge: der laufende, und welche es gerade in welchem Hafen gibt. */
  rescue: RescueInfo | null;
  rescueOffers: RescueOffer[];
  offers: ContractInfo[];
  /** Ein geretteter Schiffbrüchiger an Bord. */
  guest: '' | 'mann' | 'frau';
  /** Erledigte Aufgaben der Kapitänsprüfung. */
  exam: ExamTask[];
  /** Kennungen der Sprüche, die schon im Spruchbuch stehen, und wie viele Fechtkämpfe gewonnen sind. */
  sayings: string[];
  duels: number;
}

/** Wer ein Schiff steuert. */
export type ShipKind = 'player' | 'merchant' | 'pirate' | 'patrol';

/** Was sich an einem Schiff selten ändert. Kommt in der Schiffsliste. */
export interface ShipInfo {
  id: number;
  name: string;
  kind: ShipKind;
  /** Segelfarbe bei Kapitänen. */
  look: number;
  /** Nur bei Kapitänen: ihre Flagge und der Name des Schiffs, wenn es einen hat. */
  flag?: string;
  ship?: string;
  /** Welches Schiffsbild gezeigt wird. */
  model: ShipModel;
  /** Unter welcher Flagge das Schiff fährt. Leer bei Spielern, Händlern und Piraten. */
  nation: Nation | '';
  /** Rumpfpunkte eines heilen Schiffs. */
  maxHp: number;
}

export interface ShipState {
  id: number;
  x: number;
  y: number;
  /** Kurs in Bogenmaß, 0 = nach Osten, im Uhrzeigersinn. */
  h: number;
  /** Geschwindigkeit in Pixeln pro Sekunde. */
  v: number;
  /** Segelstellung. */
  s: Sails;
  /** Rumpfpunkte. */
  hp: number;
  /** 1, solange das Schiff nach einem Neustart geschützt ist. */
  p?: 1;
}

/** Eine fliegende Kanonenkugel. */
export interface BallState {
  id: number;
  x: number;
  y: number;
}

export interface WelcomeMsg {
  type: 'welcome';
  protocol: number;
  id: number;
  name: string;
  token: string;
  tickRate: number;
  world: WorldInfo;
  goods: GoodInfo[];
  ports: PortInfo[];
  /** So nah (in Pixeln) muss ein Schiff am Hafenbecken sein, um zu handeln. */
  tradeRange: number;
  /** So nah muss ein Schiff an einer Bucht sein, um an Land zu gehen. */
  bayRange: number;
  /** Preis für einen Matrosen in der Taverne. */
  hirePrice: number;
  upgrades: BuildOption[];
  /** Schiffe, die es in der Werft zu kaufen gibt. */
  shipyard: ShipOffer[];
  buildings: BuildOption[];
  bays: BayInfo[];
  hideouts: HideoutInfo[];
  hideoutRules: HideoutRules;
  /** Die Verwandten, die jeder Kapitän finden kann, in der Reihenfolge des Stammbaums. */
  relatives: RelativeInfo[];
  /** Was gerade auf See zu sehen ist, und das Wetter. */
  sea: SeaThing[];
  weather: WeatherKind | '';
  island: IslandInfo | null;
  quests: QuestsInfo;
  diplomacy: DiplomacyInfo;
  boss: BossInfo;
  ranking: RankEntry[];
  /** Musik, die der Server unter /musik/<Datei> ausliefert. */
  music: MusicList;
  settings: GameSettings;
  options: SettingsOptions;
  exam: ExamInfo;
  fencing: FencingInfo;
  /** Kartentische in den Tavernen, und um wie viel Gold man spielen kann. */
  cardTables: CardTableInfo[];
  cardStakes: number[];
  you: YouState;
  ships: ShipInfo[];
}

/** Die Einstellungen haben sich geändert. */
export interface SettingsMsg {
  type: 'settings';
  settings: GameSettings;
}

/** Antwort auf die Spielleiter-Zahl. */
export interface GmResultMsg {
  type: 'gm';
  ok: boolean;
  text: string;
}

export interface StatsMsg {
  type: 'stats';
  captains: CaptainStats[];
  crew: CrewStats;
}

/** Die Spielstände. available ist false, wenn der Server ohne Speicherdatei läuft. */
export interface SlotListMsg {
  type: 'slots';
  available: boolean;
  slots: SlotInfo[];
}

/**
 * Ein neues Spiel beginnt oder ein Spielstand wurde geladen. Der Client meldet
 * sich danach auf derselben Verbindung noch einmal an.
 */
export interface RestartMsg {
  type: 'restart';
  text: string;
}

/** Beim bösen Piraten hat sich etwas getan. */
export interface BossMsg {
  type: 'boss';
  boss: BossInfo;
}

/** Die Rangliste hat sich geändert. */
export interface RankingMsg {
  type: 'ranking';
  ranking: RankEntry[];
}

/** Bei den gemeinsamen Aufgaben hat sich etwas getan. */
/** Was gerade auf See zu sehen ist, immer vollständig. */
export interface SeaMsg {
  type: 'sea';
  things: SeaThing[];
  weather: WeatherKind | '';
}

export interface QuestsMsg {
  type: 'quests';
  quests: QuestsInfo;
}

/** Bilder für Ereignisse (assets/szenen/<Name>.jpg). */
/**
 * Was ein geretteter Verwandter in der Bucht bewirkt:
 * crew: Plätze für Matrosen. produce: eine Ware alle so viele Sekunden ins Lager.
 * repair: Reparatur in der Bucht mal so viel. storage: Lagerplätze.
 * reload: Kanonen laden um so viel Prozent schneller. speed: Schiff um so viel Prozent schneller.
 */
export const RELATIVE_BONUSES = ['crew', 'produce', 'repair', 'storage', 'reload', 'speed'] as const;
export type RelativeBonus = (typeof RELATIVE_BONUSES)[number];

/** Ein Verwandter, wie ihn der Stammbaum zeigt. Jeder Kapitän hat dieselben Verwandten zu finden. */
export interface RelativeInfo {
  /** Kennung, auch der Name des Bildes in assets/familie/. */
  id: string;
  /** z. B. "Onkel". */
  name: string;
  female: boolean;
  /** z. B. "der Wirt". */
  role: string;
  /** Was er oder sie bewirkt, als fertiger Satzteil: "Platz für 2 Matrosen mehr". */
  benefit: string;
}

/** Gegen wen man beim Entern ficht. */
export const FOE_KINDS = ['merchant', 'pirate', 'patrol', 'galleon', 'boss'] as const;
export type FoeKind = (typeof FOE_KINDS)[number];

/** Figuren für den Fechtkampf, zugleich die Bildnamen in assets/fechten/. */
export const FOE_FIGURES = ['kaufmann', 'pirat', 'offizier', 'blackbeard'] as const;
export type FoeFigure = (typeof FOE_FIGURES)[number];
/** Mit wessen Stimme ein Gegner ruft. Offizier und Admiral sehen gleich aus, klingen aber verschieden. */
export const FOE_VOICES = ['kaufmann', 'rotbart', 'offizier', 'admiral', 'blackbeard'] as const;
export type FoeVoice = (typeof FOE_VOICES)[number];

/** Ein Spruch fürs Spruchbuch: der Spott des Gegners und die Antwort, die sich darauf reimt. */
export interface SayingInfo {
  id: string;
  level: number;
  taunt: string;
  answer: string;
}

export interface FencingInfo {
  /** Entern geht, sobald ein Schiff höchstens noch diesen Teil seines Rumpfs hat. */
  hullShare: number;
  /** So nah (in Pixeln) muss man dafür sein. */
  range: number;
  sayings: SayingInfo[];
  /** Was die Kapitäne selbst gedichtet haben. */
  own: OwnSayingInfo[];
}

/** Ein selbst gedichteter Spruch. */
export interface OwnSayingInfo {
  id: string;
  /** Name des Kapitäns, der ihn gedichtet hat. */
  by: string;
  taunt: string;
  answer: string;
}

/** Wie die letzte Antwort im Fechtkampf ausging. */
export interface DuelRound {
  right: boolean;
  /** Der Spruch stand schon im Spruchbuch: doppelt so stark. */
  known: boolean;
  /** Der Spruch ist gerade neu ins Spruchbuch gekommen. */
  learned: boolean;
  taunt: string;
  /** Was der Kapitän gesagt hat und was sich gereimt hätte. */
  chosen: string;
  answer: string;
}

/** Der Fechtkampf, wie ihn der Kapitän sieht. */
export interface DuelInfo {
  state: 'running' | 'won' | 'lost';
  /** Am Ende: wie es ausgegangen ist. */
  text: string;
  foe: string;
  figure: FoeFigure;
  voice: FoeVoice;
  /** Name des geenterten Schiffs. */
  ship: string;
  /** Um so viele Schritte ist der Gegner zurückgewichen. Negativ: Der Kapitän musste zurück. */
  lead: number;
  /** Bei so vielen Schritten fällt der Gegner ins Wasser, bei -back der Kapitän. */
  steps: number;
  back: number;
  round: number;
  taunt: string;
  /** Wer den Spott gedichtet hat. Leer bei den Sprüchen des Spiels. */
  by: string;
  /** Welche Antwort stimmt, verrät der Server erst danach. */
  answers: string[];
  last: DuelRound | null;
}

export const SCENE_PICTURES = [
  'schatzsuche',
  'verwandte_frau',
  'verwandter_mann',
  'schatzflotte',
  'piratenangriff',
  'blackbeard',
  'sieg',
  // Das Fest der wieder vereinten Familie, mit Kapitänin oder Kapitän in der Mitte.
  'piratenfest_frau',
  'piratenfest_mann',
  // Ein Verwandter wartet am Strand auf Rettung: ein Bild je Verwandtem.
  'gefunden_grossvater',
  'gefunden_grossmutter',
  'gefunden_onkel',
  'gefunden_tante',
  'gefunden_schwester',
  'gefunden_bruder',
  // Eine Schiffbrüchige oder ein Schiffbrüchiger kommt in den Hafen, und der Aufruf zur Wettfahrt.
  // Sonderaufträge: Jemand wurde entführt, und die Befreiung an Deck, ein Bild je Gefangenem.
  'entfuehrt_familie',
  'entfuehrt_nichte',
  'entfuehrt_neffe',
  'entfuehrt_haendler',
  'befreit_grossvater',
  'befreit_grossmutter',
  'befreit_onkel',
  'befreit_tante',
  'befreit_schwester',
  'befreit_bruder',
  'befreit_nichte',
  'befreit_neffe',
  'befreit_haendler',
  'rettung_frau',
  'rettung_mann',
  'wettrennen',
  'kaperbrief_england',
  'kaperbrief_spanien',
  'kaperbrief_frankreich',
  'kaperbrief_holland',
] as const;
export type ScenePicture = (typeof SCENE_PICTURES)[number];

/**
 * Wer zu einer Meldung oder einem Bild etwas ruft: Blackbeard, ein Verwandter (seine Kennung) oder die ganze
 * Familie ("familie"). Der Server zählt mit (turn), damit alle im Raum denselben Satz hören. Die Sätze selbst
 * stehen in client/src/voiceLines.ts. Fehlt einer, bleibt es still.
 */
export interface Say {
  who: string;
  kind: string;
  turn: number;
}

/** Ein großes Bild mit kurzem Text, z. B. "Schatz gefunden". */
export interface SceneMsg {
  type: 'scene';
  picture: ScenePicture;
  title: string;
  text: string;
  say?: Say | undefined;
}

/** Eine Bucht hat einen Besitzer bekommen oder wurde ausgebaut. */
export interface BaysMsg {
  type: 'bays';
  bays: BayInfo[];
  hideouts: HideoutInfo[];
}

/** Auf der Pirateninsel hat sich etwas getan. */
export interface IslandMsg {
  type: 'island';
  island: IslandInfo;
}

/** Gold oder Ladung haben sich geändert. */
export interface YouMsg {
  type: 'you';
  you: YouState;
}

/** Ein Handel, Ausbau oder eine Einzahlung hat nicht geklappt. */
export interface FailedMsg {
  type: 'failed';
  text: string;
}

/** Die Liste aller Schiffe auf See: Spieler und Computerschiffe. */
export interface RosterMsg {
  type: 'roster';
  ships: ShipInfo[];
}

export interface StateMsg {
  type: 'state';
  tick: number;
  /** Richtung, in die der Wind weht, in Bogenmaß (0 = nach Osten, im Uhrzeigersinn). */
  wind: number;
  ships: ShipState[];
  balls: BallState[];
}

/** Die eigene Breitseite wurde abgefeuert und lädt jetzt nach. */
export interface FiredMsg {
  type: 'fired';
  side: 'left' | 'right';
  reloadMs: number;
}

/**
 * Etwas zum Anzeigen: Treffer, Einschlag im Wasser oder an Land, versenktes Schiff,
 * Graben an einem Schatzort.
 * Bei 'sunk' steht in id, welches Schiff es war.
 */
export interface FxMsg {
  type: 'fx';
  kind: 'hit' | 'splash' | 'land' | 'sunk' | 'dig';
  x: number;
  y: number;
  id?: number;
}

/** Ein Kapitän hat ein Signal gegeben. Alle erfahren, wer es war und wo sein Schiff liegt. */
export interface SignalledMsg {
  type: 'signal';
  from: number;
  name: string;
  look: number;
  /** Kapitänin oder Kapitän: Danach richtet sich die Stimme. */
  female: boolean;
  kind: SignalKind;
  x: number;
  y: number;
}

/** Kurze Meldung nur für diesen Spieler, z. B. über Beute. */
export interface ToastMsg {
  type: 'toast';
  text: string;
  say?: Say | undefined;
}

export type ErrorCode = 'name' | 'taken' | 'full' | 'version' | 'replaced';

export interface ErrorMsg {
  type: 'error';
  code: ErrorCode;
  text: string;
}

/** Schwarzer Pirat: So viele sitzen am Tisch. */
export const CARD_SEATS = 4;
/** Von jedem Motiv gibt es zwei Karten, vom Piraten nur eine. */
export const CARD_MOTIFS = ['papagei', 'krake', 'truhe', 'wal', 'kokosnuss', 'anker', 'steuerrad', 'kompass', 'kanone', 'delfin'] as const;
export type Card = (typeof CARD_MOTIFS)[number] | 'pirat';
/** Gäste, die auf freien Stühlen mitspielen. So heißen auch ihre Bilder und Stimmen. */
export const CARD_FIGURES = ['karl', 'rieke', 'smutje', 'viola'] as const;
export type CardGuest = (typeof CARD_FIGURES)[number];
export type CardFace = 'ruhig' | 'grinst' | 'bangt';

/** Ein Tisch, an dem jemand sitzt. Das wissen alle. */
export interface CardTableInfo {
  portId: string;
  stake: number;
  playing: boolean;
  names: string[];
  /** Nummern der Kapitäne, denen ein Platz gehört, auch wenn sie gerade aufgestanden sind. */
  players: number[];
}

export interface CardSeat {
  name: string;
  figure: CardGuest | 'kapitaen' | 'kapitaenin';
  look: number;
  guest: boolean;
  /** So viele Karten hat er noch. */
  cards: number;
  /** Als Wievielter er fertig war. 0: Er spielt noch. */
  place: number;
  face: CardFace;
  /** Diese Karte schaut ein Stück heraus. -1: keine. */
  raised: number;
  /** Er hat die letzte Runde verloren und trägt einen Bart aus Ruß. */
  soot: boolean;
  /** Er ist aufgestanden, ein Freund spielt für ihn zu Ende. */
  away: boolean;
}

/** Der Kartentisch aus der Sicht eines Kapitäns. Fremde Karten stehen nie darin. */
export interface CardTable {
  portId: string;
  stake: number;
  phase: 'waiting' | 'playing' | 'over';
  /** Darf er den Einsatz ändern? */
  host: boolean;
  me: number;
  hand: Card[];
  seats: CardSeat[];
  turn: number;
  /** Wer zieht, und bei wem. -1, wenn keine Runde läuft. */
  drawer: number;
  from: number;
  choosing: boolean;
  /** Über dieser Karte schwebt gerade die Hand. -1: über keiner. */
  hover: number;
  /** Was zuletzt gezogen wurde. card ist null, wenn es ihn nichts angeht. */
  drawn: { to: number; from: number; index: number; card: Card | null; pair: Card | null } | null;
  winner: number;
  loser: number;
  /** So viel Gold hat der Verlierer dem Gewinner gezahlt. */
  paid: number;
}

/** Der Tisch, an dem man sitzt. null: Man ist aufgestanden. */
export interface CardTableMsg {
  type: 'cardTable';
  table: CardTable | null;
}

export interface CardTablesMsg {
  type: 'cardTables';
  tables: CardTableInfo[];
}

/** Der Stand des Rätsels am Schatzort, nach jeder Eingabe vollständig. */
export interface PuzzleStateMsg {
  type: 'puzzle';
  puzzle: PuzzleInfo;
}

/** Der eigene Fechtkampf: neue Runde oder Ausgang. */
export interface DuelMsg {
  type: 'duel';
  duel: DuelInfo;
}

/** Die selbst gedichteten Sprüche haben sich geändert. */
export interface SayingsMsg {
  type: 'sayings';
  own: OwnSayingInfo[];
}

export type ServerMsg =
  | WelcomeMsg
  | RosterMsg
  | StateMsg
  | YouMsg
  | FailedMsg
  | BaysMsg
  | IslandMsg
  | QuestsMsg
  | SeaMsg
  | BossMsg
  | RankingMsg
  | SceneMsg
  | DuelMsg
  | PuzzleStateMsg
  | CardTableMsg
  | CardTablesMsg
  | SayingsMsg
  | FiredMsg
  | FxMsg
  | ToastMsg
  | SignalledMsg
  | SettingsMsg
  | GmResultMsg
  | StatsMsg
  | SlotListMsg
  | RestartMsg
  | ErrorMsg;

// ---------------------------------------------------------------------------
// Prüfung
// ---------------------------------------------------------------------------

/**
 * Macht aus einer Eingabe einen Spruch: ohne Steuerzeichen, mit einem Zeichen am Ende.
 * null, wenn er zu kurz oder zu lang ist oder gar kein Wort enthält.
 */
export function cleanSaying(raw: unknown): string | null {
  const text = sanitizeName(raw, 200);
  if (text === null || !/\p{L}{2}/u.test(text)) return null;
  const whole = /[!?.…]$/.test(text) ? text : `${text}!`;
  const length = Array.from(whole).length;
  return length < SAYING_MIN_LENGTH || length > SAYING_MAX_LENGTH ? null : whole;
}

/**
 * Bringt einen Namen in Form: Steuerzeichen raus, Leerzeichen zusammenfassen,
 * Länge begrenzen. Gibt null zurück, wenn nichts Brauchbares übrig bleibt.
 */
export function sanitizeName(raw: unknown, maxLength = NAME_MAX_LENGTH): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\p{C}\p{Z}]+/gu, ' ')
    .trim();
  const short = Array.from(cleaned).slice(0, maxLength).join('').trim();
  return short.length > 0 ? short : null;
}

/** Liegt ein Wert im erlaubten Bereich eines Reglers und auf einer seiner Stufen? */
export function isSettingValue(key: SettingKey, value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const range = SETTING_RANGES[key];
  if (value < range.min || value > range.max) return false;
  const steps = (value - range.min) / range.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

/** Zwei Namen gelten als gleich, wenn sie sich nur in Groß-/Kleinschreibung unterscheiden. */
export function nameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase();
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_TRADE_AMOUNT;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Prüft eine Nachricht vom Client. Alles, was nicht exakt passt, wird
 * verworfen (Rückgabe null). Der Name wird dabei bereits bereinigt.
 */
export function parseClientMsg(raw: string): ClientMsg | null {
  if (typeof raw !== 'string' || raw.length > MAX_CLIENT_MESSAGE_LENGTH) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isPlainObject(data)) return null;

  if (data.type === 'input') {
    const { rudder, sails } = data;
    if (rudder !== -1 && rudder !== 0 && rudder !== 1) return null;
    if (sails !== 0 && sails !== 1 && sails !== 2) return null;
    return { type: 'input', rudder, sails };
  }

  if (data.type === 'fire') {
    const { side } = data;
    if (side !== 'left' && side !== 'right' && side !== 'both') return null;
    return { type: 'fire', side };
  }

  if (data.type === 'upgrade' || data.type === 'build' || data.type === 'buyShip') {
    const { id } = data;
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null;
    return { type: data.type, id };
  }

  if (data.type === 'buyPiece' || data.type === 'dig' || data.type === 'buyLetter' || data.type === 'pardon' || data.type === 'news' || data.type === 'claim' || data.type === 'board' || data.type === 'giveUp') {
    return { type: data.type };
  }

  if (data.type === 'puzzle') {
    const whole = (value: unknown, least: number, most: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most;
    const { action } = data;
    if (action === 'hint' || action === 'leave') return { type: 'puzzle', action };
    if (action === 'dig') return whole(data.cell, 0, 999) ? { type: 'puzzle', action, cell: data.cell } : null;
    if (action === 'step') return whole(data.dir, 0, 3) ? { type: 'puzzle', action, dir: data.dir } : null;
    if (action === 'pick') return whole(data.angle, -90, 90) && whole(data.ms, 0, 3_600_000) ? { type: 'puzzle', action, angle: data.angle, ms: data.ms } : null;
    return null;
  }

  if (data.type === 'cards') {
    const { action, stake, index } = data;
    if (action === 'start' || action === 'shuffle' || action === 'leave') return { type: 'cards', action };
    if (action === 'sit' || action === 'stake') return typeof stake === 'number' && Number.isInteger(stake) && stake >= 0 && stake <= 1000 ? { type: 'cards', action, stake } : null;
    if (action !== 'hover' && action !== 'draw' && action !== 'raise') return null;
    const least = action === 'hover' ? -1 : 0;
    return typeof index === 'number' && Number.isInteger(index) && index >= least && index < 30 ? { type: 'cards', action, index } : null;
  }

  if (data.type === 'addSaying') {
    const taunt = cleanSaying(data.taunt);
    const answer = cleanSaying(data.answer);
    return taunt === null || answer === null ? null : { type: 'addSaying', taunt, answer };
  }

  if (data.type === 'removeSaying') {
    const { id } = data;
    return typeof id === 'string' && OWN_SAYING_ID.test(id) ? { type: 'removeSaying', id } : null;
  }

  if (data.type === 'answer') {
    const { round, choice } = data;
    if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > 10_000) return null;
    if (typeof choice !== 'number' || !Number.isInteger(choice) || choice < 0 || choice > 5) return null;
    return { type: 'answer', round, choice };
  }

  if (data.type === 'stats' || data.type === 'slots' || data.type === 'gmOff') return { type: data.type };

  if (data.type === 'signal') {
    const kind = SIGNALS.find((one) => one === data.kind);
    return kind ? { type: 'signal', kind } : null;
  }

  if (data.type === 'rescue') {
    if (data.action === 'cancel') return { type: 'rescue', action: 'cancel' };
    const source = RESCUE_SOURCES.find((one) => one === data.source);
    return data.action === 'take' && source ? { type: 'rescue', action: 'take', source } : null;
  }

  if (data.type === 'race') return { type: 'race' };
  if (data.type === 'relief' || data.type === 'market') return isAmount(data.amount) ? { type: data.type, amount: data.amount } : null;
  if (data.type === 'contract') {
    if (data.action === 'cancel') return { type: 'contract', action: 'cancel', index: 0 };
    const index = data.index;
    return data.action === 'take' && typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < 10 ? { type: 'contract', action: 'take', index } : null;
  }

  if (data.type === 'style') {
    const flag = parseFlag(data.flag);
    const { ship, look } = data;
    if (!flag || typeof ship !== 'string' || ship.length > 200) return null;
    if (typeof look !== 'number' || !Number.isInteger(look) || look < 0 || look >= PLAYER_LOOKS) return null;
    return { type: 'style', ship: sanitizeName(ship, SHIP_NAME_MAX_LENGTH) ?? '', look, flag: flagCode(flag) };
  }

  if (data.type === 'captain') return typeof data.female === 'boolean' ? { type: 'captain', female: data.female } : null;

  if (data.type === 'gm') {
    const { pin } = data;
    if (typeof pin !== 'string' || !/^[0-9]{4}$/.test(pin)) return null;
    return { type: 'gm', pin };
  }

  if (data.type === 'setting') {
    const { key, value } = data;
    if (key === 'level') {
      if (!DIFFICULTIES.some((level) => level === value)) return null;
      return { type: 'setting', key, value: value as Difficulty };
    }
    if (key === 'pvp' || key === 'boss') {
      if (typeof value !== 'boolean') return null;
      return { type: 'setting', key, value };
    }
    const known = SETTING_KEYS.find((one) => one === key);
    if (!known || !isSettingValue(known, value)) return null;
    return { type: 'setting', key: known, value };
  }

  if (data.type === 'gentle') {
    const { id, on } = data;
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1 || id > 1_000_000) return null;
    if (typeof on !== 'boolean') return null;
    return { type: 'gentle', id, on };
  }

  if (data.type === 'newGame') {
    const { mode, startGold, startShip, campaign } = data;
    if (mode !== 'fresh' && mode !== 'campaign') return null;
    if (typeof startGold !== 'number' || !Number.isInteger(startGold) || startGold < 0 || startGold > 1_000_000) return null;
    if (typeof startShip !== 'string' || !ID_PATTERN.test(startShip)) return null;
    const length = CAMPAIGNS.find((one) => one === campaign);
    if (!length) return null;
    return { type: 'newGame', mode, startGold, startShip, campaign: length };
  }

  if (data.type === 'saveSlot') {
    const name = sanitizeName(data.name, SLOT_NAME_MAX_LENGTH);
    if (name === null) return null;
    return { type: 'saveSlot', name };
  }

  if (data.type === 'loadSlot' || data.type === 'deleteSlot') {
    const { id } = data;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) return null;
    return { type: data.type, id };
  }

  if (data.type === 'sellPiece' || data.type === 'givePiece') {
    const { piece, to } = data;
    if (typeof piece !== 'number' || !Number.isInteger(piece) || piece < 0 || piece >= MAP_PIECES) return null;
    if (data.type === 'sellPiece') return { type: 'sellPiece', piece };
    if (typeof to !== 'number' || !Number.isInteger(to) || to < 1 || to > 1_000_000) return null;
    return { type: 'givePiece', piece, to };
  }

  if (data.type === 'hire') {
    if (!isAmount(data.amount)) return null;
    return { type: 'hire', amount: data.amount };
  }

  if (data.type === 'store') {
    const { good, action, amount } = data;
    if (typeof good !== 'string' || !ID_PATTERN.test(good)) return null;
    if (action !== 'in' && action !== 'out') return null;
    if (!isAmount(amount)) return null;
    return { type: 'store', good, action, amount };
  }

  if (data.type === 'donate') {
    const { what, amount } = data;
    if (typeof what !== 'string' || !ID_PATTERN.test(what)) return null;
    // Gold darf in größeren Beträgen eingezahlt werden als Waren.
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > 100_000) return null;
    return { type: 'donate', what, amount };
  }

  if (data.type === 'trade') {
    const { port, good, action, amount } = data;
    if (typeof port !== 'string' || !ID_PATTERN.test(port)) return null;
    if (typeof good !== 'string' || !ID_PATTERN.test(good)) return null;
    if (action !== 'buy' && action !== 'sell') return null;
    if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > MAX_TRADE_AMOUNT) {
      return null;
    }
    return { type: 'trade', port, good, action, amount };
  }

  if (data.type === 'join') {
    const { protocol, token } = data;
    if (typeof protocol !== 'number' || !Number.isInteger(protocol)) return null;
    const name = sanitizeName(data.name);
    if (name === null) return null;
    if (token !== undefined && (typeof token !== 'string' || !/^[0-9a-f]{32}$/.test(token))) {
      return null;
    }
    return token === undefined
      ? { type: 'join', protocol, name }
      : { type: 'join', protocol, name, token };
  }

  return null;
}
