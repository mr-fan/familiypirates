// Startpunkt im Browser: Anmeldefenster, dann das Spiel.

import * as Phaser from 'phaser';
import { NAME_MAX_LENGTH, SIGNALS, SIGNAL_TEXT, sanitizeName, type Say, type ScenePicture } from '../../shared/protocol.ts';
import { SeaScene } from './scenes/SeaScene.ts';
import { Session, loadLastName } from './session.ts';
import { Sound, type EffectName } from './sound.ts';
import { BayPanel } from './bayPanel.ts';
import { MarketHint, RaceBanner } from './contractBoard.ts';
import { ChartPanel } from './chartPanel.ts';
import { ExamCard } from './examCard.ts';
import { FencePanel } from './fencePanel.ts';
import { PuzzlePanel } from './puzzlePanel.ts';
import { CardPanel } from './cardPanel.ts';
import { HideoutHint } from './hideoutHint.ts';
import { LogPanel } from './logPanel.ts';
import { MapPanel } from './mapPanel.ts';
import { MenuPanel } from './menuPanel.ts';
import { applyPrefs, prefs } from './prefs.ts';
import { PortPanel } from './portPanel.ts';
import { RankPanel } from './rankPanel.ts';
import { ScenePanel } from './scenePanel.ts';
import { signalFile, storyFiles } from './voiceLines.ts';

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Element #${id} fehlt in index.html.`);
  return found as T;
}

const login = element<HTMLDivElement>('login');
const form = element<HTMLFormElement>('login-form');
const nameInput = element<HTMLInputElement>('name');
const loginButton = element<HTMLButtonElement>('login-button');
const loginError = element<HTMLParagraphElement>('login-error');
const notice = element<HTMLDivElement>('notice');
const noticeText = element<HTMLParagraphElement>('notice-text');
const noticeReload = element<HTMLButtonElement>('notice-reload');

let game: Phaser.Game | null = null;

const session = new Session({
  onStart() {
    login.hidden = true;
    map.start();
    rank.start();
    toolbar.hidden = false;
    signalBar.hidden = false;
    // Das Spiel beginnt nach einem Klick auf "In See stechen": Jetzt darf der Browser Ton abspielen.
    sound.start(session.music);
    game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#9bdcf5',
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: window.innerWidth,
        height: window.innerHeight,
      },
      // Ton kommt in einer späteren Etappe.
      audio: { noAudio: true },
      banner: false,
      disableContextMenu: true,
      scene: [new SeaScene(session, trade, bay, map, scene, rank, sound, menu, hideout, chart, logbook, market, fence, puzzle, cards)],
    });
  },
  onLoginError(text) {
    loginError.textContent = text;
    loginButton.disabled = false;
    nameInput.disabled = false;
    nameInput.focus();
  },
  onNotice(text, offerReload) {
    // Ohne Verbindung geht es zurück aufs Schiff.
    if (text !== null) {
      trade.close();
      bay.close();
      map.close();
      rank.close();
      menu.close();
      chart.close();
      logbook.close();
      fence.close();
      puzzle.close();
      cards.close();
    }
    notice.hidden = text === null;
    noticeText.textContent = text ?? '';
    noticeReload.hidden = !offerReload;
  },
});

const scene = new ScenePanel(session);
// Ton: Musik je nach Anlass, Geräusche und Stimmen. Der Schalter im Menü macht alles stumm.
const sound = new Sound();
const trade = new PortPanel(session, scene, sound);
const bay = new BayPanel(session);
const map = new MapPanel(session);
const hideout = new HideoutHint(session);
const market = new MarketHint(session);
new RaceBanner(session);
// Hilfen: große Seekarte mit Preisbuch, Logbuch zum Nachlesen, Kapitänsprüfung für den Einstieg.
const chart = new ChartPanel(session);
const logbook = new LogPanel(session);
new ExamCard(session);

// Signale an die anderen: ein Knopf je Ruf. Die Tasten 1 bis 4 tun dasselbe (siehe SeaScene).
const signalBar = element<HTMLDivElement>('signals');
SIGNALS.forEach((kind, index) => {
  const node = document.createElement('button');
  node.type = 'button';
  node.dataset.signal = kind;
  node.title = `Allen Kapitänen zurufen: ${SIGNAL_TEXT[kind]}`;
  const key = document.createElement('kbd');
  key.textContent = String(index + 1);
  node.append(key, SIGNAL_TEXT[kind]);
  node.addEventListener('click', () => session.signal(kind));
  signalBar.append(node);
});
session.onSignal = (signal) => {
  const mine = signal.from === session.selfId;
  const text = mine ? `Du rufst: ${SIGNAL_TEXT[signal.kind]}` : `${signal.name} ruft: ${SIGNAL_TEXT[signal.kind]}`;
  // Ein Hilferuf läutet die Glocke, alles andere klingt freundlich.
  showToast(text, signal.kind === 'help' && !mine ? 'bell' : 'notice');
  // Wer gerade ficht oder jemandem zuhört, wird nicht unterbrochen. Die Meldung ist trotzdem zu lesen.
  if (!fence.isOpen && !sound.isSpeaking) sound.speak(signalFile(signal.female ? 'kapitaenin' : 'kapitaen', signal.kind));
};

