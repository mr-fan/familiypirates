// Ton: Musik je nach Anlass und kurze Geräusche. Alles ist freiwillig: Fehlt
// die Musik auf dem Server oder kann der Browser keinen Ton abspielen, läuft
// das Spiel einfach ohne.
// Geräusche: Kenney Interface Sounds und Impact Sounds (CC0).
// Musik: kommt vom Server aus dem Ordner musik/ (siehe musik/LIESMICH.md).

import { MUSIC_OCCASIONS, type MusicList, type MusicOccasion } from '../../shared/protocol.ts';

const SOUND_DIR = 'assets/ton/kenney';

interface EffectDef {
  /** Mehrere Dateien: Es wird jedes Mal zufällig eine genommen, damit es nicht eintönig klingt. */
  files: string[];
  /** Abspielgeschwindigkeit: unter 1 klingt tiefer und schwerer. */
  rate: number;
  volume: number;
}

/** Welches Geräusch aus welchen Dateien besteht. Hier lässt sich alles umhängen. */
const EFFECTS = {
  cannon: { files: ['impactPunch_heavy_000', 'impactPunch_heavy_001', 'impactPunch_heavy_002'], rate: 0.55, volume: 1 },
  hit: { files: ['impactWood_heavy_000', 'impactWood_heavy_001', 'impactWood_heavy_002'], rate: 0.9, volume: 0.9 },
  splash: { files: ['impactSoft_medium_000', 'impactSoft_medium_001'], rate: 1.25, volume: 0.45 },
  land: { files: ['impactSoft_heavy_000', 'impactSoft_heavy_001'], rate: 0.9, volume: 0.6 },
  sunk: { files: ['impactPlank_medium_000', 'impactPlank_medium_001'], rate: 0.65, volume: 1 },
  dig: { files: ['impactMining_000', 'impactMining_001', 'impactMining_002'], rate: 1, volume: 0.9 },
  bell: { files: ['impactBell_heavy_000', 'impactBell_heavy_001'], rate: 1, volume: 0.9 },
  coin: { files: ['impactTin_medium_000', 'impactTin_medium_001', 'impactTin_medium_002'], rate: 1.5, volume: 0.6 },
  click: { files: ['click_001'], rate: 1, volume: 0.5 },
  open: { files: ['open_001'], rate: 1, volume: 0.5 },
  close: { files: ['close_001'], rate: 1, volume: 0.5 },
  error: { files: ['error_004'], rate: 1, volume: 0.6 },
  success: { files: ['confirmation_001', 'confirmation_002'], rate: 1, volume: 0.7 },
  notice: { files: ['pluck_001'], rate: 1, volume: 0.45 },
} satisfies Record<string, EffectDef>;

export type EffectName = keyof typeof EFFECTS;

/**
 * Der Ton beim Zuklappen eines Fensters lässt sich im Menü aussuchen.
 * Der erste Eintrag ist die Vorgabe. Eine leere Datei heißt: kein Ton.
 */
export const CLOSE_SOUNDS = [
  { id: 'tock', label: 'Dumpfes Tock', file: 'drop_002' },
  { id: 'klack', label: 'Kurzes Klack', file: 'back_002' },
  { id: 'schalter', label: 'Schalter', file: 'switch_007' },
  { id: 'tief', label: 'Tiefer Ton', file: 'minimize_008' },
  { id: 'zischen', label: 'Zischen (wie bisher)', file: 'close_001' },
  { id: 'aus', label: 'Kein Ton', file: '' },
] as const;
export type CloseSound = (typeof CLOSE_SOUNDS)[number]['id'];

/** Ab dieser Entfernung (Pixel) hört man ein Geräusch auf See nicht mehr. */
const HEARING_RANGE = 1500;
/** So lange dauert der Übergang von einem Musikstück zum nächsten (Millisekunden). */
const FADE_MS = 1500;
/** Nach einem Abbruch der Musik: so lange warten und so oft neu versuchen. */
const MUSIC_RETRY_MS = 5000;
const MAX_MUSIC_RETRIES = 5;
/** Dasselbe Geräusch höchstens so oft hintereinander (Millisekunden), sonst wird es bei einer Breitseite zu laut. */
const MIN_GAP_MS = 45;

