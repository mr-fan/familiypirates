const T = 64, B = 30, H = 17;
const F = (...rs) => rs.reduce((f, r) => rechteck(f, ...r), new Set());
class Seeschlacht extends Phaser.Scene {
  preload() {
    this.load.setPath('../');
    this.load.spritesheet('original', 'original/tiles_sheet.png', { frameWidth: T, frameHeight: T });
    for (const a of ['objekte', 'schiffe', 'gebaeude', 'symbole', 'effekte']) this.load.atlas(a, `atlas/1x/${a}.png`, `atlas/1x/${a}.json`);
    this.load.atlasXML('kenney_schiffe', 'original/shipsMiscellaneous_sheet.png', 'original/shipsMiscellaneous_sheet.xml');
    this.load.animation('animationen', 'animationen.json');
  }
  male(form, set) { for (const k of form) { const [x, y] = k.split(',').map(Number); this.add.image(x * T, y * T, 'original', kachel(form, x, y, set) - 1).setOrigin(0); } }
  schiff(bild, x, y, winkel, atlas = 'schiffe') {            // winkel 0 = Bug nach unten
    const s = this.add.image(x, y, atlas, bild).setAngle(winkel);
    const r = Phaser.Math.DegToRad(winkel), d = s.height / 2 + 36;   // Kielwasser hinter dem Heck
    this.add.sprite(x + Math.sin(r) * d, y - Math.cos(r) * d, 'effekte').setAngle(winkel).play('kielwasser');
    return s;
  }
  fx(name, x, y, winkel = 0) { return this.add.sprite(x, y, 'effekte').setAngle(winkel).play({ key: name, repeat: -1, repeatDelay: 500, hideOnComplete: false }); }
  create() {
    for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) this.add.image(x * T, y * T, 'original', 72).setOrigin(0);
    this.male(F([0, 0, 15, 17]), 'flach'); this.male(F([-1, -1, 15, 17]), 'land');
    const g = (n, x, y, w = 0) => this.add.image(x, y, 'gebaeude', n).setAngle(w);
    g('haupthaus_3', 180, 130); g('taverne_3', 420, 130); g('lagerhaus_3', 640, 150); g('werft_3', 190, 350); g('taverne_1', 370, 290); g('taverne_2', 490, 300); g('kirche', 640, 330); g('brunnen', 360, 385); g('haus_dach_blau', 470, 420);
    g('inselfestung_3', 170, 590); g('inselfestung_2', 400, 610); g('inselfestung_1', 630, 590);
    for (let i = 0; i < 6; i++) g(i === 2 ? 'mauer_holz_tor' : 'mauer_holz_gerade', 100 + i * 64, 760, 90);
    for (let i = 0; i < 4; i++) g(i === 1 ? 'mauer_eisen_kaputt' : 'mauer_eisen_gerade', 548 + i * 64, 760, 90);
    g('turm_1', 100, 850); g('turm_2', 190, 850); g('turm_3', 300, 860); g('baustelle_gross', 440, 860); g('truemmer_gross', 590, 860);
    for (let i = 0; i < 3; i++) g(i === 2 ? 'kai_ende' : 'kai_waagrecht', 832 + i * 64, 480, i === 2 ? 270 : 0);
    this.fx('feuer', 590, 830); this.fx('rauch', 600, 790); this.fx('baustaub', 440, 860); this.fx('aufgewertet', 420, 110);
    this.schiff('piratenkoenig', 1500, 300, 60); this.schiff('schatzgaleone_beschaedigt', 1250, 560, 100);
    this.schiff('fregatte_blau', 1100, 250, -70); this.schiff('schaluppe_rot', 1110, 720, -120); this.schiff('ship (4).png', 1420, 800, 170, 'kenney_schiffe');
    this.schiff('handelsschiff', 1740, 620, 20); this.schiff('fregatte_gelb_stark_beschaedigt', 1700, 900, 80); this.add.image(1020, 930, 'schiffe', 'schaluppe_gruen_wrack').setAngle(30);
    this.fx('muendungsfeuer', 1420, 400, 120); this.fx('explosion', 1245, 540); this.fx('holzsplitter', 1290, 590); this.fx('wassertreffer', 1360, 480); this.fx('wassertreffer', 1330, 660); this.fx('untergang', 1020, 930); this.fx('muenze', 1230, 640); this.fx('funkeln', 1210, 600);
    // Oberfläche
    this.add.nineslice(960, 1040, 'symbole', 'holztafel_9teilig', 900, 72, 16, 16, 16, 16);
    ['gold', 'holz', 'kanone', 'crew', 'zucker', 'rum', 'tabak', 'stoff', 'gewuerze', 'proviant', 'ruhm', 'rumpf'].forEach((n, i) => this.add.image(560 + i * 72, 1040, 'symbole', 'symbol_' + n));
    this.add.nineslice(1760, 110, 'symbole', 'pergament_9teilig', 260, 180, 16, 16, 16, 16); this.add.image(1700, 110, 'symbole', 'windrose');
    this.add.nineslice(1820, 80, 'symbole', 'knopf_normal_9teilig', 110, 48, 14, 14, 14, 14); this.add.nineslice(1820, 140, 'symbole', 'knopf_aktiv_9teilig', 110, 48, 14, 14, 14, 14);
    this.add.image(1820, 78, 'symbole', 'symbol_angriff').setScale(.7); this.add.image(1820, 138, 'symbole', 'symbol_handel').setScale(.7);
    this.add.image(1100, 130, 'symbole', 'balken_rahmen'); this.add.image(1044, 130, 'symbole', 'balken_gruen').setOrigin(0, .5).setCrop(0, 0, 80, 12).setScale(.94, .8);
    window.fertig = true;
  }
}
new Phaser.Game({ type: Phaser.AUTO, width: B * T, height: H * T, scene: Seeschlacht, backgroundColor: '#aee6fb' });