// Nach einem Klick auf ein Symbol oder ein Signal gehört die Tastatur wieder dem Schiff.
// Sonst würde die Leertaste den Knopf noch einmal drücken, statt zu feuern.
for (const button of document.querySelectorAll<HTMLButtonElement>('#toolbar button, #signals button')) {
  button.addEventListener('click', () => button.blur());
}

// Logbuch und Rangliste teilen sich ein Symbol und zwei Reiter. Das Symbol öffnet, was zuletzt zu sehen war.
type JournalTab = 'rank' | 'log' | 'status' | 'family' | 'sayings';
let journalTab: JournalTab = 'rank';
function showJournal(tab: JournalTab): void {
  journalTab = tab;
  if (tab === 'rank') {
    logbook.close();
    if (!rank.isOpen) rank.toggle();
  } else {
    rank.close();
    logbook.show(tab);
  }
}
element<HTMLButtonElement>('journal-button').addEventListener('click', () => {
  if (rank.isOpen || logbook.isOpen) {
    rank.close();
    logbook.close();
  } else showJournal(journalTab);
});
// In der eigenen Bucht führt ein Schild zum Stammbaum: Dort wohnt die gerettete Familie.
bay.onFamily = () => showJournal('family');
for (const tab of document.querySelectorAll<HTMLButtonElement>('.journal-tabs button')) {
  tab.addEventListener('click', () => {
    const wanted = tab.dataset.journal;
    showJournal(wanted === 'log' || wanted === 'status' || wanted === 'family' || wanted === 'sayings' ? wanted : 'rank');
  });
}
const rank = new RankPanel(session);

// Das Einstellungsmenü. Was dort für diesen Rechner gewählt ist, gilt von Anfang an.
const menu = new MenuPanel(session, sound);
applyPrefs();
// Entern und Fechten. Beginnt ein Kampf, gehen alle anderen Fenster zu.
const fence = new FencePanel(session, sound);
// Das Rätsel am Schatzort. Dafür gilt dasselbe.
const puzzle = new PuzzlePanel(session, sound);
// Der Kartentisch liegt über der Taverne. Sie bleibt offen, nur die Bücher gehen zu.
const cards = new CardPanel(session, sound);
cards.onOpen = () => {
  scene.hold(true);
  for (const window of [map, rank, menu, chart, logbook]) window.close();
};
fence.onClose = puzzle.onClose = cards.onClose = () => scene.hold(false);
fence.onOpen = puzzle.onOpen = () => {
  // Szenenbilder warten, bis Kampf oder Rätsel vorbei sind.
  scene.hold(true);
  trade.close();
  bay.close();
  map.close();
  rank.close();
  menu.close();
  chart.close();
  logbook.close();
};
// Die Symbolleiste unten rechts. Ton an und aus gibt es nur noch im Menü.
const toolbar = element<HTMLDivElement>('toolbar');
// Szenenbilder: Gefahr läutet die Glocke, Schatz und Verwandte haben ihr eigenes Geräusch.
// Beim Sieg über Blackbeard hat der Untergang seines Schiffs schon geklungen. Der Rest bekommt einen Tusch.
const SCENE_SOUND: Partial<Record<ScenePicture, EffectName | null>> = {
  piratenangriff: 'bell',
  blackbeard: 'bell',
  schatzflotte: 'bell',
  schatzsuche: 'treasure',
  verwandte_frau: 'relative',
  verwandter_mann: 'relative',
  sieg: null,
  entfuehrt_familie: 'bell',
  entfuehrt_nichte: 'bell',
  entfuehrt_neffe: 'bell',
  entfuehrt_haendler: 'bell',
  rettung_frau: 'relative',
  rettung_mann: 'relative',
  wettrennen: 'bell',
};
scene.onShow = (shown) => {
  // Auch was auf einem Szenenbild stand, lässt sich im Logbuch nachlesen.
  logbook.add(`${shown.title} ${shown.text}`);
  // Jeder gefundene Verwandte hat sein eigenes Bild, aber alle denselben Klang.
  const noise = /^(gefunden|befreit)_/.test(shown.picture) ? 'relative' : shown.picture in SCENE_SOUND ? SCENE_SOUND[shown.picture] : 'success';
  if (noise) sound.play(noise);
  if (shown.say) tell(shown.say, true);
};

