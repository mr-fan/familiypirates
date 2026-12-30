// Das Einstellungsmenü: Anzeige und Ton für den eigenen Rechner, Statistik,
// und für den Spielleiter Schwierigkeit, neues Spiel und Spielstände.
// Ansehen darf jeder. Ändern darf nur, wer die Spielleiter-Zahl kennt:
// Das prüft der Server, hier werden die Knöpfe nur passend ein- und ausgeschaltet.

import {
  MAX_SLOTS,
  SETTING_KEYS,
  SETTING_RANGES,
  SLOT_NAME_MAX_LENGTH,
  type CampaignLength,
  type CaptainStats,
  type SlotInfo,
} from '../../shared/protocol.ts';
import { SETTING_LABELS, dateText, durationText, milesText, settingValueText, shotsText } from './menuText.ts';
import { prefs, savePrefs, type SceneMode } from './prefs.ts';
import type { Session } from './session.ts';
import { CLOSE_SOUNDS, type Sound } from './sound.ts';

/** Die Zeilen des Abspanns im Menü. */
const CREDITS = [
  'Soundeffekte: elevenlabs.io',
  'Musik: AlkaKrab',
  'Klicks und Treffer, Schiffe und Inseln: Kenney (kenney.nl)',
  'Bilder von Fechtkampf, Rätseln, Kartenspiel und Sonderaufträgen: erzeugt mit Nano Banana 3',
  'Stimmen: künstlich erzeugt mit Gemini 3.8 Flash TTS',
  'Küstenlinien: Natural Earth',
  'Schriften der Karte zum Ausdrucken: Igino Marini, Rodrigo Fuenzalida, Nicolas Massi',
  'Spieltechnik: Phaser',
];
import { flagImage } from './flagArt.ts';
import { ShipTab } from './shipTab.ts';
import { button, element, make } from './ui.ts';
import { introFile } from './voiceLines.ts';

