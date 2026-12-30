// Ton: Musik je nach Anlass, kurze Geräusche und Hintergrundgeräusche.
// Alles ist freiwillig: Fehlt die Musik auf dem Server oder kann der Browser
// keinen Ton abspielen, läuft das Spiel einfach ohne.
// Geräusche des Spiels: assets/sounds/ (vom Projektinhaber, erzeugt mit elevenlabs.io).
// Klicks und Treffer: Kenney Interface Sounds und Impact Sounds (CC0).
// Musik: kommt vom Server aus dem Ordner musik/ (siehe musik/LIESMICH.md).

import { MUSIC_OCCASIONS, type MusicList, type MusicOccasion } from '../../shared/protocol.ts';

/** Alle Tondateien liegen unter diesem Ordner. Die Namen unten sind Pfade darin, ohne Endung. */
const ASSET_DIR = 'assets';
const KENNEY = 'ton/kenney';
const GAME = 'sounds';

interface EffectDef {
  /** Mehrere Dateien: Es wird jedes Mal zufällig eine genommen, damit es nicht eintönig klingt. */
  files: string[];
  /** Abspielgeschwindigkeit: unter 1 klingt tiefer und schwerer. */
  rate: number;
  volume: number;
  /** true: immer in derselben Tonhöhe. Sonst schwankt sie leicht, damit zwei Schüsse nie gleich klingen. */
  steady?: boolean;
  /** true: ein gemeinsames Ereignis. Solange es klingt, tritt die Musik zurück. */
  duck?: boolean;
  /** true: gehört zum Meer und hängt an dessen Regler. Dieselbe Datei kommt nie zweimal hintereinander. */
  sea?: boolean;
}

