// Startpunkt im Browser: Anmeldefenster, dann das Spiel.

import * as Phaser from 'phaser';
import { NAME_MAX_LENGTH, sanitizeName } from '../../shared/protocol.ts';
import { SeaScene } from './scenes/SeaScene.ts';
import { Session, loadLastName } from './session.ts';
import { BayPanel } from './bayPanel.ts';
import { MapPanel } from './mapPanel.ts';
import { PortPanel } from './portPanel.ts';
import { RankPanel } from './rankPanel.ts';
import { ScenePanel } from './scenePanel.ts';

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
      scene: [new SeaScene(session, trade, bay, map, scene, rank)],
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
    }
    notice.hidden = text === null;
    noticeText.textContent = text ?? '';
    noticeReload.hidden = !offerReload;
  },
});

const scene = new ScenePanel(session);
const trade = new PortPanel(session, scene);
const bay = new BayPanel(session);
const map = new MapPanel(session);
const rank = new RankPanel(session);

// Kurze Meldungen vom Server (Beute, versenkt, gesucht) oben in der Mitte.
const toasts = element<HTMLDivElement>('toasts');
const TOAST_MS = 7000;
session.onToast = (text) => {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = text;
  toasts.append(toast);
  while (toasts.querySelectorAll('.toast').length > 4) toasts.querySelector('.toast')?.remove();
  window.setTimeout(() => toast.remove(), TOAST_MS);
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
Object.assign(window, { piraten: { session, game: () => game } });
