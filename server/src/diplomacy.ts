// Ansehen bei den Nationen und Kaperbriefe.
// Wer Schiffe einer Nation versenkt, verliert dort Ansehen. Ist es im Minus,
// greifen ihre Patrouillen sofort an. Ein Kaperbrief macht aus einem Piraten
// einen Kaperfahrer: Die Nation zahlt Prisengeld für versenkte Feinde.

import { NATIONS, type DiplomacyInfo, type Nation, type ScenePicture } from '../../shared/protocol.ts';
import type { Config, DiplomacyConfig } from './config.ts';
import type { Game, Player } from './game.ts';
import type { Npc } from './npc.ts';

export const REPUTATION_MIN = -100;
export const REPUTATION_MAX = 100;

/** Warum es mit Kaperbrief oder Begnadigung nicht geklappt hat. */
export type DiplomacyProblem = 'offline' | 'noGovernor' | 'reputation' | 'hasLetter' | 'enemyLetter' | 'gold' | 'notNeeded';

export type DiplomacyResult = { ok: true } | { ok: false; problem: DiplomacyProblem };

export function emptyReputation(): Record<Nation, number> {
  return { england: 0, spanien: 0, frankreich: 0, holland: 0 };
}

export class Diplomacy {
  readonly info: DiplomacyInfo;
  private readonly game: Game;
  private readonly config: DiplomacyConfig;

  constructor(game: Game, config: Config) {
    this.game = game;
    this.config = config.diplomacy;
    this.info = {
      nations: NATIONS.map((id) => ({ id, name: this.config.nations[id].name, enemies: [...this.config.nations[id].enemies] })),
      letterPrice: this.config.letterPrice,
      pardonGoldPerPoint: this.config.pardonGoldPerPoint,
      bounty: this.config.bounty,
      allyAt: this.config.allyAt,
    };
  }

  nameOf(nation: Nation): string {
    return this.config.nations[nation].name;
  }

  /** Greifen die Patrouillen dieser Nation den Kapitän sofort an? */
  hostile(nation: Nation, playerId: number): boolean {
    const player = this.game.getPlayer(playerId);
    return player !== undefined && player.reputation[nation] < 0;
  }

  /** Verbündeter einer Nation ist, wer ihren Kaperbrief hat oder bei ihr hoch genug angesehen ist. */
  allied(nation: Nation, playerId: number): boolean {
    const player = this.game.getPlayer(playerId);
    return player !== undefined && (player.letters.includes(nation) || player.reputation[nation] >= this.config.allyAt);
  }

  /**
   * Setzt eine Patrouille dieser Nation dem Angreifer nach, wenn sie den Angriff
   * auf ein Schiff sieht? Eigene Schiffe und die ihrer Verbündeten schützt sie
   * immer. Bei Schiffen ihrer Feinde sieht sie weg, wenn der Angreifer ihr
   * Verbündeter ist: Das ist Kaperei im Dienst der Nation.
   */
  defends(patrol: Nation | '', victim: Nation | '', attackerId: number): boolean {
    if (patrol === '' || victim === '') return true;
    if (!this.config.nations[patrol].enemies.includes(victim)) return true;
    return !this.allied(patrol, attackerId);
  }

