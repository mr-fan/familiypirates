// Einstellungen, die nur für diesen Rechner gelten: Schrift, Meldungen,
// Effekte, Tastenhilfe und Szenenbilder. Der Browser merkt sie sich.

export type SceneMode = 'always' | 'first' | 'off';

export interface DisplayPrefs {
  /** Größere Schrift in Meldungen, Hinweisen und Fenstern. */
  bigText: boolean;
  /** Meldungen bleiben doppelt so lange stehen. */
  longToasts: boolean;
  /** Weniger Effekte, für schwache Rechner. */
  fewEffects: boolean;
  /** Die Zeile mit den Tasten am unteren Bildrand. */
  keyHelp: boolean;
  /** Szenenbilder: immer, nur beim ersten Mal, oder nie (dann kommt der Text als Meldung). */
  scenes: SceneMode;
  /** Bilder, die auf diesem Rechner schon gezeigt wurden. */
  seen: string[];
}

const KEY = 'piraten.anzeige';

function load(): DisplayPrefs {
  const result: DisplayPrefs = { bigText: false, longToasts: false, fewEffects: false, keyHelp: true, scenes: 'always', seen: [] };
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<DisplayPrefs>;
    for (const key of ['bigText', 'longToasts', 'fewEffects', 'keyHelp'] as const) {
      if (typeof saved[key] === 'boolean') result[key] = saved[key];
    }
    if (saved.scenes === 'always' || saved.scenes === 'first' || saved.scenes === 'off') result.scenes = saved.scenes;
    if (Array.isArray(saved.seen)) result.seen = saved.seen.filter((name): name is string => typeof name === 'string').slice(0, 50);
  } catch {
    // Kein Speicher im Browser oder noch nichts gemerkt: Dann gelten die Vorgaben.
  }
  return result;
}

/** Die Einstellungen dieses Rechners. Nach einer Änderung savePrefs() aufrufen. */
export const prefs: DisplayPrefs = load();

export function savePrefs(): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Dann eben ohne Merken.
  }
  applyPrefs();
}

/** Überträgt die Einstellungen auf die Seite. Die Regeln dazu stehen in style.css. */
export function applyPrefs(): void {
  const root = document.documentElement;
  root.classList.toggle('big-text', prefs.bigText);
  root.classList.toggle('few-effects', prefs.fewEffects);
}

/**
 * Soll dieses Szenenbild gezeigt werden? Merkt sich dabei, dass es gezeigt wurde.
 * Bei false kommt der Text als gewöhnliche Meldung.
 */
export function wantsScene(picture: string): boolean {
  if (prefs.scenes === 'off') return false;
  const seen = prefs.seen.includes(picture);
  if (!seen) {
    prefs.seen.push(picture);
    savePrefs();
  }
  return prefs.scenes === 'always' || !seen;
}