interface Prefs {
  on: boolean;
  /** Lautstärke von 0 bis 1. */
  music: number;
  effects: number;
  /** Welcher Ton beim Zuklappen eines Fensters erklingt. */
  close: CloseSound;
}

function loadPrefs(): Prefs {
  const prefs: Prefs = { on: true, music: 0.5, effects: 0.8, close: CLOSE_SOUNDS[0].id };
  try {
    const saved = JSON.parse(window.localStorage.getItem('piraten.ton') ?? '{}') as Partial<Prefs>;
    if (typeof saved.on === 'boolean') prefs.on = saved.on;
    if (typeof saved.music === 'number' && saved.music >= 0 && saved.music <= 1) prefs.music = saved.music;
    if (typeof saved.effects === 'number' && saved.effects >= 0 && saved.effects <= 1) prefs.effects = saved.effects;
    const close = CLOSE_SOUNDS.find((one) => one.id === saved.close);
    if (close) prefs.close = close.id;
  } catch {
    // Dann eben die Vorgaben.
  }
  return prefs;
}

export class Sound {
  readonly prefs: Prefs = loadPrefs();
  /** Wird aufgerufen, wenn der Ton an- oder ausgeschaltet wurde. */
  onChange: () => void = () => {};
  private context: AudioContext | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly lastPlayed = new Map<string, number>();
  private tracks: MusicList = { sea: [], port: [], tavern: [], bay: [], battle: [], boss: [], raid: [] };
  private readonly nextTrack = new Map<MusicOccasion, number>();
  private occasion: MusicOccasion | null = null;
  private current: HTMLAudioElement | null = null;
  private musicFailures = 0;
  private started = false;

  /** Zum Nachsehen in Tests und in der Browser-Konsole. */
  get state(): { running: boolean; loaded: number; occasion: MusicOccasion | null; track: string; playing: boolean } {
    return {
      running: this.context?.state === 'running',
      loaded: this.buffers.size,
      occasion: this.occasion,
      track: this.current ? decodeURIComponent(this.current.src.split('/').pop() ?? '') : '',
      playing: this.current !== null && !this.current.paused,
    };
  }

  /** Gibt es überhaupt Musik auf dem Server? */
  get hasMusic(): boolean {
    return MUSIC_OCCASIONS.some((occasion) => this.tracks[occasion].length > 0);
  }

  /**
   * Beginnt mit dem Ton. Muss nach einem Klick oder Tastendruck des Spielers
   * aufgerufen werden, sonst lassen die Browser keinen Ton zu.
   */
  start(music: MusicList): void {
    this.tracks = music;
    if (this.started) return;
    this.started = true;
    try {
      this.context = new AudioContext();
    } catch {
      // Kein Ton auf diesem Rechner: Dann bleibt es still.
      return;
    }
    const context = this.context;
    // Manche Browser wecken den Ton erst beim nächsten Klick oder Tastendruck.
    const wake = (): void => {
      if (context.state === 'suspended') void context.resume().catch(() => {});
    };
    wake();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);