/** Welches Geräusch aus welchen Dateien besteht. Hier lässt sich alles umhängen. */
const EFFECTS = {
  cannon: { files: [`${GAME}/kanone_1`, `${GAME}/kanone_2`, `${GAME}/kanone_3`], rate: 1, volume: 0.9 },
  hit: { files: [`${KENNEY}/impactWood_heavy_000`, `${KENNEY}/impactWood_heavy_001`, `${KENNEY}/impactWood_heavy_002`], rate: 0.9, volume: 0.9 },
  splash: { files: [`${KENNEY}/impactSoft_medium_000`, `${KENNEY}/impactSoft_medium_001`], rate: 1.25, volume: 0.45 },
  land: { files: [`${KENNEY}/impactSoft_heavy_000`, `${KENNEY}/impactSoft_heavy_001`], rate: 0.9, volume: 0.6 },
  sunk: { files: [`${GAME}/schiff_versenkt_1`, `${GAME}/schiff_versenkt_2`, `${GAME}/schiff_versenkt_3`], rate: 1, volume: 0.9 },
  // Statt des normalen Untergangs: Blackbeards Schiff und die Schatzgaleone.
  bossDown: { files: [`${GAME}/piratenkoenig_besiegt_1`, `${GAME}/piratenkoenig_besiegt_2`], rate: 1, volume: 1, steady: true, duck: true },
  galleonDown: { files: [`${GAME}/schatzgaleone_besiegt`], rate: 1, volume: 1, steady: true, duck: true },
  treasure: { files: [`${GAME}/schatz_gefunden`], rate: 1, volume: 1, steady: true, duck: true },
  relative: { files: [`${GAME}/verwandter_gefunden`], rate: 1, volume: 1, steady: true, duck: true },
  // Ereignisse auf See. Der Strudel ist eine Schleife, siehe WHIRLPOOL_LOOPS.
  kraken: { files: [`${GAME}/krake_1`, `${GAME}/krake_2`], rate: 1, volume: 1, steady: true, duck: true },
  flotsam: { files: [`${GAME}/treibgut_1`, `${GAME}/treibgut_2`, `${GAME}/treibgut_3`], rate: 1, volume: 0.8 },
  // Begegnungen auf See (siehe encounterArt.ts) und Aufträge. Der Sturm ist eine Schleife, siehe AMBIENCES.
  dolphins: { files: [`${GAME}/delfine_1`], rate: 1, volume: 0.9 },
  whale: { files: [`${GAME}/wal_1`, `${GAME}/wal_2`], rate: 1, volume: 1, steady: true, duck: true },
  ghost: { files: [`${GAME}/geisterschiff_1`, `${GAME}/geisterschiff_2`], rate: 1, volume: 1, steady: true, duck: true },
  market: { files: [`${GAME}/marktschiff`], rate: 1, volume: 0.8, steady: true },
  castawayWoman: { files: [`${GAME}/schiffbruechige_1`, `${GAME}/schiffbruechige_2`], rate: 1, volume: 0.9, steady: true },
  castawayMan: { files: [`${GAME}/schiffbruechiger_1`, `${GAME}/schiffbruechiger_2`], rate: 1, volume: 0.9, steady: true },
  raceStart: { files: [`${GAME}/wettrennen_start`], rate: 1, volume: 1, steady: true, duck: true },
  contractDone: { files: [`${GAME}/auftrag_erfuellt_1`, `${GAME}/auftrag_erfuellt_2`, `${GAME}/auftrag_erfuellt_3`], rate: 1, volume: 1, steady: true },
  arrive: { files: [`${GAME}/hafen_einfahrt`], rate: 1, volume: 0.7, steady: true },
  menuChart: { files: [`${GAME}/menue_seekarte`], rate: 1, volume: 0.7, steady: true },
  menuLog: { files: [`${GAME}/menue_logbuch`], rate: 1, volume: 0.7, steady: true },
  menuCargo: { files: [`${GAME}/menue_fracht`], rate: 1, volume: 0.7, steady: true },
  menuSettings: { files: [`${GAME}/menue_einstellungen`], rate: 1, volume: 0.7, steady: true },
  // Fechtkampf: das Klirren der Säbel.
  sword: { files: [`${GAME}/saebel_1`, `${GAME}/saebel_2`, `${GAME}/saebel_3`], rate: 1, volume: 0.8 },
  // Schwarzer Pirat in der Taverne (cardPanel.ts).
  cardDraw: { files: [`${GAME}/karte_ziehen_1`, `${GAME}/karte_ziehen_2`], rate: 1, volume: 0.6 },
  cardDrop: { files: [`${GAME}/karte_ablegen`], rate: 1, volume: 0.7 },
  cardShuffle: { files: [`${GAME}/karten_mischen`], rate: 1, volume: 0.7, steady: true },
  tavernLaugh: { files: [`${GAME}/taverne_lacht_1`], rate: 1, volume: 0.6, steady: true },
  tavernCheer: { files: [`${GAME}/taverne_jubelt_1`], rate: 1, volume: 0.5, steady: true },
  // Rätsel am Schatzort (puzzlePanel.ts).
  shovel: { files: [`${GAME}/schaufel_1`, `${GAME}/schaufel_2`], rate: 1, volume: 0.8 },
  step: { files: [`${GAME}/schritt_1`, `${GAME}/schritt_2`], rate: 1, volume: 0.35 },
  lockRattle: { files: [`${GAME}/schloss_ruettelt`], rate: 1, volume: 0.7 },
  pinSet: { files: [`${GAME}/stift_klick_1`, `${GAME}/stift_klick_2`], rate: 1, volume: 0.8 },
  pinDrop: { files: [`${GAME}/stift_faellt`], rate: 1, volume: 0.7 },
  lockOpen: { files: [`${GAME}/schloss_auf`], rate: 1, volume: 0.9, steady: true },
  doorOpen: { files: [`${GAME}/tuer_auf`], rate: 1, volume: 0.8, steady: true },
  parrot: { files: [`${GAME}/papagei_1`, `${GAME}/papagei_2`], rate: 1, volume: 0.5 },
  // Das eigene Schiff auf See: wann, steht in seaSound.ts.
  creak: { files: [`${GAME}/holz_1`, `${GAME}/holz_2`, `${GAME}/holz_3`], rate: 1, volume: 0.35, sea: true },
  sail: { files: [`${GAME}/segel_1`, `${GAME}/segel_2`, `${GAME}/segel_3`], rate: 1, volume: 0.45, sea: true },
  dig: { files: [`${KENNEY}/impactMining_000`, `${KENNEY}/impactMining_001`, `${KENNEY}/impactMining_002`], rate: 1, volume: 0.9 },
  bell: { files: [`${KENNEY}/impactBell_heavy_000`, `${KENNEY}/impactBell_heavy_001`], rate: 1, volume: 0.9 },
  coin: { files: [`${KENNEY}/impactTin_medium_000`, `${KENNEY}/impactTin_medium_001`, `${KENNEY}/impactTin_medium_002`], rate: 1.5, volume: 0.6 },
  click: { files: [`${KENNEY}/click_001`], rate: 1, volume: 0.5 },
  // Die Datei für close steht in CLOSE_SOUNDS: Sie lässt sich im Menü aussuchen.
  close: { files: [], rate: 1, volume: 0.5 },
  error: { files: [`${KENNEY}/error_004`], rate: 1, volume: 0.6 },
  success: { files: [`${KENNEY}/confirmation_001`, `${KENNEY}/confirmation_002`], rate: 1, volume: 0.7 },
  notice: { files: [`${KENNEY}/pluck_001`], rate: 1, volume: 0.45 },
} satisfies Record<string, EffectDef>;

