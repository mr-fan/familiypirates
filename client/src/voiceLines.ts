// Was im Spiel gesprochen wird (beim Fechten, an Land und als Signal) und in welcher Datei die Aufnahme liegt.
// Nur Texte und Namen, kein Browser: Auch tools/stimmen_erzeugen.mts und die Tests lesen das hier.
// Wer einen Text ändert, muss seine Aufnahme neu erzeugen (npx tsx tools/stimmen_erzeugen.mts).

import { FOE_VOICES, SIGNALS, SIGNAL_TEXT, type BossInfo, type FoeVoice, type IslandInfo, type QuestsInfo, type SignalKind } from '../../shared/protocol.ts';

/** Die beiden Stimmen der Spieler. Sie heißen wie ihre Figuren. */
export const CAPTAIN_VOICES = ['kapitaen', 'kapitaenin'] as const;
export type CaptainVoice = (typeof CAPTAIN_VOICES)[number];
/** Wer an Land mit einem redet. */
export const LAND_VOICES = ['wirt', 'gouverneur', 'piratenkoenig', 'piratenkoenigin', 'haendlerin', 'schiffsbauer'] as const;
export type LandVoice = (typeof LAND_VOICES)[number];
export type Voice = FoeVoice | CaptainVoice | LandVoice;

/** Ordner unter client/public/assets. */
export const VOICE_DIR = 'stimmen';

/** Was der Gegner ruft, wenn er getroffen hat oder getroffen wurde. */
export const FOE_WINS = ['Ha! Das reimt sich nicht!', 'Haha! War das alles?', 'Pah! Da lachen ja die Möwen!'];
export const FOE_HIT = ['Autsch! Der saß!', 'Uff! Frechheit!', 'Aua! Na warte!', 'Oje, mein schöner Hut!'];

/**
 * Selbst gedichtete Sprüche haben keine Aufnahme. Dann ruft die Stimme eine Floskel (Idee des
 * Projektinhabers), und der Spruch steht zum Lesen in der Sprechblase.
 */
export const OWN_INTRO: Record<FoeVoice | CaptainVoice, string[]> = {
  kaufmann: ['Hör mal gut zu!', 'Das wollte ich schon immer mal sagen!', 'Ich habe da ein Angebot für dich!'],
  rotbart: ['Jetzt pass mal auf!', 'Hör mal zu, du Landratte!', 'Den hier kennst du noch nicht!'],
  offizier: ['Achtung, jetzt komme ich!', 'Stillgestanden und zugehört!', 'Hör gut zu, ich sage es nur einmal!'],
  admiral: ['Man höre und staune!', 'Ich bitte um Ruhe an Deck!', 'Lausche meinen edlen Worten!'],
  blackbeard: ['Spitz die Ohren, du Krümel!', 'Hör zu, wenn Blackbeard spricht!', 'Jetzt kommt ein ganz frecher Spruch!'],
  kapitaen: ['Darauf habe ich gewartet!', 'Pass auf, jetzt komme ich!', 'Und ich sage dir das hier!'],
  kapitaenin: ['Darauf habe ich gewartet!', 'Pass auf, jetzt komme ich!', 'Und ich sage dir das hier!'],
};

/**
 * Begrüßungen und Bemerkungen an Land. Sie sind nur Stimmung: Was man wissen muss, steht immer
 * auch auf einer Tafel. Alles muss zu Kapitän und Kapitänin passen.
 */
