// Nachrichten zwischen Client und Server.
// Diese Datei wird von beiden Seiten benutzt und darf deshalb weder
// Browser- noch Node-Funktionen verwenden.

/** Wird erhöht, sobald sich das Nachrichtenformat ändert. */
export const PROTOCOL_VERSION = 1;

export const NAME_MAX_LENGTH = 16;
/** Längste Nachricht, die der Server von einem Client annimmt (Zeichen). */
export const MAX_CLIENT_MESSAGE_LENGTH = 512;
/** Anzahl der Segelstellungen: 0 = eingeholt, 1 = halb, 2 = voll. */
export const SAIL_LEVELS = 3;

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

export type ClientMsg = JoinMsg | InputMsg;

// ---------------------------------------------------------------------------
// Server -> Client
// ---------------------------------------------------------------------------

export interface IslandInfo {
  name: string;
  /** Linke obere Ecke in Kacheln. */
  x: number;
  y: number;
  /** '#' = Land, alles andere = Wasser. */
  rows: string[];
}

export interface WorldInfo {
  tileSize: number;
  /** Breite und Höhe in Kacheln. */
  width: number;
  height: number;
  islands: IslandInfo[];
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
  players: PlayerInfo[];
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

export type ServerMsg = WelcomeMsg | PlayersMsg | StateMsg | ErrorMsg;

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
