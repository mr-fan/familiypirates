// Was im Spiel gesprochen wird (beim Fechten, an Land, auf See und als Signal) und in welcher Datei die Aufnahme liegt.
// Nur Texte und Namen, kein Browser: Auch tools/stimmen_erzeugen.mts und die Tests lesen das hier.
// Wer einen Text ändert, muss seine Aufnahme neu erzeugen (npx tsx tools/stimmen_erzeugen.mts).

import { FOE_VOICES, SIGNALS, SIGNAL_TEXT, type BossInfo, type CardGuest, type FoeVoice, type IslandInfo, type QuestsInfo, type Say, type SignalKind } from '../../shared/protocol.ts';

/** Die beiden Stimmen der Spieler. Sie heißen wie ihre Figuren. */
export const CAPTAIN_VOICES = ['kapitaen', 'kapitaenin'] as const;
export type CaptainVoice = (typeof CAPTAIN_VOICES)[number];
/** Wer an Land mit einem redet. */
export const LAND_VOICES = ['wirt', 'gouverneur', 'piratenkoenig', 'piratenkoenigin', 'haendlerin', 'schiffsbauer'] as const;
export type LandVoice = (typeof LAND_VOICES)[number];
/** Die verschollenen Verwandten. Sie heißen wie in data/events.json. */
export const RELATIVE_VOICES = ['grossvater', 'grossmutter', 'onkel', 'tante', 'schwester', 'bruder'] as const;
export type RelativeVoice = (typeof RELATIVE_VOICES)[number];
/** Wen man außer den Verwandten noch befreien kann (Sonderaufträge). */
export const CAPTIVE_VOICES = ['nichte', 'neffe', 'haendler'] as const;
export type Voice = FoeVoice | CaptainVoice | LandVoice | RelativeVoice | (typeof CAPTIVE_VOICES)[number] | CardGuest | 'papagei';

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

/**
 * Was Blackbeard und die Verwandten rufen, wenn auf See etwas Großes passiert. Der Server sagt mit
 * einer Meldung oder einem Szenenbild, wer dran ist (Say). Die Verwandten reden mit jedem, der
 * geholfen hat: Alles muss auch für Kapitäne passen, zu deren Familie sie nicht gehören.
 */