const TABS = [
  { id: 'display', name: 'Anzeige und Ton', gm: false },
  { id: 'ship', name: 'Mein Schiff', gm: false },
  { id: 'stats', name: 'Statistik', gm: false },
  { id: 'level', name: 'Schwierigkeit', gm: true },
  { id: 'new', name: 'Neues Spiel', gm: true },
  { id: 'slots', name: 'Spielstände', gm: true },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** Eine Rückfrage, bevor etwas nicht mehr rückgängig zu machen ist. */
type Question = { kind: 'fresh' | 'campaign' } | { kind: 'load' | 'delete'; slot: SlotInfo };

/** So oft holt das Fenster die Statistik neu, solange sie zu sehen ist (Millisekunden). */
const STATS_REFRESH_MS = 5000;

export class MenuPanel {
  /** Wird aufgerufen, wenn sich eine Einstellung für diesen Rechner geändert hat. */
  onPrefs: () => void = () => {};
  private readonly session: Session;
  private readonly sound: Sound;
  private readonly panel = element<HTMLDivElement>('settings');
  private readonly tabs = element<HTMLDivElement>('settings-tabs');
  private readonly body = element<HTMLDivElement>('settings-body');
  private readonly message = element<HTMLParagraphElement>('settings-message');
  private readonly gmRow = element<HTMLFormElement>('settings-gm');
  private readonly gmText = element<HTMLSpanElement>('settings-gm-text');
  private readonly pin = element<HTMLInputElement>('settings-pin');
  private readonly gmButton = element<HTMLButtonElement>('settings-gm-button');
  private readonly openButton = element<HTMLButtonElement>('menu-button');
  private readonly shipTab: ShipTab;
  private open = false;
  private tab: TabId = 'display';
  private shownTab: TabId | null = null;
  private question: Question | null = null;
  /** Was im Bereich "Neues Spiel" gerade angekreuzt ist. */
  private chosen: { gold: number; ship: string; campaign: CampaignLength } | null = null;
  /** Der Name für den nächsten Spielstand, solange er getippt wird. */
  private slotName = '';

  constructor(session: Session, sound: Sound) {
    this.session = session;
    this.sound = sound;
    this.shipTab = new ShipTab(session);
    this.openButton.addEventListener('click', () => this.toggle());
    element<HTMLButtonElement>('settings-close').addEventListener('click', () => this.close());
    this.gmRow.addEventListener('submit', (event) => {
      event.preventDefault();
      this.showMessage('');
      if (session.gm) session.lock();
      else if (/^[0-9]{4}$/.test(this.pin.value)) session.unlock(this.pin.value);
      else this.showMessage('Die Spielleiter-Zahl hat vier Ziffern.');
      this.pin.value = '';
    });
    session.onMenu(() => this.render());
    session.onYou(() => {
      if (this.open && this.tab === 'ship') this.shipTab.refresh();
    });
    session.onRanking(() => {
      if (this.open && this.tab === 'ship') this.shipTab.refresh();
      if (this.tab === 'level') this.render();
    });
    session.onFailed((text) => {
      if (this.open) this.showMessage(text);
    });
    sound.onChange = ((before) => () => {
      before();
      if (this.tab === 'display') this.render();
    })(sound.onChange);
    // Solange das Fenster offen ist, gehören die Tasten ihm (siehe SeaScene).
    document.addEventListener('keydown', (event) => {
      if (!this.open || event.code !== 'Escape') return;
      event.preventDefault();
      if (this.question) {
        this.question = null;
        this.render();
      } else this.close();
    });
    window.setInterval(() => {
      if (this.open && this.tab === 'stats') session.requestStats();
    }, STATS_REFRESH_MS);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Taste Esc auf See oder Klick auf das Steuerrad. */
  toggle(): void {
    if (this.open) {
      this.close();
      return;
    }
    if (this.session.phase !== 'playing') return;
    this.open = true;
    this.panel.hidden = false;
    this.showMessage('');
    this.select(this.tab);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.question = null;
    this.panel.hidden = true;
  }

  private select(tab: TabId): void {
    this.tab = tab;
    this.shownTab = null;
    this.question = null;
    this.showMessage('');
    if (tab === 'stats') this.session.requestStats();
    if (tab === 'slots') this.session.requestSlots();
    this.render();
  }

  private showMessage(text: string): void {
    this.message.textContent = text;
    this.message.hidden = text === '';
  }

  private render(): void {
    if (!this.open) return;
    const session = this.session;
    this.tabs.replaceChildren(
      ...TABS.map((tab) => {
        const node = button(tab.name, true, () => this.select(tab.id));
        node.classList.toggle('active', tab.id === this.tab);
        return node;
      }),
    );

    // Die Zeile für den Spielleiter gibt es nur in seinen Bereichen.
    const needsGm = TABS.find((tab) => tab.id === this.tab)?.gm ?? false;
    this.gmRow.hidden = !needsGm;
    this.gmRow.classList.toggle('unlocked', session.gm);
    this.gmText.textContent = session.gm
      ? 'Du bist Spielleiter und kannst hier alles ändern.'
      : `Ansehen darf jeder. Ändern kann nur, wer die Spielleiter-Zahl kennt.${session.gmText ? ` ${session.gmText}` : ''}`;
    this.pin.hidden = session.gm;
    this.gmButton.textContent = session.gm ? 'Abmelden' : 'Freischalten';

    // Der Bereich hält sich selbst auf dem Laufenden. So geht beim Tippen des Namens nichts verloren.
    if (this.tab === 'ship') {
      if (this.shownTab !== 'ship') this.body.replaceChildren(this.shipTab.open());
      this.shownTab = 'ship';
      return;
    }

    const parts =
      this.tab === 'display'
        ? this.renderDisplay()
        : this.tab === 'stats'
          ? this.renderStats()
          : this.tab === 'level'
            ? this.renderLevel()
            : this.tab === 'new'
              ? this.renderNew()
              : this.renderSlots();
    // Kommt eine Meldung vom Server, während jemand liest, soll die Seite nicht nach oben springen.
    const top = this.shownTab === this.tab ? this.body.scrollTop : 0;
    this.shownTab = this.tab;
    this.body.replaceChildren(...parts);
    this.body.scrollTop = top;
  }

  // -------------------------------------------------------------------------
  // Anzeige und Ton: nur für diesen Rechner
  // -------------------------------------------------------------------------

  private check(label: string, text: string, checked: boolean, enabled: boolean, onChange: (on: boolean) => void): HTMLLabelElement {
    const row = make('label', '', 'set-check');
    const box = make('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.disabled = !enabled;
    box.addEventListener('change', () => onChange(box.checked));
    const words = make('span');
    words.append(make('strong', label), make('small', text));
    row.append(box, words);
    return row;
  }

  private choice<T extends string | number>(name: string, options: { value: T; label: string; text?: string }[], current: T, enabled: boolean, onChange: (value: T) => void): HTMLDivElement {
    const group = make('div', '', 'set-choice');
    for (const option of options) {
      const row = make('label');
      const radio = make('input');
      radio.type = 'radio';
      radio.name = name;
      radio.checked = option.value === current;
      radio.disabled = !enabled;
      radio.addEventListener('change', () => onChange(option.value));
      const words = make('span');
      words.append(make('strong', option.label));
      if (option.text) words.append(make('small', option.text));
      row.append(radio, words);
      group.append(row);
    }
    return group;
  }

  private volume(label: string, kind: 'music' | 'effects' | 'voices' | 'sea'): HTMLLabelElement {
    const row = make('label', '', 'set-slider');
    const value = make('output', `${Math.round(this.sound.prefs[kind] * 100)} %`);
    const slider = make('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.value = String(Math.round(this.sound.prefs[kind] * 100));
    slider.disabled = !this.sound.prefs.on;
    slider.addEventListener('input', () => {
      this.sound.setVolume(kind, Number(slider.value) / 100);
      value.textContent = `${slider.value} %`;
    });
    // Zum Probehören: ein Klick, sobald der Regler losgelassen wird.
    if (kind === 'effects') slider.addEventListener('change', () => this.sound.play('coin'));
    if (kind === 'sea') slider.addEventListener('change', () => this.sound.play('sail'));
    if (kind === 'voices') slider.addEventListener('change', () => this.sound.speak(introFile('rotbart', 0)));
    row.append(make('strong', label), slider, value);
    return row;
  }

  private renderDisplay(): HTMLElement[] {
    const changed = (): void => {
      savePrefs();
      this.onPrefs();
    };
    const sound = make('section');
    sound.append(
      make('h3', 'Ton'),
      this.check('Ton an', 'Schaltet Musik, Geräusche und Stimmen zusammen ein oder aus.', this.sound.prefs.on, true, () => this.sound.toggle()),
      this.volume('Musik', 'music'),
      this.volume('Geräusche', 'effects'),
      this.volume('Meer', 'sea'),
      this.volume('Stimmen', 'voices'),
      make('p', 'Meer: Wellen, knarrendes Holz und flatternde Segel auf See.', 'set-note'),
      make('p', 'Beim Fechten, an Land und bei Signalen wird laut gesprochen. Ganz links bleiben alle still.', 'set-note'),
      make('p', 'Ton beim Zuklappen eines Fensters. Ein Klick spielt ihn zur Probe.', 'set-note'),
      this.choice(
        'close-sound',
        CLOSE_SOUNDS.map((one) => ({ value: one.id, label: one.label })),
        this.sound.prefs.close,
        this.sound.prefs.on,
        (id) => this.sound.setCloseSound(id),
      ),
    );
    if (!this.sound.hasMusic) sound.append(make('p', 'Auf diesem Server liegt keine Musik. Wie sie dazukommt, steht in der Anleitung.', 'later'));

    const display = make('section');
    display.append(
      make('h3', 'Anzeige'),
      this.check('Große Schrift', 'Meldungen, Hinweise, Rangliste, Schatzkarte und dieses Menü sind leichter zu lesen.', prefs.bigText, true, (on) => {
        prefs.bigText = on;
        changed();
      }),
      this.check('Meldungen bleiben länger stehen', 'Doppelt so lange, damit auch Leseanfänger mitkommen.', prefs.longToasts, true, (on) => {
        prefs.longToasts = on;
        changed();
      }),
      this.check('Tastenhilfe', 'Die Zeile mit den Tasten am unteren Bildrand. Sie braucht einen breiten Bildschirm.', prefs.keyHelp, true, (on) => {
        prefs.keyHelp = on;
        changed();
      }),
      this.check('Weniger Effekte', 'Für ältere Rechner: kein Kielwasser, weniger Einschläge, Bilder ohne Bewegung.', prefs.fewEffects, true, (on) => {
        prefs.fewEffects = on;
        changed();
      }),
    );

    const scenes = make('section');
    scenes.append(
      make('h3', 'Szenenbilder'),
      make('p', 'Die großen Bilder bei besonderen Ereignissen, zum Beispiel wenn ein Schatz gefunden wird.'),
      this.choice<SceneMode>(
        'scenes',
        [
          { value: 'always', label: 'Immer zeigen' },
          { value: 'first', label: 'Nur beim ersten Mal', text: 'Danach kommt der Text als kurze Meldung.' },
          { value: 'off', label: 'Nie zeigen', text: 'Der Text kommt immer als kurze Meldung.' },
        ],
        prefs.scenes,
        true,
        (value) => {
          prefs.scenes = value;
          changed();
        },
      ),
    );
    // Der Abspann: wem das Spiel seine Bilder und Töne verdankt.
    const credits = make('section', '', 'set-credits');
    credits.append(make('h3', 'Abspann'));
    for (const line of CREDITS) credits.append(make('p', line));
    // Gehört zum Kapitän, nicht zum Rechner: Der Server merkt es sich im Spielstand.
    const captain = make('section');
    captain.append(
      make('h3', 'Dein Kapitän'),
      make('p', 'Bist du Kapitän oder Kapitänin? Das gilt für deinen Kapitän auf jedem Rechner. Davon hängt ab, wer beim Entern ficht und wer auf dem Bild vom Familienfest in der Mitte steht.'),
      this.choice<'mann' | 'frau'>(
        'captain',
        [
          { value: 'mann', label: 'Kapitän' },
          { value: 'frau', label: 'Kapitänin' },
        ],
        this.session.you.female ? 'frau' : 'mann',
        true,
        (value) => this.session.setCaptain(value === 'frau'),
      ),
    );
    return [captain, make('p', 'Was jetzt kommt, gilt nur für diesen Rechner. Jeder stellt es für sich ein.', 'set-intro'), sound, display, scenes, credits];
  }

  // -------------------------------------------------------------------------
  // Statistik
  // -------------------------------------------------------------------------

  private renderStats(): HTMLElement[] {
    const stats = this.session.stats;
    if (!stats) return [make('p', 'Die Zahlen werden geholt …', 'set-intro')];
    const crew = stats.crew;
    const boss = this.session.boss;

    const band = make('section');
    const facts = make('div', '', 'set-facts');
    const fact = (label: string, value: string): void => {
      const box = make('div');
      box.append(make('small', label), make('strong', value));
      facts.append(box);
    };
    fact('Spielzeit der Bande', durationText(crew.seconds));
    fact('Festung', crew.fortress > 0 ? `${crew.fortressName || 'Stufe'} (Stufe ${crew.fortress})` : 'noch nicht gebaut');
    fact('Schätze gehoben', String(crew.treasures));
    fact('Verwandte gerettet', String(crew.relatives));
    fact('Schatzgaleonen', String(crew.galleons));
    fact('Überfälle abgewehrt', String(crew.raidsRepelled));
    fact('Überfälle erlitten', String(crew.raidsSuffered));
    fact(`${boss.name} besiegt`, crew.victories === 1 ? 'einmal' : crew.victories > 1 ? `${crew.victories} mal` : 'noch nicht');
    band.append(make('h3', 'Die Piratenbande'), facts);

    // Eine Spalte je Kapitän, eine Zeile je Zahl: So bleibt die Tabelle auch mit vier Kapitänen lesbar.
    const captains = stats.captains.slice(0, 6);
    const table = make('table', '', 'set-table');
    const head = make('tr');
    head.append(make('th'));
    for (const captain of captains) {
      const cell = make('th', '', captain.id === this.session.selfId ? 'self' : '');
      cell.append(flagImage(captain.flag), captain.name);
      if (!captain.online) cell.append(make('small', 'nicht an Bord'));
      head.append(cell);
    }
    const rows: [string, (c: CaptainStats) => string][] = [
      ['Zeit an Bord', (c) => durationText(c.seconds)],
      ['Gesegelt', (c) => milesText(c.distance)],
      ['Kugeln abgefeuert', (c) => shotsText(c.shots, c.hits)],
      ['Piraten versenkt', (c) => String(c.pirates)],
      ['Handelsschiffe versenkt', (c) => String(c.merchants)],
      ['Patrouillen versenkt', (c) => String(c.patrols)],
      ['Fechtkämpfe gewonnen', (c) => String(c.duels)],
      ['Schatzgaleonen', (c) => String(c.galleons)],
      [`${boss.name} versenkt`, (c) => String(c.boss)],
      ['Schätze', (c) => String(c.treasures)],
      ['Verwandte gerettet', (c) => String(c.relatives)],
      ['Aufträge erfüllt', (c) => String(c.contracts)],
      ['Wettfahrten gewonnen', (c) => String(c.races)],
      ['Schiffbrüchige gerettet', (c) => String(c.castaways)],
      ['Wale gesehen', (c) => String(c.whales)],
      ['Gold aus Beute', (c) => String(c.loot)],
      ['Gewinn aus Handel', (c) => `${c.tradeProfit} Gold`],
      ['Bestes Geschäft', (c) => (c.bestDeal > 0 ? `${c.bestDeal} Gold (${c.bestDealText})` : 'noch keins')],
      ['Für die Pirateninsel', (c) => (c.islandGold + c.islandGoods > 0 ? `${c.islandGold} Gold, ${c.islandGoods} Waren` : 'noch nichts')],
      ['Selbst versenkt worden', (c) => String(c.sunk)],
      ['Auf Grund gelaufen', (c) => String(c.grounded)],
    ];
    const body = make('tbody');
    for (const [label, value] of rows) {
      const row = make('tr');
      row.append(make('th', label));
      for (const captain of captains) row.append(make('td', value(captain), captain.id === this.session.selfId ? 'self' : ''));
      body.append(row);
    }
    const tableHead = make('thead');
    tableHead.append(head);
    table.append(tableHead, body);
    const each = make('section');
    each.append(make('h3', 'Die Kapitäne'), table, make('p', 'Strecke, Kugeln, Handel und Pannen zählt das Spiel erst, seit es dieses Menü gibt.', 'later'));
    return [band, each];
  }

  // -------------------------------------------------------------------------
  // Schwierigkeit: gilt für alle
  // -------------------------------------------------------------------------

  private renderLevel(): HTMLElement[] {
    const session = this.session;
    const settings = session.settings;
    const gm = session.gm;

    const levels = make('section');
    const cards = make('div', '', 'set-levels');
    for (const level of session.options.levels) {
      const card = button('', gm, () => session.setSetting('level', level.id));
      card.classList.toggle('active', settings.level === level.id);
      card.append(make('strong', level.name), make('small', level.text));
      cards.append(card);
    }
    levels.append(make('h3', 'Stufe'), cards);
    if (settings.level === 'eigen') levels.append(make('p', 'Zurzeit gilt eine eigene Einstellung: Die Regler unten passen zu keiner der drei Stufen.', 'set-note'));

    const sliders = make('section');
    sliders.append(make('h3', 'Einzelne Regler'));
    for (const key of SETTING_KEYS) {
      const range = SETTING_RANGES[key];
      const row = make('label', '', 'set-slider wide');
      const value = make('output', settingValueText(key, settings[key]));
      const slider = make('input');
      slider.type = 'range';
      slider.min = String(range.min);
      slider.max = String(range.max);
      slider.step = String(range.step);
      slider.value = String(settings[key]);
      slider.disabled = !gm;
      slider.addEventListener('input', () => (value.textContent = settingValueText(key, Number(slider.value))));
      // Erst beim Loslassen geht der Wert an den Server.
      slider.addEventListener('change', () => session.setSetting(key, Number(slider.value)));
      const words = make('span');
      words.append(make('strong', SETTING_LABELS[key].name), make('small', SETTING_LABELS[key].text));
      row.append(words, slider, value);
      sliders.append(row);
    }

    const switches = make('section');
    switches.append(
      make('h3', 'Schalter'),
      this.check(`${session.boss.name} kommt`, 'Ausgeschaltet bleibt er fern. Ein Überfall, der schon läuft, geht noch zu Ende.', settings.boss, gm, (on) => session.setSetting('boss', on)),
      this.check('Kämpfe unter Kapitänen', 'Eingeschaltet können sich Kapitäne gegenseitig beschießen. In Häfen und Buchten ist man immer sicher.', settings.pvp, gm, (on) =>
        session.setSetting('pvp', on),
      ),
    );

    const gentle = make('section');
    gentle.append(
      make('h3', 'Schonmodus'),
      make('p', 'Für die jüngsten Kapitäne: Ihr Schiff nimmt gar keinen Schaden und kann nicht sinken. Patrouillen und Handelsschiffe lassen sie in Ruhe. Piraten greifen weiter an, zum Üben, richten aber nichts aus. So können Kinder und Erwachsene im selben Meer spielen.'),
    );
    const list = make('div', '', 'set-captains');
    for (const captain of session.ranking) {
      const row = this.check(captain.online ? captain.name : `${captain.name} (nicht an Bord)`, '', settings.gentle.includes(captain.id), gm, (on) => session.setGentle(captain.id, on));
      row.prepend(flagImage(captain.flag));
      list.append(row);
    }
    gentle.append(list);
    return [levels, sliders, switches, gentle];
  }

  // -------------------------------------------------------------------------
  // Neues Spiel
  // -------------------------------------------------------------------------

  private renderNew(): HTMLElement[] {
    const session = this.session;
    const options = session.options;
    const gm = session.gm;
    this.chosen ??= { gold: session.settings.startGold, ship: session.settings.startShip, campaign: session.settings.campaign };
    const start = this.chosen;

    if (this.question?.kind === 'fresh' || this.question?.kind === 'campaign') {
      const fresh = this.question.kind === 'fresh';
      const ask = make('section', '', 'set-question');
      ask.append(
        make('h3', fresh ? 'Wirklich ganz neu beginnen?' : 'Neue Kampagne beginnen?'),
        make(
          'p',
          fresh
            ? 'Alle Kapitäne beginnen von vorn: Schiffe, Gold, Buchten und die Festung sind dann weg. Der jetzige Stand wird vorher gesichert und lässt sich unter „Spielstände“ zurückholen.'
            : `Die Kapitäne behalten Schiff, Gold und Bucht, auch die Festung bleibt. ${session.boss.name} beginnt von vorn und hält mehr aus als beim letzten Mal.`,
        ),
        button(fresh ? 'Ja, neues Spiel beginnen' : 'Ja, neue Kampagne beginnen', gm, () => {
          session.newGame(fresh ? 'fresh' : 'campaign', start.gold, start.ship, start.campaign);
          this.question = null;
          this.chosen = null;
          if (fresh) this.close();
          else this.render();
        }),
        button('Abbrechen', true, () => {
          this.question = null;
          this.render();
        }),
      );
      return [ask];
    }

    const campaign = make('section');
    campaign.append(
      make('h3', 'Länge der Kampagne'),
      this.choice<CampaignLength>(
        'campaign',
        options.campaigns.map((one) => ({ value: one.id, label: one.name, text: one.text })),
        start.campaign,
        gm,
        (value) => (start.campaign = value),
      ),
    );
    const gold = make('section');
    gold.append(
      make('h3', 'Startgold'),
      this.choice<number>(
        'startGold',
        options.startGold.map((value) => ({ value, label: `${value} Gold` })),
        start.gold,
        gm,
        (value) => (start.gold = value),
      ),
    );
    const ship = make('section');
    ship.append(
      make('h3', 'Startschiff'),
      this.choice<string>(
        'startShip',
        options.startShips.map((one) => ({ value: one.id, label: one.name })),
        start.ship,
        gm,
        (value) => (start.ship = value),
      ),
    );
    const go = make('section', '', 'set-actions');
    const round = session.settings.round > 1 ? ` Zurzeit läuft Kampagne Nummer ${session.settings.round}.` : '';
    go.append(
      button('Neues Spiel: alles neu', gm, () => {
        this.question = { kind: 'fresh' };
        this.render();
      }),
      make('small', 'Startgold und Startschiff gelten für alle Kapitäne des neuen Spiels. Die Schwierigkeit bleibt, wie sie eingestellt ist.'),
      button('Neue Kampagne: Kapitäne behalten alles', gm, () => {
        this.question = { kind: 'campaign' };
        this.render();
      }),
      make('small', `Nur ${session.boss.name} beginnt von vorn, mit der gewählten Länge und stärker als zuvor. Startgold und Startschiff spielen dabei keine Rolle.${round}`),
    );
    return [campaign, gold, ship, go];
  }

  // -------------------------------------------------------------------------
  // Spielstände
  // -------------------------------------------------------------------------

  private renderSlots(): HTMLElement[] {
    const session = this.session;
    const gm = session.gm;
    const list = session.slots;
    if (!list) return [make('p', 'Die Spielstände werden geholt …', 'set-intro')];
    if (!list.available) return [make('p', 'Dieser Server speichert keine Spielstände.', 'set-intro')];

    const question = this.question;
    if (question?.kind === 'load' || question?.kind === 'delete') {
      const load = question.kind === 'load';
      const ask = make('section', '', 'set-question');
      ask.append(
        make('h3', load ? `„${question.slot.name}“ laden?` : `„${question.slot.name}“ löschen?`),
        make(
          'p',
          load
            ? 'Das Spiel springt für alle Kapitäne auf diesen Stand zurück. Der jetzige Stand wird vorher gesichert.'
            : 'Der Spielstand ist danach weg. Das laufende Spiel ändert sich nicht.',
        ),
        button(load ? 'Ja, laden' : 'Ja, löschen', gm, () => {
          if (load) session.loadSlot(question.slot.id);
          else session.deleteSlot(question.slot.id);
          this.question = null;
          if (load) this.close();
          else this.render();
        }),
        button('Abbrechen', true, () => {
          this.question = null;
          this.render();
        }),
      );
      return [ask];
    }

    const named = list.slots.filter((slot) => !slot.auto).length;
    const save = make('form', '', 'set-save');
    save.autocomplete = 'off';
    const name = make('input');
    name.type = 'text';
    name.maxLength = SLOT_NAME_MAX_LENGTH;
    name.placeholder = 'Name, zum Beispiel: Samstagabend';
    name.value = this.slotName;
    name.disabled = !gm;
    name.addEventListener('input', () => (this.slotName = name.value));
    const go = make('button', 'Jetzt sichern');
    go.type = 'submit';
    go.disabled = !gm || named >= MAX_SLOTS;
    save.append(name, go);
    save.addEventListener('submit', (event) => {
      event.preventDefault();
      this.showMessage('');
      const wanted = name.value.trim();
      if (wanted === '') {
        this.showMessage('Gib dem Spielstand zuerst einen Namen.');
        return;
      }
      session.saveSlot(wanted);
      this.slotName = '';
    });

    const head = make('section');
    head.append(
      make('h3', 'Spielstand sichern'),
      make('p', `Der Server sichert das laufende Spiel von selbst. Hier legst du zusätzlich feste Stände an, zu denen ihr zurückkehren könnt. ${named} von ${MAX_SLOTS} sind belegt.`),
      save,
    );

    const rows = make('section');
    rows.append(make('h3', 'Gesicherte Stände'));
    if (list.slots.length === 0) rows.append(make('p', 'Noch ist nichts gesichert.', 'later'));
    for (const slot of list.slots) {
      const row = make('div', '', slot.auto ? 'set-slot auto' : 'set-slot');
      const words = make('div');
      const boss = slot.bossDefeated ? `${session.boss.name} besiegt` : `${session.boss.name}: ${slot.bossLevel} von ${slot.bossMax} Überfällen`;
      words.append(
        make('strong', slot.auto ? `${slot.name} (vom Server gesichert)` : slot.name),
        make('small', `${dateText(slot.savedAt)} · ${slot.captains.length > 0 ? slot.captains.join(', ') : 'noch keine Kapitäne'}`),
        make('small', `${boss} · Festung Stufe ${slot.fortress}`),
      );
      row.append(
        words,
        button('Laden', gm, () => {
          this.question = { kind: 'load', slot };
          this.render();
        }),
        button('Löschen', gm, () => {
          this.question = { kind: 'delete', slot };
          this.render();
        }),
      );
      rows.append(row);
    }
    return [head, rows];
  }
}
