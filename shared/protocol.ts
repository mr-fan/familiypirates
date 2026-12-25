// Nachrichten zwischen Client und Server.
// Diese Datei wird von beiden Seiten benutzt und darf deshalb weder
// Browser- noch Node-Funktionen verwenden.

/** Wird erhöht, sobald sich das Nachrichtenformat ändert. */
export const PROTOCOL_VERSION = 8;

export const NAME_MAX_LENGTH = 16;
/** Längste Nachricht, die der Server von einem Client annimmt (Zeichen). */
export const MAX_CLIENT_MESSAGE_LENGTH = 512;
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

/** Am Schatzort graben. Geht nur mit der ganzen Karte. */
export interface DigMsg {
  type: 'dig';
}

/** Beim Gouverneur dieses Hafens einen Kaperbrief kaufen. */
export interface BuyLetterMsg {
  type: 'buyLetter';
}

/** Sich beim Gouverneur dieses Hafens gegen Gold begnadigen lassen. */
export interface PardonMsg {
  type: 'pardon';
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
  | BuyLetterMsg
  | PardonMsg;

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
  /** Kennung und zugleich Bildname im Atlas "objekte", z. B. "schaedelfels". */
  id: string;
  name: string;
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
  /** fortress = Er kommt erst, wenn die Festung der Pirateninsel steht. */
  waitsFor: 'fortress' | null;
}

/** Ein Platz in der Rangliste. */
export interface RankEntry {
  id: number;
  name: string;
  look: number;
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
  /** Ausbaustufen, die man von See aus sieht. */
  haupthaus: number;
  steg: number;
  tuerme: number;
  mauer: number;
  /** true, solange die Bucht nach einem Überfall in Trümmern liegt. */
  ruins: boolean;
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

/** Die gemeinsamen Aufgaben: Schatzkarte, gesuchte Ware, Schatzflotte, Gerüchte. */
export interface QuestsInfo {
  /** Die laufende Suche. null in der Pause zwischen zwei Suchen. */
  hunt: { id: number; kind: HuntKind; pieces: PieceInfo[] } | null;
  /** Preis für ein Kartenteil in der Taverne (kaufen und verkaufen). */
  piecePrice: number;
  pieceSellPrice: number;
  /** So nah (in Pixeln) müssen zwei Schiffe sein, um ein Kartenteil zu übergeben. */
  giveRange: number;
  /** So nah muss ein Schiff am Schatzort liegen, um zu graben. */
  digRange: number;
  /** Eine Ware, die ein Hafen gerade dringend sucht, mit den Preisen, die dort jetzt gelten. */
  demand: { portId: string; goodId: string; buy: number; sell: number } | null;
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
  target: { x: number; y: number; name: string } | null;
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
}

/** Wer ein Schiff steuert. */
export type ShipKind = 'player' | 'merchant' | 'pirate' | 'patrol';

/** Was sich an einem Schiff selten ändert. Kommt in der Schiffsliste. */
export interface ShipInfo {
  id: number;
  name: string;
  kind: ShipKind;
  /** Farbe des Schiffs bei Spielern, vom Server vergeben. */
  look: number;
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
  island: IslandInfo | null;
  quests: QuestsInfo;
  diplomacy: DiplomacyInfo;
  boss: BossInfo;
  ranking: RankEntry[];
  /** Musik, die der Server unter /musik/<Datei> ausliefert. */
  music: MusicList;
  you: YouState;
  ships: ShipInfo[];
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
export interface QuestsMsg {
  type: 'quests';
  quests: QuestsInfo;
}

/** Bilder für Ereignisse (assets/szenen/<Name>.jpg). */
export const SCENE_PICTURES = [
  'schatzsuche',
  'verwandte_frau',
  'verwandter_mann',
  'schatzflotte',
  'piratenangriff',
  'blackbeard',
  'sieg',
  'kaperbrief_england',
  'kaperbrief_spanien',
  'kaperbrief_frankreich',
  'kaperbrief_holland',
] as const;
export type ScenePicture = (typeof SCENE_PICTURES)[number];

/** Ein großes Bild mit kurzem Text, z. B. "Schatz gefunden". */
export interface SceneMsg {
  type: 'scene';
  picture: ScenePicture;
  title: string;
  text: string;
}

/** Eine Bucht hat einen Besitzer bekommen oder wurde ausgebaut. */
export interface BaysMsg {
  type: 'bays';
  bays: BayInfo[];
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

/** Kurze Meldung nur für diesen Spieler, z. B. über Beute. */
export interface ToastMsg {
  type: 'toast';
  text: string;
}

export type ErrorCode = 'name' | 'taken' | 'full' | 'version' | 'replaced';

export interface ErrorMsg {
  type: 'error';
  code: ErrorCode;
  text: string;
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
  | BossMsg
  | RankingMsg
  | SceneMsg
  | FiredMsg
  | FxMsg
  | ToastMsg
  | ErrorMsg;

// ---------------------------------------------------------------------------
// Prüfung
// ---------------------------------------------------------------------------

/**
 * Bringt einen Namen in Form: Steuerzeichen raus, Leerzeichen zusammenfassen,
 * Länge begrenzen. Gibt null zurück, wenn nichts Brauchbares übrig bleibt.
 */
export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\p{C}\p{Z}]+/gu, ' ')
    .trim();
  const short = Array.from(cleaned).slice(0, NAME_MAX_LENGTH).join('').trim();
  return short.length > 0 ? short : null;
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

  if (data.type === 'buyPiece' || data.type === 'dig' || data.type === 'buyLetter' || data.type === 'pardon') {
    return { type: data.type };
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