export const STORY_LINES: Partial<Record<Voice, Record<string, string[]>>> = {
  // Sonderaufträge: Wer um Hilfe bittet, der fliehende Pirat und die Gefangenen (rescues.ts, portPanel.ts).
  piratenkoenig: { entfuehrt: ['Schlechte Nachrichten! Jemand aus deiner Familie wurde entführt!'] },
  gouverneur: { entfuehrt_nichte: ['Hilf mir! Piraten haben meine Nichte entführt!'], entfuehrt_neffe: ['Hilf mir! Piraten haben meinen Neffen entführt!'] },
  haendlerin: { entfuehrt: ['Zu Hilfe! Piraten haben meinen Händler entführt!'] },
  rotbart: {
    flucht: ['Fang mich doch, du lahme Ente!', 'Volle Segel, Männer! Nichts wie weg hier!', 'Mich erwischt du nie!'],
    lahm: ['Oh nein! Meine schönen Segel!'],
  },
  nichte: { schiff: ['Hierher! Beeil dich, ein Schuh ist schon über Bord!'], befreit: ['Frei! Das war aufregender als jeder Ball!'] },
  neffe: { schiff: ['Zu Hilfe! Mir ist schon ganz schlecht vom Schaukeln!'], befreit: ['Gerettet! Aber verrate keinem, dass ich geweint habe!'] },
  haendler: { schiff: ['Rette mich! Ich zahle auch den vollen Preis!'], befreit: ['Tausend Dank! Meine Bücher haben sie auch durcheinandergebracht!'] },
  // Am Kartentisch (cardPanel.ts). Was die Gäste sagen, steht auch in ihrer Sprechblase.
  wirt: {
    karten_tafel: ['Lust auf eine Runde Schwarzer Pirat?'],
    karten_start: ['Die Karten sind gemischt! Viel Glück!', 'Wer den Piraten behält, bekommt einen Bart!'],
    karten_russ: ['Her mit dem Ruß! Jetzt wird gemalt!', 'So ein schöner schwarzer Bart!'],
  },
  karl: {
    setzt: ['Setz dich! Aber pass auf, ich spiele seit hundert Jahren!'],
    paar: ['Und zack, ein Paar!'],
    zieht: ['Dann zeig mal her!'],
    lockt: ['Nimm die da. Die ist gut. Ehrlich!'],
    fertig: ['Keine Karten mehr!'],
    gewonnen: ['Gewonnen! Ich bin eben ein alter Fuchs!'],
    verloren: ['Zum Klabautermann! Schon wieder der Pirat!'],
  },
  rieke: {
    setzt: ['Na, traust du dich?'],
    paar: ['Passt! Weg damit!'],
    zieht: ['Gib her, ich nehme eine!'],
    lockt: ['Diese hier würde ich nehmen!'],
    fertig: ['Tschüss, Karten!'],
    gewonnen: ['Gewonnen! Gegen mich hat keiner eine Chance!'],
    verloren: ['Was? Ich? Das will ich sofort noch mal spielen!'],
  },
  smutje: {
    setzt: ['Erst spielen wir, dann gibt es Pfannkuchen!'],
    paar: ['Zwei gleiche! Wie zwei Klößchen!'],
    zieht: ['Ich nehme mir mal eine.'],
    lockt: ['Probier doch mal diese!'],
    fertig: ['Alles aufgegessen!'],
    gewonnen: ['Gewonnen! Heute gibt es Nachtisch für alle!'],
    verloren: ['Oje! Jetzt habe ich einen Bart wie ein Besen!'],
  },
  viola: {
    setzt: ['Ich bitte um ein faires Spiel. Ein wenig Flunkern ist erlaubt.'],
    paar: ['Ein Pärchen. Wie hübsch.'],
    zieht: ['Du erlaubst?'],
    lockt: ['Ich empfehle dir diese Karte.'],
    fertig: ['Ich bin fertig. Und ihr?'],
    gewonnen: ['Gewonnen. Ganz ohne Eile.'],
    verloren: ['Der Bart steht mir ausgezeichnet, findest du nicht?'],
  },
  // Der Papagei begleitet die Rätsel am Schatzort (puzzlePanel.ts). Was er sagt, steht auch in seiner Sprechblase.
  papagei: {
    start_dig: ['Hier irgendwo muss es sein! Grab mal!', 'Kraaah! Ich sage dir, ob es heiß oder kalt ist!'],
    start_maze: ['Dunkel hier drin! Bleib bloß bei mir!', 'Immer der Fackel nach! Ich fliege hinterher!'],
    start_lock: ['Ein dickes Schloss! Das knacken wir!', 'Psst! Dreh ganz langsam und schau gut hin!'],
    kalt: ['Eiskalt! Brrr!', 'Kalt, kalt, kalt!', 'Brrr! Mir frieren die Federn ab!'],
    lau: ['Lauwarm! Such weiter!', 'Na ja! Ein kleines bisschen warm!'],
    warm: ['Warm! Du kommst näher!', 'Schön warm! Weiter so!'],
    heiss: ['Heiß, heiß, heiß!', 'Autsch, ist das heiß! Gleich daneben!'],
    waermer: ['Wärmer!', 'Ja, wärmer! Weiter so!'],
    kaelter: ['Kälter!', 'Kälter! Falsche Richtung!'],
    gleich: ['Nicht wärmer und nicht kälter!'],
    muenze: ['Eine Münze! Hübsch!', 'Klimper, klimper! Wie das glänzt!'],
    greift: ['Da wackelt was! Drück im richtigen Moment!'],
    sitzt: ['Klick! Der sitzt!', 'Prima! Und jetzt der nächste!'],
    daneben: ['Hoppla! Noch mal!', 'Knapp daneben! Das macht nichts!'],
    angebot: ['Soll ich dir helfen?'],
    hilfe_dig: ['Grab da, wo es glitzert!'],
    hilfe_maze: ['Folge den goldenen Punkten!'],
    hilfe_lock: ['Ich halte fest! Jetzt ist es leichter!'],
    schatz: ['Schatz! Schatz! Wir sind reich!', 'Kraaah! So viel Gold!'],
    gerettet: ['Gerettet! Kraaah! Gerettet!'],
  },
  blackbeard: {
    sichtung: ['Har har! Ich bin Blackbeard! Versteckt eure Schätze, ihr Landratten!'],
    angriff: ['Da bin ich wieder! Habt ihr mich vermisst?', 'Achtung, ihr Krümel! Blackbeard hat Hunger auf Beute!', 'Setzt die Segel, Männer! Heute wird geplündert!'],
    insel: ['Genug gespielt! Jetzt hole ich mir eure ganze Insel!', 'Blackbeard kommt mit allem, was er hat! Zieht euch warm an!'],
    beschuss: ['Klopf, klopf! Blackbeard ist da!', 'Alle Kanonen: Feuer!', 'Na, wackeln euch schon die Knie?'],
    pluendert: ['Har har! Alles meins! Bis zum nächsten Mal!', 'Vielen Dank für die Geschenke! Ich komme wieder!', 'Das war ja leichter als Kuchen essen!'],
    versenkt: ['Blubb! Mein schönes Schiff! Das gibt Ärger!', 'Na wartet! Ich komme wieder! Blubb, blubb!', 'Das war nur Glück! Wo ist mein Rettungsboot?'],
    besiegt: ['Na gut, ihr habt gewonnen! Die Karibik gehört euch. Kann mich jemand aus dem Wasser ziehen?'],
  },
  grossvater: {
    gefunden: ['Na endlich! Mein Bart ist schon bis zum Bauch gewachsen!', 'Da bist du ja! Ich habe schon jeder Kokosnuss einen Namen gegeben!'],
    bucht: ['Zeig mir dein Schiff! Das flicke ich im Handumdrehen!', 'Wo ist nur mein Hammer? Ach, der steckt ja in meinem Gürtel!'],
    hoehle: ['Hallo? Hier hinten! Aber tritt mir nicht auf den Bart!'],
    huette: ['Die Tür klemmt! Und mein Hammer liegt draußen!'],
    schiff: ['Hierher! Die können ja nicht einmal einen Knoten binden!'],
    fest: ['Auf die Familie! Wer tanzt mit mir?'],
  },
  grossmutter: {
    gefunden: ['Lass dich drücken! Hast du auch genug gegessen?', 'Da bist du ja! Und ohne Mütze, bei dem Wind!'],
    bucht: ['Ich habe das Lager aufgeräumt. Jetzt passt viel mehr hinein!', 'Ich habe Kekse gebacken. Nimm dir zwei!'],
    hoehle: ['Hier bin ich! Hast du dich auch warm angezogen?'],
    huette: ['Mach bitte auf! Ich muss dringend Kekse backen!'],
    schiff: ['Hier bin ich! Und sag den Lümmeln, sie sollen sich waschen!'],
    fest: ['Esst, Kinder, esst! Es ist genug für alle da!'],
  },
  onkel: {
    gefunden: ['Gerettet! Darauf einen Kokossaft!', 'Endlich Besuch! Leider sind mir die Kokosnüsse ausgegangen.'],
    bucht: ['Ich kenne die besten Matrosen der Karibik. Ein paar schlafen noch!', 'Setz dich! Ich erzähle dir von einem Fisch, der so groß war wie ein Wal!'],
    hoehle: ['Hierher! Ich habe mich nur ein kleines bisschen verlaufen!'],
    huette: ['Das Schloss ist ganz rostig! Hast du Öl dabei? Oder Kuchen?'],
    schiff: ['Hol mich hier raus! Die haben nur trockenen Zwieback!'],
    fest: ['Hoch die Becher! Heute gibt es Kokossaft für alle!'],
  },
  tante: {
    gefunden: ['Hurra, ein Schiff! Ich kann keine Krabben mehr sehen!', 'Du hast mich gefunden! Ich habe schon mit den Möwen geredet!'],
    bucht: ['Mein Garten wächst prächtig. Nur die Möwen klauen alles!', 'Frisch geerntet! Das habe ich dir ins Lager gelegt.'],
    hoehle: ['Juhu, hier drüben! Immer meiner Stimme nach!'],
    huette: ['Ich komme nicht raus! Die Krabben lachen schon über mich!'],
    schiff: ['Hilfe! Ich will zurück in meinen Garten!'],
    fest: ['So viele Lieben an einem Tisch! Mir kommen die Tränen!'],
  },
  schwester: {
    gefunden: ['Das hat ja gedauert! Bist du etwa rückwärts gesegelt?', 'Juhu! Ich wusste, dass du kommst!'],
    bucht: ['Ich habe deine Segel geflickt. Jetzt fliegst du übers Wasser!', 'Wettrennen bis zur Palme? Ich gewinne sowieso!'],
    hoehle: ['Hier bin ich! Beeil dich, sonst finde ich dich zuerst!'],
    huette: ['Beeil dich bitte! Hier drin ist es so langweilig!'],
    schiff: ['Schneller! Ich segle ja rückwärts besser als du!'],
    fest: ['Endlich sind wir alle wieder zusammen!'],
  },
  bruder: {
    gefunden: ['Bin ich froh, dich zu sehen! Hast du Kanonen dabei?', 'Da bist du ja! Ich habe dir eine halbe Kokosnuss aufgehoben!'],
    bucht: ['Laden, zielen, bumm! Ich zeige dir, wie es schneller geht!', 'Was? Sprich lauter! Ich stand zu lange neben der Kanone!'],
    hoehle: ['Hier! Hier! Hörst du mein Echo? Echo! Echo!'],
    huette: ['Soll ich die Tür sprengen? Nein? Na gut, dann du!'],
    schiff: ['Ziel auf die Segel! Aber nicht auf mich!'],
    fest: ['Achtung, jetzt kommt der Salut! Haltet euch die Ohren zu!'],
  },
};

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