  /** Ändert das Ansehen und zieht Kaperbriefe ein, wenn es beim Aussteller ins Minus fällt. */
  change(player: Player, nation: Nation, amount: number): void {
    if (amount === 0) return;
    const before = player.reputation[nation];
    const after = Math.max(REPUTATION_MIN, Math.min(REPUTATION_MAX, before + amount));
    if (after === before) return;
    player.reputation[nation] = after;
    const game = this.game;
    game.dirty = true;
    game.emit({ type: 'you', playerId: player.id });
    const name = this.nameOf(nation);
    if (before >= 0 && after < 0) {
      game.emit({ type: 'toast', playerId: player.id, text: `Dein Ansehen in ${name} ist im Minus. Die Patrouillen von ${name} greifen dich jetzt sofort an!` });
      if (player.letters.includes(nation)) {
        player.letters = player.letters.filter((letter) => letter !== nation);
        game.emit({ type: 'toast', playerId: player.id, text: `${name} hat deinen Kaperbrief für ungültig erklärt.` });
      }
    } else if (before < 0 && after >= 0) {
      game.emit({ type: 'toast', playerId: player.id, text: `${name} hat dir vergeben. Die Patrouillen lassen dich wieder in Ruhe.` });
    }
    // Verbündeter wird man auch ohne Kaperbrief, wenn das Ansehen hoch genug ist.
    const allyAt = this.config.allyAt;
    const enemies = this.config.nations[nation].enemies.map((enemy) => this.nameOf(enemy)).join(' und ');
    if (before < allyAt && after >= allyAt && !player.letters.includes(nation)) {
      game.emit({ type: 'toast', playerId: player.id, text: `Du bist jetzt ein Verbündeter von ${name}. Seine Patrouillen sehen weg, wenn du Schiffe aus ${enemies} angreifst.` });
    } else if (before >= allyAt && after < allyAt && !player.letters.includes(nation)) {
      game.emit({ type: 'toast', playerId: player.id, text: `Du bist kein Verbündeter von ${name} mehr.` });
    }
  }

  /** Ein Computerschiff ist versenkt: Das ändert das Ansehen aller, die getroffen haben. */
  onNpcSunk(npc: Npc, sharers: Player[]): void {
    const config = this.config;
    const game = this.game;
    for (const player of sharers) {
      if (npc.kind === 'pirate') {
        // Wer Piraten jagt, ist überall gern gesehen.
        const gain = npc.fleet?.group === 'boss' && npc.fleet.role === 'leader' ? config.sinkBoss : config.sinkPirate;
        const before = NATIONS.map((nation) => player.reputation[nation]);
        for (const nation of NATIONS) this.change(player, nation, gain);
        // Damit man es merkt: Piratenjäger sind überall gern gesehen.
        if (gain > 0 && NATIONS.some((nation, index) => player.reputation[nation] !== before[index])) {
          game.emit({ type: 'toast', playerId: player.id, text: `Ein Pirat weniger: Dein Ansehen steigt bei allen Nationen um ${gain}.` });
        }
        continue;
      }
      const victim = npc.nation;
      if (victim === '') continue;
      // Erst das Prisengeld: Der Kaperbrief gilt, solange das Schiff sank.
      const issuers = player.letters.filter((letter) => config.nations[letter].enemies.includes(victim));
      for (const issuer of issuers) {
        player.gold += config.bounty;
        game.emit({ type: 'toast', playerId: player.id, text: `Prisengeld von ${this.nameOf(issuer)}: ${config.bounty} Gold für ein versenktes Schiff seiner Feinde.` });
        this.change(player, issuer, config.privateer);
      }
      const loss = npc.kind === 'patrol' ? config.sinkPatrol : npc.fleet?.role === 'leader' ? config.sinkGalleon : config.sinkMerchant;
      this.change(player, victim, loss);
      game.emit({ type: 'you', playerId: player.id });
    }
  }

  /** Der böse Pirat ist versenkt, bevor er diesen Hafen plündern konnte: Die Nation dankt es allen, die geholfen haben. */
  onPortDefended(players: Player[], nation: Nation): void {
    for (const player of players) this.change(player, nation, this.config.defendPort);
  }

  /** Wer eine gesuchte Ware liefert, macht sich bei der Nation des Hafens beliebt. */
  onDelivery(player: Player, nation: Nation, units: number): void {
    this.change(player, nation, Math.max(1, Math.floor(units / this.config.unitsPerPoint)));
  }

