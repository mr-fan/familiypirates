// Nachrichten zwischen Client und Server.
// Diese Datei wird von beiden Seiten benutzt und darf deshalb weder
// Browser- noch Node-Funktionen verwenden.

/** Wird erhöht, sobald sich das Nachrichtenformat ändert. */
export const PROTOCOL_VERSION = 2;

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

export type ClientMsg = JoinMsg | InputMsg | TradeMsg;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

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
  labels: LabelInfo[];
}

export interface GoodInfo {
  id: string;
  name: string;
}

export interface PortPrice {
  /** So viel Gold zahlt der Spieler für eine Einheit. */
  buy: number;
  /** So viel Gold bekommt der Spieler für eine Einheit. */
  sell: number;
}

export interface PortInfo {
  id: string;
  name: string;
  /** Wem der Hafen um 1700 gehört, z. B. "Spanien". */
  nation: string;
  /** Ein Satz Geschichte zum Hafen. */
  info: string;
  /** Linke obere Ecke der Festung (2 x 2 Kacheln) in Kacheln. */
  fort: { x: number; y: number };
  /** Mitte des Hafenbeckens in Pixeln. Nur hier in der Nähe kann man handeln. */
  dock: { x: number; y: number };
  /** Preise je Ware. Fehlt eine Ware, wird sie hier nicht gehandelt. */
  prices: Record<string, PortPrice>;
}

/** Was nur der Spieler selbst über sein Schiff erfährt. */
export interface YouState {
  gold: number;
  /** Menge je Ware im Laderaum. */
  cargo: Record<string, number>;
  /** Platz im Laderaum in Einheiten. */
  capacity: number;
}

export interface PlayerInfo {
  id: number;
  name: string;
  /** Aussehen des Schiffs (Farbe), vom Server vergeben. */
  look: number;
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
  you: YouState;
  players: PlayerInfo[];
}

/** Gold oder Ladung haben sich geändert. */
export interface YouMsg {
  type: 'you';
  you: YouState;
}

/** Ein Handel hat nicht geklappt. */
export interface TradeFailedMsg {
  type: 'tradeFailed';
  text: string;
}

export interface PlayersMsg {
  type: 'players';
  players: PlayerInfo[];
}

export interface StateMsg {
  type: 'state';
  tick: number;
  ships: ShipState[];
}

export type ErrorCode = 'name' | 'taken' | 'full' | 'version' | 'replaced';

export interface ErrorMsg {
  type: 'error';
  code: ErrorCode;
  text: string;
}

export type ServerMsg = WelcomeMsg | PlayersMsg | StateMsg | YouMsg | TradeFailedMsg | ErrorMsg;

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