export const LAND_LINES = {
  wirt: {
    gruss: ['Willkommen in meiner Taverne!', 'Herein, herein! Setz dich ans Feuer!', 'Ahoi! Heute gibt es frische Fischsuppe!', 'Ach, du schon wieder! Dein Platz ist noch warm!'],
    crew: ['Kräftige Matrosen findest du an jedem Tisch!', 'Die da hinten suchen ein Schiff. Frag sie doch!', 'Das sind gute Leute! Nur ihr Gesang ist schrecklich.'],
    geruechte: ['Rück näher, das darf nicht jeder hören!', 'Hast du schon gehört?', 'Die Wände haben Ohren, aber ich habe Neuigkeiten!'],
    nichts: ['Heute gibt es nichts Neues. Komm später wieder.'],
    karte: ['Ich hätte da ein Stück einer alten Karte …'],
    karte_freund: ['Ich hätte da ein Stück einer alten Karte … Für dich zum halben Preis!'],
  },
  gouverneur: {
    gruss: ['Willkommen in meinem Haus!', 'Ein Gast von hoher See! Tritt näher!', 'Willkommen! Aber bitte keine Kanonen auf den Teppich!', 'Das Buffet ist eröffnet! Lass mir ein Hähnchen übrig!'],
    freund: ['Da ist ja mein Lieblingsgast!', 'Wie schön, dich zu sehen! Die ganze Stadt spricht von dir!', 'Für dich steht meine Tür immer offen!'],
    feind: ['Du traust dich noch hierher?', 'Wachen, passt gut auf! Und zählt nachher das Silberbesteck!', 'Mit dir habe ich noch ein Hühnchen zu rupfen!'],
    neuigkeit: ['Setz dich, ich habe etwas gehört …'],
    spende: ['Mit einer kleinen Spende könnte ich die Sache vergessen.'],
    auftrag: ['Ich habe da eine Aufgabe für dich!', 'Wer mir hilft, wird gut bezahlt!'],
    laeuft: ['Na, wie kommst du mit deinem Auftrag voran?'],
  },
  piratenkoenig: {
    gruss: ['Arrr! Willkommen im Piratennest!', 'Ahoi! Ein Platz an unserem Tisch ist immer frei!', 'Da bist du ja! Der Papagei hat schon nach dir gerufen!', 'Hier bist du unter Freunden!'],
    auftrag: ['Ich brauche jemanden mit Mut!', 'Hast du Zeit für ein kleines Abenteuer?'],
    laeuft: ['Na, wie läuft dein Abenteuer?'],
  },
  haendlerin: {
    gruss: ['Frische Ware, gute Preise!', 'Nur herein! Anschauen kostet nichts!', 'Was darf es heute sein?'],
    freund: ['Für dich mache ich einen besonderen Preis!'],
    gesucht: ['Gut, dass du kommst! Uns fehlt dringend etwas!'],
    zu: ['Bei uns wurde geplündert! Komm bitte später wieder.'],
  },
  schiffsbauer: {
    gruss: ['Na, wo drückt das Schiff?', 'Schönes Schiff! Aber da geht noch was!', 'Mit Hammer und Säge kriegen wir alles hin!', 'Vorsicht, frisch gestrichen!'],
  },
} satisfies Partial<Record<LandVoice, Record<string, string[]>>>;

/** Namen aus data/, die in den Aufgaben der Bande vorkommen. */
export interface TaskNames {
  boss: string;
  /** Die Ausbaustufen der gemeinsamen Festung. */
  fortress: string[];
}

/** Was die Piratenkönigin über die Aufgaben der Bande sagt. Genau so steht es auch auf der Tafel. */
export function taskTexts({ boss, fortress }: TaskNames): Record<string, string> {
  return {
    karte: 'Eine Schatzkarte ist in drei Teile zerrissen. Legt sie zusammen, dann teilen wir den Schatz!',
    hilferuf: 'Jemand ist gestrandet. Sein Hilferuf ist in drei Teile zerrissen. Bringt sie zusammen und holt ihn heim!',
    keine_karte: 'Im Augenblick ist keine Karte im Umlauf. Haltet die Ohren offen.',
    flotte: 'Eine Schatzflotte ist unterwegs! Allein ist sie zu stark. Stellt sie gemeinsam, die Beute wird geteilt.',
    keine_flotte: 'Die Schatzflotte lässt sich gerade nicht blicken. Rüstet eure Schiffe, sie kommt wieder.',
    boss_besiegt: `${boss} ist besiegt. Die Karibik gehört uns!`,
    boss_wartet: `${boss} lauert draußen auf See. Noch sind wir ihm zu unbedeutend. Sobald unsere Festung steht, kommt er.`,
    boss_angriff: `${boss} sammelt seine Flotte für den großen Angriff auf unsere Insel. Nur eine starke Festung hält ihm stand.`,
    boss_unterwegs: `${boss} macht die See unsicher und wird mit jedem Überfall stärker. Baut Mauern und Türme, und kommt einander zu Hilfe!`,
    festung_fertig: 'Unsere Festung steht. Gut gemacht, Piratenbande!',
    ...Object.fromEntries(fortress.map((name, i) => [`festung_${i + 1}`, `Unsere Festung braucht euch: Die nächste Stufe heißt ${name}. Zahlt ein, was ihr entbehren könnt.`])),
  };
}