/**
 * Hintergrundgeräusche an Land und der Sturm auf See: Sie laufen als Endlosschleife leise unter der Musik.
 * Gibt es für einen Ort mehrere, wird bei jedem Betreten zufällig eine gewählt.
 */
const AMBIENCES = {
  town: [`${GAME}/stadt_loop_1`, `${GAME}/stadt_loop_2`],
  harbor: [`${GAME}/hafen_loop_1`, `${GAME}/hafen_loop_2`],
  tavern: [`${GAME}/taverne_loop`],
  governor: [`${GAME}/gouverneur_loop`],
  cave: [`${GAME}/hoehle_loop`],
  storm: [`${GAME}/sturm_loop_1`, `${GAME}/sturm_loop_2`],
} satisfies Record<string, string[]>;

export type Ambience = keyof typeof AMBIENCES;

/**
 * Das Meer: zwei Schleifen, die immer zusammen laufen. Steht das Schiff, plätschert die erste,
 * in voller Fahrt rauscht die zweite, dazwischen gehen sie ineinander über.
 */
const SEA_LOOPS = { calm: `${GAME}/meer_loop`, rush: `${GAME}/fahrt_loop` };
/** Lautstärke der beiden bei voll aufgedrehtem Regler. In voller Fahrt bleibt vom Plätschern noch etwas übrig. */
const SEA_CALM_VOLUME = 0.9;
const SEA_CALM_LEFT = 0.4;
const SEA_RUSH_VOLUME = 1;
/** Beim Fechten soll man die Stimmen gut verstehen. */
const SEA_BEHIND_TALK = 0.35;

/** Das Rauschen der Strudel, im Wechsel: Der nächste Strudel klingt immer anders als der letzte. */
const WHIRLPOOL_LOOPS = [`${GAME}/strudel_loop_1`, `${GAME}/strudel_loop_2`];
/** Ab dieser Entfernung (Pixel) hört man einen Strudel, in seiner Mitte ist er am lautesten. */
const WHIRLPOOL_RANGE = 800;
const WHIRLPOOL_VOLUME = 0.9;

/** Grundlautstärke der Schleifen: Sie sollen unter der Musik liegen. */
const AMBIENCE_VOLUME = 0.5;
/** So lange dauert der weiche Übergang von einem Ort zum nächsten (Sekunden). */
const AMBIENCE_FADE = 1.2;
/** Bei einem gemeinsamen Ereignis sinkt die Musik auf diesen Teil ihrer Lautstärke. */
const DUCK_LEVEL = 0.25;
/** Wird geredet, spielt die Musik nur so laut. Das gilt den ganzen Fechtkampf lang, sonst schwankt sie bei jedem Satz. */
const TALK_LEVEL = 0.4;

export type EffectName = keyof typeof EFFECTS;

/**
 * Der Ton beim Zuklappen eines Fensters lässt sich im Menü aussuchen.
 * Der erste Eintrag ist die Vorgabe. Eine leere Datei heißt: kein Ton.
 */
