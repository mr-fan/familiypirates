// Was sich im Einstellungsmenü für das ganze Spiel wählen lässt:
// Schwierigkeit, Schalter, Schonmodus und die Startbedingungen.
// Die Vorgaben stehen in data/settings.json und data/game.json.

import {
  CAMPAIGNS,
  DIFFICULTIES,
  SETTING_KEYS,
  isSettingValue,
  type GameSettings,
  type SettingsOptions,
} from '../../shared/protocol.ts';
import type { Config } from './config.ts';

/** So viele Kampagnen zählt das Spiel höchstens mit. */
const MAX_ROUND = 99;

/** Die Einstellungen eines frischen Spiels: Stufe "mittel", alles wie in den Dateien. */
export function defaultSettings(config: Config): GameSettings {
  return {
    level: 'mittel',
    ...config.settings.levels.mittel.values,
    pvp: config.game.pvp,
    boss: true,
    gentle: [],
    startGold: config.game.startGold,
    startShip: config.game.startShip,
    campaign: 'mittel',
    round: 1,
  };
}

/** Welche Stufe zu den Reglern passt. 'eigen', wenn keine genau passt. */
export function levelOf(settings: GameSettings, config: Config): GameSettings['level'] {
  for (const id of DIFFICULTIES) {
    const values = config.settings.levels[id].values;
    if (SETTING_KEYS.every((key) => values[key] === settings[key])) return id;
  }
  return 'eigen';
}

/**
 * Übernimmt Einstellungen aus einem Spielstand oder für ein neues Spiel.
 * Was fehlt oder nicht passt, bekommt den Vorgabewert.
 */
export function cleanSettings(raw: unknown, config: Config): GameSettings {
  const settings = defaultSettings(config);
  if (typeof raw !== 'object' || raw === null) return settings;
  const data = raw as Record<string, unknown>;
  // Kam ein Regler erst nach diesem Spielstand dazu, gilt der Wert der Stufe, die dort gewählt war.
  const level = DIFFICULTIES.find((one) => one === data.level);
  for (const key of SETTING_KEYS) {
    const value = data[key];
    if (isSettingValue(key, value)) settings[key] = value;
    else if (value === undefined && level) settings[key] = config.settings.levels[level].values[key];
  }
  if (typeof data.pvp === 'boolean') settings.pvp = data.pvp;
  if (typeof data.boss === 'boolean') settings.boss = data.boss;
  if (Array.isArray(data.gentle)) {
    const ids = data.gentle.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id >= 1);
    settings.gentle = [...new Set(ids)].slice(0, 64);
  }
  if (typeof data.startGold === 'number' && config.settings.startGold.includes(data.startGold)) settings.startGold = data.startGold;
  if (typeof data.startShip === 'string' && config.settings.startShips.includes(data.startShip)) settings.startShip = data.startShip;
  const campaign = CAMPAIGNS.find((one) => one === data.campaign);
  if (campaign) settings.campaign = campaign;
  if (typeof data.round === 'number' && Number.isInteger(data.round) && data.round >= 1) settings.round = Math.min(data.round, MAX_ROUND);
  settings.level = levelOf(settings, config);
  return settings;
}

/** Was es im Menü zur Auswahl gibt, für die Clients. */
export function settingsOptions(config: Config): SettingsOptions {
  return {
    levels: DIFFICULTIES.map((id) => ({ id, ...config.settings.levels[id] })),
    campaigns: CAMPAIGNS.map((id) => ({ id, name: config.settings.campaigns[id].name, text: config.settings.campaigns[id].text })),
    startGold: [...config.settings.startGold],
    startShips: config.settings.startShips.map((id) => ({ id, name: config.ships[id]?.name ?? id })),
  };
}

export { MAX_ROUND };