// Blackbeard und die Verwandten melden sich zu Wort, kurz nach Glocke oder Tusch.
// Beim Fechten bleiben sie still. Zu einem Szenenbild dürfen sie jeden unterbrechen, bei einer Meldung niemanden.
const TELL_AFTER_MS = 1200;
/** Der Klang, wenn jemand gefunden ist, dauert länger. */
const TELL_AFTER_FOUND_MS = 2800;
let tellTimer = 0;
let sceneTalks = false;
function tell(say: Say, withScene: boolean): void {
  const files = storyFiles(say);
  const [first, ...rest] = files;
  if (first === undefined) return;
  sound.prepareVoices(files);
  window.clearTimeout(tellTimer);
  sceneTalks = withScene;
  tellTimer = window.setTimeout(() => {
    if (fence.isOpen || (!withScene && sound.isSpeaking)) return;
    sound.speak(first, rest);
  }, say.kind === 'gefunden' || say.kind === 'befreit' ? TELL_AFTER_FOUND_MS : TELL_AFTER_MS);
}
// Wer das Bild wegklickt, will nicht weiter zuhören.
scene.onHide = () => {
  if (!sceneTalks) return;
  sceneTalks = false;
  window.clearTimeout(tellTimer);
  sound.hush();
};
// Im Stammbaum reden die Gefundenen, wenn man sie anklickt.
logbook.onTalk = (file) => sound.speak(file);
logbook.onClose = () => {
  if (sound.state.voice?.includes('/bucht_')) sound.hush();
};

// Jedes Fenster der Symbolleiste hat sein eigenes Geräusch beim Öffnen, egal ob per Klick oder Taste.
// Rangliste und Logbuch sind zwei Fenster hinter einem Symbol: Wer nur den Reiter wechselt, hört nichts.
const WINDOW_SOUNDS: { ids: string[]; noise: EffectName }[] = [
  { ids: ['chart'], noise: 'menuChart' },
  { ids: ['ranking', 'logbook'], noise: 'menuLog' },
  { ids: ['map'], noise: 'menuCargo' },
  { ids: ['settings'], noise: 'menuSettings' },
];
for (const entry of WINDOW_SOUNDS) {
  const nodes = entry.ids.map((id) => element<HTMLDivElement>(id));
  let wasOpen = false;
  const watcher = new MutationObserver(() => {
    const open = nodes.some((node) => !node.hidden);
    if (open && !wasOpen) sound.play(entry.noise);
    wasOpen = open;
  });
  for (const node of nodes) watcher.observe(node, { attributes: true, attributeFilter: ['hidden'] });
}
// Jeder Klick auf einen Knopf klickt auch hörbar.
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest('button') : null;
  // Die Symbole unten rechts klicken nicht: Dort erklingt das Geräusch des Fensters.
  if (target && !target.disabled && !target.closest('#toolbar')) sound.play(target.classList.contains('panel-close') ? 'close' : 'click');
});
session.onFailed(() => sound.play('error'));
// Münzen klingeln, wenn Gold dazukommt.
let lastGold: number | null = null;
session.onYou(() => {
  // Beim Lohn für einen Auftrag klimpert der Beutel schon.
  if (lastGold !== null && session.you.gold > lastGold && performance.now() - paidAt > 500) sound.play('coin');
  lastGold = session.you.gold;
});
// Die Schiffsglocke läutet, wenn der böse Pirat Kurs auf ein Ziel nimmt.
let lastBoss = session.boss.state;
session.onBoss(() => {
  if (session.boss.state === 'sailing' && lastBoss !== 'sailing') sound.play('bell');
  lastBoss = session.boss.state;
});

// Kurze Meldungen vom Server (Beute, versenkt, gesucht) oben in der Mitte.
const toasts = element<HTMLDivElement>('toasts');
const TOAST_MS = 7000;
/** Lange Meldungen (ein Szenentext ohne Bild) bleiben länger stehen. */
const LONG_TOAST_LENGTH = 140;
// Beim Auffischen platscht und klappert es schon (siehe SeaScene), da stört der Ton der Meldung.
// Ein erfüllter Auftrag und der Start der Wettfahrt haben ihr eigenes Geräusch.
let paidAt = -Infinity;
session.onToast = (text, say) => {
  if (say) tell(say, false);
  const paid = text.startsWith('Auftrag erfüllt') || text.includes('ist gerettet! Alle Helfer');
  if (paid) paidAt = performance.now();
  showToast(text, text.includes('aus dem Meer gefischt') ? null : paid ? 'contractDone' : text.startsWith('Los! ') ? 'raceStart' : text.startsWith('Räuber voraus') ? 'bell' : 'notice');
};
function showToast(text: string, noise: EffectName | null): void {
  if (noise) sound.play(noise);
  logbook.add(text);
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = text;
  toasts.append(toast);
  while (toasts.querySelectorAll('.toast').length > 4) toasts.querySelector('.toast')?.remove();
  const factor = (prefs.longToasts ? 2 : 1) * (text.length > LONG_TOAST_LENGTH ? 2 : 1);
  window.setTimeout(() => toast.remove(), TOAST_MS * factor);
};

nameInput.maxLength = NAME_MAX_LENGTH;
nameInput.value = loadLastName();
nameInput.select();

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = sanitizeName(nameInput.value);
  if (name === null) {
    loginError.textContent = 'Bitte gib einen Namen ein.';
    return;
  }
  loginError.textContent = '';
  loginButton.disabled = true;
  nameInput.disabled = true;
  session.start(name);
});

noticeReload.addEventListener('click', () => window.location.reload());

// Zum Nachsehen in der Browser-Konsole und für automatische Tests.
Object.assign(window, { piraten: { session, sound, menu, prefs, fence, puzzle, cards, game: () => game } });