    const files = new Set<string>(Object.values(EFFECTS).flatMap((effect) => effect.files));
    for (const choice of CLOSE_SOUNDS) if (choice.file) files.add(choice.file);
    for (const file of files) {
      fetch(`${SOUND_DIR}/${file}.ogg`)
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
        .then((data) => context.decodeAudioData(data))
        .then((buffer) => this.buffers.set(file, buffer))
        .catch(() => {
          // Ein fehlendes Geräusch ist kein Grund, das Spiel anzuhalten.
        });
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem('piraten.ton', JSON.stringify(this.prefs));
    } catch {
      // Dann eben ohne Merken.
    }
  }

  /** Lautstärke für Musik oder Geräusche, von 0 bis 1. */
  setVolume(kind: 'music' | 'effects', value: number): void {
    this.prefs[kind] = Math.min(1, Math.max(0, value));
    this.save();
    if (kind === 'music' && this.current && this.prefs.on) this.current.volume = this.prefs.music;
  }

  /** Wählt den Ton fürs Zuklappen und spielt ihn gleich zur Probe. */
  setCloseSound(id: CloseSound): void {
    this.prefs.close = id;
    this.save();
    this.play('close');
  }

  /** Ton an oder aus. Die Wahl merkt sich der Browser. */
  toggle(): void {
    this.prefs.on = !this.prefs.on;
    this.save();
    if (this.current) this.current.volume = this.prefs.on ? this.prefs.music : 0;
    if (this.prefs.on && this.current?.paused) void this.current.play().catch(() => {});
    if (!this.prefs.on) this.current?.pause();
    this.onChange();
  }

  /** Spielt ein Geräusch. volume von 0 bis 1 kommt zur Grundlautstärke dazu. */
  play(name: EffectName, volume = 1): void {
    const context = this.context;
    if (!context || !this.prefs.on || context.state !== 'running' || volume <= 0.02) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -1000) < MIN_GAP_MS) return;
    const effect: EffectDef = EFFECTS[name];
    const file =
      name === 'close'
        ? CLOSE_SOUNDS.find((one) => one.id === this.prefs.close)?.file
        : effect.files[Math.floor(Math.random() * effect.files.length)];
    const buffer = file ? this.buffers.get(file) : undefined;
    if (!buffer) return;
    this.lastPlayed.set(name, now);
    const source = context.createBufferSource();
    source.buffer = buffer;
    // Kleine Schwankung in der Tonhöhe, damit zwei Schüsse nie ganz gleich klingen.
    source.playbackRate.value = effect.rate * (0.94 + Math.random() * 0.12);
    const gain = context.createGain();
    gain.gain.value = Math.min(1, effect.volume * volume * this.prefs.effects);
    source.connect(gain).connect(context.destination);
    source.start();
  }

  /** Ein Geräusch auf See: je weiter weg vom eigenen Schiff, desto leiser. */
  playAt(name: EffectName, x: number, y: number, ear: { x: number; y: number }): void {
    const distance = Math.hypot(x - ear.x, y - ear.y);
    if (distance >= HEARING_RANGE) return;
    const near = 1 - distance / HEARING_RANGE;
    this.play(name, near * near);
  }

  /** Wechselt die Musik, wenn sich der Anlass ändert. Für einen Anlass ohne Stücke läuft die Musik der See weiter. */
  setOccasion(occasion: MusicOccasion): void {
    const wanted = this.tracks[occasion].length > 0 ? occasion : 'sea';
    if (wanted === this.occasion) return;
    this.occasion = wanted;
    this.musicFailures = 0;
    this.playNext(wanted);
  }

  private playNext(occasion: MusicOccasion): void {
    const list = this.tracks[occasion];
    const old = this.current;
    this.current = null;
    if (old) this.fade(old, 0, () => old.pause());
    if (list.length === 0) return;

    const index = (this.nextTrack.get(occasion) ?? 0) % list.length;
    this.nextTrack.set(occasion, index + 1);
    const name = list[index];
    if (name === undefined) return;
    const audio = new Audio(`/musik/${encodeURIComponent(name)}`);
    audio.volume = 0;
    // Ist das Stück zu Ende, kommt das nächste für denselben Anlass.
    audio.addEventListener('ended', () => {
      if (this.current === audio) this.playNext(occasion);
    });
    audio.addEventListener('playing', () => (this.musicFailures = 0));
    // Reißt die Musik ab (z. B. weil der Server kurz weg war), geht es nach einer Pause weiter.
    // Nach ein paar Fehlschlägen hintereinander ist Schluss, bis der Anlass wechselt.
    audio.addEventListener('error', () => {
      if (this.current !== audio || ++this.musicFailures > MAX_MUSIC_RETRIES) return;
      window.setTimeout(() => {
        if (this.current === audio) this.playNext(occasion);
      }, MUSIC_RETRY_MS);
    });
    this.current = audio;
    if (!this.prefs.on) return;
    void audio
      .play()
      .then(() => this.fade(audio, this.prefs.music))
      .catch(() => {
        // Der Browser lässt noch keinen Ton zu. Beim nächsten Wechsel klappt es.
      });
  }

  /** Blendet ein Stück langsam auf die Ziellautstärke. */
  private fade(audio: HTMLAudioElement, target: number, done: () => void = () => {}): void {
    const from = audio.volume;
    const start = performance.now();
    const step = (): void => {
      const part = Math.min(1, (performance.now() - start) / FADE_MS);
      // Wurde inzwischen stumm geschaltet, bleibt es still.
      audio.volume = this.prefs.on || target === 0 ? from + (target - from) * part : 0;
      if (part < 1) window.setTimeout(step, 50);
      else done();
    };
    step();
  }
}