/** Welche Aufgaben gerade gelten, in der Reihenfolge der Tafel. */
export function currentTasks(quests: Pick<QuestsInfo, 'hunt' | 'fleet'>, boss: Pick<BossInfo, 'state' | 'waitsFor' | 'level' | 'maxLevel'>, island: Pick<IslandInfo, 'level' | 'need'> | null): string[] {
  const keys = [
    quests.hunt ? (quests.hunt.kind === 'family' ? 'hilferuf' : 'karte') : 'keine_karte',
    quests.fleet ? 'flotte' : 'keine_flotte',
    boss.state === 'defeated' ? 'boss_besiegt' : boss.waitsFor === 'fortress' ? 'boss_wartet' : boss.level >= boss.maxLevel ? 'boss_angriff' : 'boss_unterwegs',
  ];
  if (island) keys.push(island.need ? `festung_${island.level + 1}` : 'festung_fertig');
  return keys;
}

export const landFile = (voice: LandVoice, kind: string, index: number): string => `${VOICE_DIR}/${voice}/${kind}_${index + 1}`;
export const taskFile = (key: string): string => `${VOICE_DIR}/piratenkoenigin/${key}`;
export const signalFile = (voice: CaptainVoice, kind: SignalKind): string => `${VOICE_DIR}/${voice}/signal_${kind}`;
export const tauntFile = (voice: FoeVoice, id: string): string => `${VOICE_DIR}/${voice}/spruch_${id}`;
export const answerFile = (voice: CaptainVoice, id: string): string => `${VOICE_DIR}/${voice}/antwort_${id}`;
export const reactionFile = (voice: FoeVoice, kind: 'lacht' | 'getroffen', index: number): string => `${VOICE_DIR}/${voice}/${kind}_${index + 1}`;
export const introFile = (voice: FoeVoice | CaptainVoice, index: number): string => `${VOICE_DIR}/${voice}/floskel_${index + 1}`;

/** Runde für Runde der nächste Eintrag, dann wieder von vorn. */
export function turn<T>(list: readonly T[], round: number): number {
  return list.length > 0 ? round % list.length : 0;
}

export interface Recording {
  /** Pfad unter client/public/assets, ohne Endung. */
  file: string;
  voice: Voice;
  text: string;
}

/** Alle Aufnahmen, die es geben muss. */
export function recordings(foes: { voice: FoeVoice; levels: number[] }[], sayings: { id: string; level: number; taunt: string; answer: string }[], names: TaskNames): Recording[] {
  const all: Recording[] = [];
  for (const voice of FOE_VOICES) {
    const levels = new Set(foes.filter((foe) => foe.voice === voice).flatMap((foe) => foe.levels));
    for (const one of sayings) if (levels.has(one.level)) all.push({ file: tauntFile(voice, one.id), voice, text: one.taunt });
    FOE_WINS.forEach((text, i) => all.push({ file: reactionFile(voice, 'lacht', i), voice, text }));
    FOE_HIT.forEach((text, i) => all.push({ file: reactionFile(voice, 'getroffen', i), voice, text }));
  }
  for (const voice of CAPTAIN_VOICES) for (const one of sayings) all.push({ file: answerFile(voice, one.id), voice, text: one.answer });
  for (const voice of [...FOE_VOICES, ...CAPTAIN_VOICES]) OWN_INTRO[voice].forEach((text, i) => all.push({ file: introFile(voice, i), voice, text }));
  for (const voice of CAPTAIN_VOICES) for (const kind of SIGNALS) all.push({ file: signalFile(voice, kind), voice, text: SIGNAL_TEXT[kind] });
  for (const [voice, kinds] of Object.entries(LAND_LINES) as [LandVoice, Record<string, string[]>][]) {
    for (const [kind, texts] of Object.entries(kinds)) texts.forEach((text, i) => all.push({ file: landFile(voice, kind, i), voice, text }));
  }
  for (const [key, text] of Object.entries(taskTexts(names))) all.push({ file: taskFile(key), voice: 'piratenkoenigin', text });
  return all;
}
