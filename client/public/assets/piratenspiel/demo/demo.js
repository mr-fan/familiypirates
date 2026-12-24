const T = 64, B = 30, H = 17;
const SHEETS = { original: 'original/tiles_sheet.png' };
for (const n of ['tiles_vulkan', 'auflage_dschungel', 'auflage_savanne', 'auflage_sumpf', 'auflage_teich']) SHEETS[n] = `landschaft/1x/${n}.png`;
const F = (...rs) => rs.reduce((f, r) => rechteck(f, ...r), new Set());
const GROSS = F([2, 2, 15, 9], [5, 10, 9, 5]), VULKAN = F([21, 1, 7, 6]), KLEIN = F([19, 10, 9, 6]);
const OBJEKTE = [
  // Dschungel
  ['dschungel_gruppe', 5.2, 4.6], ['dschungelbaum_1', 7, 4.2], ['dschungelbaum_2', 6.9, 5.5], ['tempelruine', 8.6, 5.2], ['farn', 4.4, 6.2], ['busch_blueten_weiss', 6.3, 6.3], ['schatzkreuz', 7.4, 6.6],
  // Savanne, Berg, Hafen
  ['berg_gruen', 11.7, 4.3], ['laubbaum', 14.2, 4.6], ['fels_braun_gross', 15, 5.8], ['kaktus', 14, 6.6], ['totempfahl', 12.7, 6.4], ['toter_baum', 15.3, 7.7],
  ['taverne', 7.6, 11.7], ['marktstand', 10.1, 11.5], ['holzhuette', 11.6, 12.3], ['palme_kokos', 2.6, 9.9], ['hoehle', 3.5, 8.4], ['busch_blueten_rot', 13.4, 9.3], ['runenstein', 16, 9.8],
  ['steg_senkrecht', 9.5, 14.5], ['steg_senkrecht', 9.5, 15.5], ['steg_ende', 9.5, 16.4],
  // Vulkaninsel
  ['vulkan', 24.3, 3.6], ['schaedelfels', 26.6, 4.9], ['fels_schwarz_gross', 22.2, 5.3], ['fels_schwarz_klein', 26.6, 2.2], ['lagerfeuer', 22.2, 2.2],
  // Schatzinsel
  ['gekreuzte_palmen', 21, 11.6], ['truhe_vergraben', 21, 12.8], ['strandhuette', 26.2, 11.6], ['seerosen', 23.6, 13], ['schilf', 25.2, 13.6], ['signalfeuer', 27, 13.6], ['walskelett', 21.3, 15.1], ['palme_schraeg', 24, 11], ['schaufel', 22, 12.6],
  // See
  ['strudel', 18.9, 3], ['krakenarme', 18.6, 7.6], ['klippe_im_wasser', 1.5, 13.6], ['korallenriff', 16, 14], ['treibgut_kiste', 3.2, 15.3], ['treibgut_fass', 4.2, 16], ['haiflosse', 16.6, 16],
];
class Demo extends Phaser.Scene {
  preload() {
    this.load.setPath('../');
    for (const [k, p] of Object.entries(SHEETS)) this.load.spritesheet(k, p, { frameWidth: T, frameHeight: T });
    this.load.atlas('objekte', 'atlas/1x/objekte.png', 'atlas/1x/objekte.json');
    this.load.atlasXML('schiffe', 'original/shipsMiscellaneous_sheet.png', 'original/shipsMiscellaneous_sheet.xml');
  }
  male(form, set, sheet) {
    for (const k of form) { const [x, y] = k.split(',').map(Number); this.add.image(x * T, y * T, sheet, kachel(form, x, y, set) - 1).setOrigin(0); }
  }
  create() {
    for (let y = 0; y < H; y++) for (let x = 0; x < B; x++) this.add.image(x * T, y * T, 'original', 72).setOrigin(0);
    this.male(F([1, 1, 17, 11], [4, 9, 11, 7]), 'flach', 'original');
    this.male(F([20, 0, 9, 8]), 'flach', 'original'); this.male(F([18, 9, 11, 8]), 'flach', 'original');
    this.male(GROSS, 'land', 'original'); this.male(VULKAN, 'land', 'tiles_vulkan'); this.male(KLEIN, 'land', 'original');
    this.male(F([3, 2, 7, 6]), 'land', 'auflage_dschungel'); this.male(F([10, 3, 7, 6]), 'land', 'auflage_savanne');
    this.male(F([21, 10, 6, 5]), 'land', 'auflage_sumpf'); this.male(F([22, 11, 3, 4]), 'land', 'auflage_teich');
    for (const [n, x, y] of [['weg_gerade', 9, 9], ['weg_gerade', 9, 10], ['weg_gerade', 9, 11], ['weg_gerade', 9, 12], ['weg_gerade', 9, 13]]) this.add.image(x * T + 32, y * T + 32, 'objekte', n);
    for (const [n, x, y] of OBJEKTE) this.add.image(x * T, y * T, 'objekte', n);
    const s = this.textures.get('schiffe').getFrameNames().filter(n => /^ship \(/.test(n));
    this.add.image(11.3 * T, 15.9 * T, 'schiffe', s[0]).setAngle(70); this.add.image(18.4 * T, 5.2 * T, 'schiffe', s[1]).setAngle(200);
    window.fertig = true;
  }
}
new Phaser.Game({ type: Phaser.AUTO, width: B * T, height: H * T, scene: Demo, backgroundColor: '#aee6fb' });