export const CLOSE_SOUNDS = [
  { id: 'tock', label: 'Dumpfes Tock', file: `${KENNEY}/drop_002` },
  { id: 'klack', label: 'Kurzes Klack', file: `${KENNEY}/back_002` },
  { id: 'schalter', label: 'Schalter', file: `${KENNEY}/switch_007` },
  { id: 'tief', label: 'Tiefer Ton', file: `${KENNEY}/minimize_008` },
  { id: 'zischen', label: 'Zischen (wie bisher)', file: `${KENNEY}/close_001` },
  { id: 'aus', label: 'Kein Ton', file: '' },
] as const;
export type CloseSound = (typeof CLOSE_SOUNDS)[number]['id'];

/** Ab dieser Entfernung (Pixel) hört man ein Geräusch auf See nicht mehr. */
const HEARING_RANGE = 1500;
/** Musikwechsel: Erst wird das alte Stück ganz leise, dann beginnt das neue (Millisekunden). Nie laufen zwei zugleich. */
const FADE_OUT_MS = 1000;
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
  /** Die Stimmen beim Fechten. 0 heißt: nur lesen. */
  voices: number;
  /** Wellen, Fahrt, Holz und Segel auf See. */
  sea: number;
  /** Welcher Ton beim Zuklappen eines Fensters erklingt. */
  close: CloseSound;
}