export const landFile = (voice: Voice, kind: string, index: number): string => `${VOICE_DIR}/${voice}/${kind}_${index + 1}`;
export const taskFile = (key: string): string => `${VOICE_DIR}/piratenkoenigin/${key}`;
export const signalFile = (voice: CaptainVoice, kind: SignalKind): string => `${VOICE_DIR}/${voice}/signal_${kind}`;
export const tauntFile = (voice: FoeVoice, id: string): string => `${VOICE_DIR}/${voice}/spruch_${id}`;
export const answerFile = (voice: CaptainVoice, id: string): string => `${VOICE_DIR}/${voice}/antwort_${id}`;
export const reactionFile = (voice: FoeVoice, kind: 'lacht' | 'getroffen', index: number): string => `${VOICE_DIR}/${voice}/${kind}_${index + 1}`;
export const introFile = (voice: FoeVoice | CaptainVoice, index: number): string => `${VOICE_DIR}/${voice}/floskel_${index + 1}`;

/** Der Satz, der dran ist, mit seiner Datei. Null, wenn es dazu keine Aufnahme gibt (etwa bei einem neuen Verwandten). */
export function storyLine(who: string, kind: string, round: number): { file: string; text: string } | null {
  const lines = Object.hasOwn(STORY_LINES, who) ? (STORY_LINES[who as Voice]?.[kind] ?? []) : [];
  const index = turn(lines, round);
  const text = lines[index];
  return text === undefined ? null : { file: landFile(who as Voice, kind, index), text };
}

/** Alles, was zu einer Meldung gesprochen wird, der Reihe nach. Beim Fest redet die ganze Familie. */
export function storyFiles(say: Say): string[] {
  const speakers: readonly string[] = say.who === 'familie' ? RELATIVE_VOICES : [say.who];
  return speakers.flatMap((who) => storyLine(who, say.kind, say.turn)?.file ?? []);
}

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
  for (const [voice, kinds] of [...Object.entries(LAND_LINES), ...Object.entries(STORY_LINES)] as [Voice, Record<string, string[]>][]) {
    for (const [kind, texts] of Object.entries(kinds)) texts.forEach((text, i) => all.push({ file: landFile(voice, kind, i), voice, text }));
  }
  for (const [key, text] of Object.entries(taskTexts(names))) all.push({ file: taskFile(key), voice: 'piratenkoenigin', text });
  return all;
}
