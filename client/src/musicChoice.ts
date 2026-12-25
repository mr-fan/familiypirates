// Welche Musik gerade passt. Eine reine Rechnung ohne Browser, damit sie sich testen lässt.

import type { BossInfo, MusicOccasion } from '../../shared/protocol.ts';

export interface MusicSituation {
  /** Was der böse Pirat gerade tut. */
  boss: BossInfo['state'];
  /** true, wenn das eigene Schiff vor Kurzem geschossen hat oder getroffen wurde. */
  fighting: boolean;
  /** Wo der Kapitän an Land ist: im Hafen, in der Taverne, in der eigenen Bucht oder gar nicht. */
  ashore: 'port' | 'tavern' | 'bay' | null;
}

/**
 * Das Dringendste gewinnt: Überfall vor Kampf, Kampf vor Landgang, sonst die See.
 * Wer an Land ist, hört die Musik des Ortes, auch wenn draußen der böse Pirat unterwegs ist.
 * Beschießt er aber gerade sein Ziel, hören es alle.
 */
export function chooseOccasion(situation: MusicSituation): MusicOccasion {
  if (situation.boss === 'raiding') return 'raid';
  if (situation.fighting) return 'battle';
  if (situation.ashore) return situation.ashore;
  if (situation.boss === 'sailing') return 'boss';
  return 'sea';
}