function loadPrefs(): Prefs {
  const prefs: Prefs = { on: true, music: 0.5, effects: 0.8, voices: 0.9, sea: 0.5, close: CLOSE_SOUNDS[0].id };
  try {
    const saved = JSON.parse(window.localStorage.getItem('piraten.ton') ?? '{}') as Partial<Prefs>;
    if (typeof saved.on === 'boolean') prefs.on = saved.on;
    if (typeof saved.music === 'number' && saved.music >= 0 && saved.music <= 1) prefs.music = saved.music;
    if (typeof saved.effects === 'number' && saved.effects >= 0 && saved.effects <= 1) prefs.effects = saved.effects;
    if (typeof saved.voices === 'number' && saved.voices >= 0 && saved.voices <= 1) prefs.voices = saved.voices;
    if (typeof saved.sea === 'number' && saved.sea >= 0 && saved.sea <= 1) prefs.sea = saved.sea;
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
  /** Das Stück, das gerade ausgeblendet wird. Solange es klingt, beginnt kein neues. */
  private leaving: HTMLAudioElement | null = null;
  private musicFailures = 0;
  private started = false;
  /** Bis zu diesem Zeitpunkt (eigene Uhr) tritt die Musik für ein Ereignis zurück. */
  private duckedUntil = 0;
  private duckLevel = DUCK_LEVEL;
  /** Der Ort, dessen Hintergrundgeräusch laufen soll, und was gerade läuft. */
  private ambience: Ambience | null = null;
  private loop: { file: string; source: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** Der Strudel, der gerade zu hören ist. gain ist null, solange die Datei noch lädt. */
  private pool: { id: number; volume: number; file: string; source: AudioBufferSourceNode | null; gain: GainNode | null } | null = null;
  private nextPoolLoop = 0;
  /** Das Meer. Die Knoten sind leer, solange die Dateien noch laden. */
  private sea: { calm: number; rush: number; nodes: { source: AudioBufferSourceNode; gain: GainNode }[] } | null = null;
  private readonly lastFile = new Map<string, string>();
  /** Die letzten Geräusche, zum Nachsehen in Tests. */
  private readonly recent: string[] = [];
  private readonly counts = new Map<string, number>();
  /** Die Stimme, die gerade spricht. Es redet immer nur eine. */
  private speech: { file: string; source: AudioBufferSourceNode | null; gain: GainNode | null } | null = null;
  /** Was dieselbe Person danach noch sagt. */
  private rest: string[] = [];
  private talking = false;
  private readonly fadeTurn = new WeakMap<HTMLAudioElement, number>();

  /** Zum Nachsehen in Tests und in der Browser-Konsole. */
  get state(): { running: boolean; loaded: number; occasion: MusicOccasion | null; track: string; playing: boolean; ambience: string; whirlpool: { file: string; volume: number; playing: boolean } | null; sea: { calm: number; rush: number; playing: boolean } | null; recent: string[]; counts: Record<string, number>; ducked: boolean; voice: string } {
    return {
      running: this.context?.state === 'running',
      loaded: this.buffers.size,
      ambience: this.loop?.file ?? '',
      whirlpool: this.pool ? { file: this.pool.file, volume: this.pool.volume, playing: this.pool.gain !== null } : null,
      sea: this.sea ? { calm: this.sea.calm, rush: this.sea.rush, playing: this.sea.nodes.length > 0 } : null,
      recent: [...this.recent],
      counts: Object.fromEntries(this.counts),
      ducked: performance.now() < this.duckedUntil,
      voice: this.speech?.file ?? '',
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
    for (const file of files) void this.load(file);
  }

  /** Lädt eine Tondatei. Fehlt sie, bleibt es an der Stelle still. */
  private load(file: string): Promise<AudioBuffer | null> {
    const context = this.context;
    if (!context) return Promise.resolve(null);
    const known = this.buffers.get(file);
    if (known) return Promise.resolve(known);
    return fetch(`${ASSET_DIR}/${file}.ogg`)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        this.buffers.set(file, buffer);
        return buffer;
      })
      .catch(() => null); // Ein fehlendes Geräusch ist kein Grund, das Spiel anzuhalten.
  }

  private save(): void {
    try {
      window.localStorage.setItem('piraten.ton', JSON.stringify(this.prefs));
    } catch {
      // Dann eben ohne Merken.
    }
  }

  /** Lautstärke für Musik, Geräusche, Stimmen oder das Meer, von 0 bis 1. */
  setVolume(kind: 'music' | 'effects' | 'voices' | 'sea', value: number): void {
    this.prefs[kind] = Math.min(1, Math.max(0, value));
    this.save();
    if (kind === 'music' && this.current && this.prefs.on) this.current.volume = this.musicVolume();
    if (kind === 'voices' && this.speech?.gain) this.speech.gain.gain.value = this.prefs.voices;
    if (kind === 'effects' && this.loop && this.context) this.loop.gain.gain.setTargetAtTime(this.ambienceVolume(), this.context.currentTime, 0.05);
  }

  /** So laut soll die Musik gerade sein: leiser, solange ein gemeinsames Ereignis klingt. */
  private musicVolume(): number {
    if (performance.now() < this.duckedUntil) return this.prefs.music * this.duckLevel;
    return this.prefs.music * (this.talking && this.prefs.voices > 0 ? TALK_LEVEL : 1);
  }

  private ambienceVolume(): number {
    return AMBIENCE_VOLUME * this.prefs.effects;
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
    if (this.current) this.current.volume = this.prefs.on ? this.musicVolume() : 0;
    if (this.prefs.on && this.current?.paused) void this.current.play().catch(() => {});
    if (!this.prefs.on) {
      this.current?.pause();
      this.leaving?.pause();
    }
    if (!this.prefs.on) this.hush();
    // Die Hintergrundgeräusche gehen mit aus und wieder an.
    const place = this.ambience;
    this.ambience = null;
    this.stopLoop();
    this.setAmbience(place);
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
        : this.pick(name, effect);
    if (!file) return;
    const buffer = this.buffers.get(file);
    if (!buffer) return;
    this.lastPlayed.set(name, now);
    const source = context.createBufferSource();
    source.buffer = buffer;
    // Kleine Schwankung in der Tonhöhe, damit zwei Schüsse nie ganz gleich klingen.
    source.playbackRate.value = effect.steady ? effect.rate : effect.rate * (0.94 + Math.random() * 0.12);
    const gain = context.createGain();
    gain.gain.value = Math.min(1, effect.volume * volume * (effect.sea ? this.prefs.sea : this.prefs.effects));
    source.connect(gain).connect(context.destination);
    source.start();
    const short = file.split('/').pop() ?? file;
    this.recent.push(short);
    if (this.recent.length > 12) this.recent.shift();
    this.counts.set(short, (this.counts.get(short) ?? 0) + 1);
    if (effect.duck) this.duckMusic(buffer.duration / effect.rate);
  }

  /** Lost eine Datei aus. Was zum Meer gehört, klingt nie zweimal hintereinander gleich. */
  private pick(name: EffectName, effect: EffectDef): string | undefined {
    const choices = effect.sea && effect.files.length > 1 ? effect.files.filter((file) => file !== this.lastFile.get(name)) : effect.files;
    const file = choices[Math.floor(Math.random() * choices.length)];
    if (file !== undefined) this.lastFile.set(name, file);
    return file;
  }

  /** Lädt Stimmen im Voraus, damit sie ohne Pause einsetzen. */
  prepareVoices(files: string[]): void {
    if (this.prefs.on && this.prefs.voices > 0) for (const file of files) void this.load(file);
  }

  /**
   * Lässt eine Stimme sprechen (Dateien siehe voiceLines.ts). Wer gerade redet, wird unterbrochen.
   * In rest steht, was gleich danach kommt. Gibt zurück, wie viele Millisekunden der erste Satz dauert.
   * 0 heißt: Es bleibt still, oder die Datei lädt noch.
   */
  speak(file: string, rest: string[] = []): number {
    this.hush();
    const context = this.context;
    if (!context || !this.prefs.on || this.prefs.voices <= 0 || context.state !== 'running') return 0;
    const speech: NonNullable<Sound['speech']> = { file, source: null, gain: null };
    this.speech = speech;
    this.rest = rest;
    this.prepareVoices(rest);
    const next = (): void => {
      if (this.speech !== speech) return;
      this.speech = null;
      const [first, ...others] = this.rest;
      if (first !== undefined) this.speak(first, others);
    };
    const begin = (buffer: AudioBuffer): void => {
      speech.source = context.createBufferSource();
      speech.source.buffer = buffer;
      speech.gain = context.createGain();
      speech.gain.gain.value = this.prefs.voices;
      speech.source.connect(speech.gain).connect(context.destination);
      speech.source.addEventListener('ended', next);
      speech.source.start();
      // Beim Fechten ist die Musik ohnehin leise (setTalking).
      if (!this.talking) this.duckMusic(buffer.duration + 0.5, TALK_LEVEL);
      this.counts.set(file, (this.counts.get(file) ?? 0) + 1);
    };
    const ready = this.buffers.get(file);
    if (ready) {
      begin(ready);
      return ready.duration * 1000;
    }
    void this.load(file).then((buffer) => {
      // Inzwischen redet jemand anderes, oder es ist still geworden.
      if (this.speech !== speech) return;
      if (buffer) begin(buffer);
      else next();
    });
    return 0;
  }

  /** Redet gerade jemand? Ein Signal zählt nicht: Das nächste darf es ablösen, sonst ginge eine schnelle Antwort unter. */
  get isSpeaking(): boolean {
    return this.speech !== null && !this.speech.file.includes('/signal_');
  }

  /** Bringt die Stimme zum Schweigen, ohne Knacken. */
  hush(): void {
    const old = this.speech;
    this.speech = null;
    this.rest = [];
    if (!old?.source || !old.gain || !this.context) return;
    const now = this.context.currentTime;
    old.gain.gain.setTargetAtTime(0, now, 0.02);
    old.source.stop(now + 0.12);
  }

  /** Beginn und Ende eines Fechtkampfs: Solange geredet wird, bleibt die Musik im Hintergrund. */
  setTalking(on: boolean): void {
    if (!on) this.hush();
    if (this.talking === on) return;
    this.talking = on;
    if (this.current && this.prefs.on) this.fade(this.current, this.musicVolume(), () => {}, 600);
  }

  /** Die Musik tritt für ein paar Sekunden zurück und kommt danach von selbst wieder. */
  private duckMusic(seconds: number, level = DUCK_LEVEL): void {
    const now = performance.now();
    const until = now + seconds * 1000;
    // Überschneidet sich zweierlei, gilt das Leisere.
    const quieter = now < this.duckedUntil ? Math.min(this.duckLevel, level) : level;
    if (until <= this.duckedUntil && quieter === this.duckLevel) return;
    this.duckLevel = quieter;
    if (until <= this.duckedUntil) {
      if (this.current && this.prefs.on) this.fade(this.current, this.musicVolume(), () => {}, 250);
      return;
    }
    this.duckedUntil = until;
    const audio = this.current;
    if (audio && this.prefs.on) this.fade(audio, this.musicVolume(), () => {}, 250);
    window.setTimeout(() => {
      // Kam inzwischen ein längeres Ereignis dazu, wartet dessen eigener Wecker.
      if (performance.now() < this.duckedUntil) return;
      const track = this.current;
      if (track && this.prefs.on) this.fade(track, this.musicVolume(), () => {}, 900);
    }, seconds * 1000 + 30);
  }

  /**
   * Das Hintergrundgeräusch des Ortes, an dem der Spieler gerade an Land ist, oder der Sturm auf See. null heißt: keines.
   * Beim Wechsel blendet das alte aus und das neue ein. Es läuft immer nur ein Ort.
   */
  setAmbience(place: Ambience | null): void {
    if (place === this.ambience) return;
    this.ambience = place;
    this.stopLoop();
    const context = this.context;
    if (!place || !context || !this.prefs.on) return;
    const choices = AMBIENCES[place];
    const file = choices[Math.floor(Math.random() * choices.length)];
    if (file === undefined) return;
    // Die Schleifen sind groß und werden erst geladen, wenn man sie braucht.
    void this.load(file).then((buffer) => {
      // Inzwischen woanders hingegangen oder stumm geschaltet: dann nicht mehr anfangen.
      if (!buffer || this.ambience !== place || this.loop || !this.prefs.on) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(this.ambienceVolume(), context.currentTime + AMBIENCE_FADE);
      source.connect(gain).connect(context.destination);
      source.start();
      this.loop = { file: file.split('/').pop() ?? file, source, gain };
    });
  }

  /** Blendet die laufende Schleife aus und räumt sie weg. */
  private stopLoop(): void {
    const old = this.loop;
    const context = this.context;
    this.loop = null;
    if (!old || !context) return;
    const now = context.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE);
    old.source.stop(now + AMBIENCE_FADE + 0.05);
  }

  /**
   * Der nächste Strudel in der Nähe, einmal je Bild. Je näher das Schiff, desto lauter rauscht er.
   * null heißt: keiner in der Nähe, oder der Spieler ist an Land.
   */
  setWhirlpool(id: number | null, distance = 0): void {
    const context = this.context;
    const near = Math.max(0, 1 - distance / WHIRLPOOL_RANGE);
    if (!context || !this.prefs.on || id === null || near <= 0) {
      this.stopPool();
      return;
    }
    const volume = WHIRLPOOL_VOLUME * near * near * this.prefs.effects;
    if (this.pool?.id === id) {
      if (Math.abs(this.pool.volume - volume) < 0.005) return;
      this.pool.volume = volume;
      this.pool.gain?.gain.setTargetAtTime(volume, context.currentTime, 0.15);
      return;
    }
    this.stopPool();
    const file = WHIRLPOOL_LOOPS[this.nextPoolLoop++ % WHIRLPOOL_LOOPS.length];
    if (file === undefined) return;
    const pool: NonNullable<Sound['pool']> = { id, volume, file: file.split('/').pop() ?? file, source: null, gain: null };
    this.pool = pool;
    void this.load(file).then((buffer) => {
      // Inzwischen weitergefahren oder stumm geschaltet: dann nicht mehr anfangen.
      if (!buffer || this.pool !== pool) return;
      pool.source = context.createBufferSource();
      pool.source.buffer = buffer;
      pool.source.loop = true;
      pool.gain = context.createGain();
      pool.gain.gain.setValueAtTime(0, context.currentTime);
      pool.gain.gain.setTargetAtTime(pool.volume, context.currentTime, 0.3);
      pool.source.connect(pool.gain).connect(context.destination);
      pool.source.start();
      this.counts.set(pool.file, (this.counts.get(pool.file) ?? 0) + 1);
    });
  }

  private stopPool(): void {
    const old = this.pool;
    this.pool = null;
    if (!old?.gain || !old.source || !this.context) return;
    const now = this.context.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setTargetAtTime(0, now, 0.25);
    old.source.stop(now + 1.5);
  }

  /**
   * Das Meer rund um das eigene Schiff, einmal je Bild. rush ist die Fahrt von 0 bis 1 (siehe seaSound.ts).
   * null heißt: an Land, ohne Schiff oder im Sturm, der sein eigenes Geräusch hat.
   */
  setSea(rush: number | null): void {
    const context = this.context;
    if (!context || !this.prefs.on || this.prefs.sea <= 0 || rush === null) {
      this.stopSea();
      return;
    }
    const all = this.prefs.sea * (this.talking ? SEA_BEHIND_TALK : 1);
    const calm = all * SEA_CALM_VOLUME * (1 - (1 - SEA_CALM_LEFT) * rush);
    const fast = all * SEA_RUSH_VOLUME * rush;
    if (this.sea) {
      const sea = this.sea;
      // Kleine Schwankungen erst sammeln, ganz still wird es aber immer.
      if (Math.abs(sea.calm - calm) + Math.abs(sea.rush - fast) < 0.01 && (fast > 0 || sea.rush === 0)) return;
      sea.calm = calm;
      sea.rush = fast;
      sea.nodes.forEach((node, i) => node.gain.gain.setTargetAtTime(i === 0 ? calm : fast, context.currentTime, 0.5));
      return;
    }
    const sea: NonNullable<Sound['sea']> = { calm, rush: fast, nodes: [] };
    this.sea = sea;
    void Promise.all([this.load(SEA_LOOPS.calm), this.load(SEA_LOOPS.rush)]).then((buffers) => {
      // Inzwischen an Land gegangen oder stumm geschaltet: dann nicht mehr anfangen.
      if (this.sea !== sea) return;
      buffers.forEach((buffer, i) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, context.currentTime);
        gain.gain.setTargetAtTime(i === 0 ? sea.calm : sea.rush, context.currentTime, 0.5);
        source.connect(gain).connect(context.destination);
        source.start();
        sea.nodes.push({ source, gain });
      });
    });
  }

  private stopSea(): void {
    const old = this.sea;
    this.sea = null;
    if (!old || !this.context) return;
    const now = this.context.currentTime;
    for (const { source, gain } of old.nodes) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.3);
      source.stop(now + 2);
    }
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

  /** Blendet das laufende Stück ganz aus und beginnt erst danach das nächste für den Anlass, der dann gilt. */
  private playNext(occasion: MusicOccasion): void {
    // Es wird schon ausgeblendet: Danach beginnt von selbst das Stück zum neuesten Anlass.
    if (this.leaving) return;
    const old = this.current;
    this.current = null;
    if (!old || old.paused || old.ended || old.error || old.volume <= 0.01) {
      old?.pause();
      this.startTrack(occasion);
      return;
    }
    this.leaving = old;
    this.fade(
      old,
      0,
      () => {
        old.pause();
        this.leaving = null;
        this.startTrack(this.occasion ?? occasion);
      },
      FADE_OUT_MS,
    );
  }

  private startTrack(occasion: MusicOccasion): void {
    const list = this.tracks[occasion];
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
      .then(() => {
        // Hat der Anlass inzwischen gewechselt, wird dieses Stück gerade ausgeblendet. Dann nicht wieder lauter machen.
        if (this.current === audio) this.fade(audio, this.musicVolume());
      })
      .catch(() => {
        // Der Browser lässt noch keinen Ton zu. Beim nächsten Wechsel klappt es.
      });
  }

  /** Blendet ein Stück langsam auf die Ziellautstärke. */
  private fade(audio: HTMLAudioElement, target: number, done: () => void = () => {}, duration = FADE_MS): void {
    const from = audio.volume;
    const start = performance.now();
    // Beginnt ein neuer Übergang für dasselbe Stück, hört der alte auf.
    const turn = (this.fadeTurn.get(audio) ?? 0) + 1;
    this.fadeTurn.set(audio, turn);
    const step = (): void => {
      if (this.fadeTurn.get(audio) !== turn) return;
      const part = Math.min(1, (performance.now() - start) / duration);
      // Wurde inzwischen stumm geschaltet, bleibt es still.
      audio.volume = this.prefs.on || target === 0 ? from + (target - from) * part : 0;
      if (part < 1) window.setTimeout(step, 50);
      else done();
    };
    step();
  }
}