  /** Was eine Begnadigung bei dieser Nation gerade kostet. 0 = nicht nötig. */
  pardonPrice(player: Player, nation: Nation): number {
    return Math.ceil(Math.max(0, -player.reputation[nation]) * this.config.pardonGoldPerPoint);
  }

  /** Die Nation, die im Hafen, in dem der Kapitän liegt, Kaperbriefe ausstellt und begnadigt. */
  private nationHere(player: Player): Nation | null {
    const port = this.game.economy.portAt(player);
    return port && (port.governor || port.letters) ? port.flag : null;
  }

  buyLetter(player: Player): DiplomacyResult {
    if (!player.online || player.sunkFor > 0) return { ok: false, problem: 'offline' };
    const port = this.game.economy.portAt(player);
    if (!port || !port.letters) return { ok: false, problem: 'noGovernor' };
    const nation = port.flag;
    if (player.letters.includes(nation)) return { ok: false, problem: 'hasLetter' };
    if (player.reputation[nation] < 0) return { ok: false, problem: 'reputation' };
    // Wer schon für den Feind fährt, bekommt keinen Brief.
    if (player.letters.some((letter) => this.config.nations[nation].enemies.includes(letter))) return { ok: false, problem: 'enemyLetter' };
    if (player.gold < this.config.letterPrice) return { ok: false, problem: 'gold' };
    player.gold -= this.config.letterPrice;
    player.letters = [...player.letters, nation];
    const game = this.game;
    game.dirty = true;
    game.emit({ type: 'you', playerId: player.id });
    const enemies = this.config.nations[nation].enemies.map((enemy) => this.nameOf(enemy));
    const picture: ScenePicture = `kaperbrief_${nation}`;
    game.emit({
      type: 'scene',
      playerId: player.id,
      picture,
      title: `Kaperbrief von ${this.nameOf(nation)}`,
      text:
        `Du fährst jetzt im Auftrag von ${this.nameOf(nation)}. Für jedes versenkte Schiff seiner Feinde ` +
        `(${enemies.join(' und ')}) gibt es ${this.config.bounty} Gold Prisengeld und mehr Ansehen. ` +
        `Die Patrouillen von ${this.nameOf(nation)} sehen dabei weg. ` +
        `Greifst du aber Schiffe von ${this.nameOf(nation)} an, jagen sie dich, und bald ist der Brief wieder weg.`,
    });
    return { ok: true };
  }

  pardon(player: Player): DiplomacyResult {
    if (!player.online || player.sunkFor > 0) return { ok: false, problem: 'offline' };
    const nation = this.nationHere(player);
    if (!nation) return { ok: false, problem: 'noGovernor' };
    const price = this.pardonPrice(player, nation);
    if (price < 1) return { ok: false, problem: 'notNeeded' };
    if (player.gold < price) return { ok: false, problem: 'gold' };
    player.gold -= price;
    this.change(player, nation, -player.reputation[nation]);
    this.game.emit({ type: 'you', playerId: player.id });
    return { ok: true };
  }

  /** Bringt gespeichertes Ansehen in Form. Fehlendes wird 0. */
  cleanReputation(raw: unknown): Record<Nation, number> {
    const result = emptyReputation();
    if (typeof raw !== 'object' || raw === null) return result;
    for (const nation of NATIONS) {
      const value = Object.hasOwn(raw, nation) ? (raw as Record<string, unknown>)[nation] : 0;
      if (typeof value === 'number' && Number.isFinite(value)) {
        result[nation] = Math.max(REPUTATION_MIN, Math.min(REPUTATION_MAX, Math.round(value)));
      }
    }
    return result;
  }

  /** Gespeicherte Kaperbriefe: nur gültige Nationen, keine doppelt, keiner bei Ansehen im Minus. */
  cleanLetters(raw: unknown, reputation: Record<Nation, number>): Nation[] {
    if (!Array.isArray(raw)) return [];
    return NATIONS.filter((nation) => raw.includes(nation) && reputation[nation] >= 0);
  }
}
