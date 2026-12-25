// Wählt zu einer Landform die passende Kachel (Nummern wie in Kenneys tile_01 … tile_96).
// form: Set mit "x,y". Jede Form muss überall mindestens 2 Felder breit sein.
const SETS = {
  land:  { tl:6,  t:[7,8],   tr:9,  l:[22,38], m:[23],  r:[25,41], bl:54, b:[55,56], br:57, iBR:36, iBL:37, iTR:52, iTL:53 },
  sand:  { tl:1,  t:[2],     tr:3,  l:[17],    m:[18],  r:[19],    bl:33, b:[34],    br:35, iBR:4,  iBL:5,  iTR:20, iTL:21 },
  flach: { tl:10, t:[11],    tr:12, l:[26],    m:[27],  r:[28],    bl:42, b:[43],    br:44, iBR:58, iBL:59, iTR:74, iTL:75 },
};
function rechteck(form, x, y, b, h) { for (let j = y; j < y + h; j++) for (let i = x; i < x + b; i++) form.add(i + ',' + j); return form; }
function kachel(form, x, y, setName) {
  const s = SETS[setName], h = (dx, dy) => form.has((x + dx) + ',' + (y + dy));
  if (!h(0, 0)) return 0;
  const v = a => a[(x * 7 + y * 13) % 5 === 0 && a.length > 1 ? 1 : 0];
  const o = h(0, -1), u = h(0, 1), l = h(-1, 0), r = h(1, 0);
  if (!o && !l) return s.tl; if (!o && !r) return s.tr; if (!u && !l) return s.bl; if (!u && !r) return s.br;
  if (!o) return v(s.t); if (!u) return v(s.b); if (!l) return v(s.l); if (!r) return v(s.r);
  if (!h(1, 1)) return s.iBR; if (!h(-1, 1)) return s.iBL; if (!h(1, -1)) return s.iTR; if (!h(-1, -1)) return s.iTL;
  return v(s.m);
}
