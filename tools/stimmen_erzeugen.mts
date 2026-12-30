// Erzeugt alles Gesprochene im Spiel (Fechten, an Land, Signale) mit künstlichen Stimmen und legt es nach
// client/public/assets/stimmen/. Nur für die Entwicklung, das Spiel selbst braucht kein Internet.
//
//   npx tsx tools/stimmen_erzeugen.mts            nur, was fehlt oder dessen Text sich geändert hat
//   npx tsx tools/stimmen_erzeugen.mts --liste    zeigt nur, was fehlt (kostet nichts)
//   npx tsx tools/stimmen_erzeugen.mts rotbart/   nur neu, was diesen Text im Pfad hat
//
// Braucht ffmpeg und einen Schlüssel von openrouter.ai in OPENROUTER_API_KEY (nie einchecken).
// Hinter einem Proxy: NODE_USE_ENV_PROXY=1. Jede Aufnahme kostet etwa ein Zehntel Cent.
// Ein zweites Modell schreibt jede Aufnahme ab. Stimmt der Text nicht, wird neu gesprochen.
// Welche Aufnahme welchen Text spricht, steht in stimmen/texte.json.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { recordings, VOICE_DIR, type Recording, type Voice } from '../client/src/voiceLines.ts';

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets');
const LIST = join(ASSETS, VOICE_DIR, 'texte.json');
const API = 'https://openrouter.ai/api/v1';
const SPEAKER = 'google/gemini-3.8-flash-tts';
const LISTENER = 'google/gemini-3.5-flash-lite';
const AT_ONCE = 6;
const TRIES = 4;

/** Stimme des Modells und Anweisung, wie sie klingen soll. pitch macht sie nachträglich höher (1 = wie aufgenommen). */
const CAST: Record<Voice, { voice: string; style: string; pitch?: number }> = {
  papagei: { voice: 'Puck', pitch: 1.35, style: 'Frecher, aufgedrehter Papagei in einem lustigen Kinderhörspiel. Krächzende, schnarrende, hohe Stimme, ruft kurz und ruckartig wie ein sprechender Papagei, sehr komisch. Hochdeutsch, deutlich gesprochen.' },
  kaufmann: { voice: 'Puck', style: 'Rundlicher, aufgeregter Kaufmann in einem lustigen Kinderhörspiel. Helle, etwas quiekende Männerstimme, empört und wichtigtuerisch. Hochdeutsch, deutlich gesprochen.' },
  rotbart: { voice: 'Algenib', style: 'Rauer, frecher Piratenkapitän in einem lustigen Kinderhörspiel. Kratzige Stimme, laut und übermütig über das Deck gerufen, mit einem Grinsen. Hochdeutsch, deutlich gesprochen.' },
  offizier: { voice: 'Orus', style: 'Strammer junger Marineoffizier in einem lustigen Kinderhörspiel. Zackig und streng im Befehlston, übertrieben korrekt. Hochdeutsch, deutlich gesprochen.' },
  admiral: { voice: 'Charon', style: 'Vornehmer, eingebildeter alter Admiral in einem lustigen Kinderhörspiel. Näselnd, steif und herablassend, jedes Wort überdeutlich betont. Hochdeutsch.' },
  blackbeard: { voice: 'Fenrir', style: 'Riesiger Piratenkapitän Blackbeard in einem lustigen Kinderhörspiel. Sehr tiefe, brummige, polternde Stimme, langsam und prahlerisch, eher komisch als gruselig. Hochdeutsch, deutlich gesprochen.' },
  kapitaen: { voice: 'Sadachbia', style: 'Junger, mutiger Kapitän, der Held in einem lustigen Kinderhörspiel. Fröhlich, schlagfertig und frech, mit einem Lachen in der Stimme, zügig gesprochen. Hochdeutsch, deutlich.' },
  wirt: { voice: 'Umbriel', style: 'Gemütlicher, rundlicher Wirt einer Hafentaverne in einem lustigen Kinderhörspiel. Warme, breite Stimme, herzlich und verschmitzt. Hochdeutsch, deutlich gesprochen.' },
  gouverneur: { voice: 'Sadaltager', style: 'Feiner älterer Gouverneur auf einem Empfang in einem lustigen Kinderhörspiel. Würdevoll und höflich, ein bisschen eitel, mit trockenem Humor. Hochdeutsch, deutlich gesprochen.' },
  piratenkoenig: { voice: 'Alnilam', style: 'Mächtiger, gutmütiger Piratenkönig in einem lustigen Kinderhörspiel. Tiefe, volle Stimme, laut und herzlich, wie ein großer Bär. Hochdeutsch, deutlich gesprochen.' },
  piratenkoenigin: { voice: 'Kore', style: 'Stolze, kluge Piratenkönigin in einem Kinderhörspiel. Kräftige Frauenstimme, spricht zu ihrer Bande, spannend und mitreißend, gut verständlich. Hochdeutsch.' },
  haendlerin: { voice: 'Laomedeia', style: 'Flinke, fröhliche Händlerin am Hafen in einem lustigen Kinderhörspiel. Helle, muntere Frauenstimme, ruft wie auf dem Markt. Hochdeutsch, deutlich gesprochen.' },
  schiffsbauer: { voice: 'Iapetus', style: 'Bodenständiger alter Schiffsbauer in einem lustigen Kinderhörspiel. Brummelig, trocken und freundlich, die Ruhe selbst. Hochdeutsch, deutlich gesprochen.' },
  nichte: { voice: 'Aoede', style: 'Lebhafte junge Adlige in einem lustigen Kinderhörspiel, eher begeistert als ängstlich. Helle, vornehme, schnelle Frauenstimme. Hochdeutsch, deutlich gesprochen.' },
  neffe: { voice: 'Zubenelgenubi', pitch: 1.12, style: 'Zimperlicher junger Adliger in einem lustigen Kinderhörspiel. Weinerlich, übertrieben vornehm und sehr komisch. Hochdeutsch, deutlich gesprochen.' },
  haendler: { voice: 'Algieba', style: 'Rundlicher, gutmütiger älterer Händler in einem lustigen Kinderhörspiel. Aufgeregt, schnaufend, überschwänglich. Hochdeutsch, deutlich gesprochen.' },
  karl: { voice: 'Enceladus', style: 'Alter, wettergegerbter Fischer und Pirat mit Augenklappe in einem lustigen Kinderhörspiel. Raue, knarzige, schlitzohrige Stimme. Hochdeutsch, deutlich gesprochen.' },
  rieke: { voice: 'Pulcherrima', style: 'Freche junge Piratin mit wilden roten Locken in einem lustigen Kinderhörspiel. Selbstbewusst, schnell und herausfordernd, mit einem Grinsen in der Stimme. Hochdeutsch, deutlich gesprochen.' },
  smutje: { voice: 'Schedar', style: 'Fröhlicher, gemütlicher Schiffskoch in einem lustigen Kinderhörspiel. Gutmütig, glucksend, immer kurz vor dem Lachen. Hochdeutsch, deutlich gesprochen.' },
  viola: { voice: 'Erinome', style: 'Würdevolle ältere Piratenkapitänin in einem lustigen Kinderhörspiel. Vornehme, ruhige, reife Frauenstimme mit trockenem Witz. Hochdeutsch, deutlich gesprochen.' },
  grossvater: { voice: 'Rasalgethi', style: 'Alter, lustiger Großvater mit langem Bart in einem lustigen Kinderhörspiel. Knarzige, warme Stimme, etwas zittrig, kichert gern. Hochdeutsch, deutlich gesprochen.' },
  grossmutter: { voice: 'Gacrux', style: 'Herzliche, resolute alte Großmutter in einem lustigen Kinderhörspiel. Warme, reife Frauenstimme, fürsorglich und verschmitzt. Hochdeutsch, deutlich gesprochen.' },
  onkel: { voice: 'Achird', style: 'Geselliger Onkel mit Schnurrbart in einem lustigen Kinderhörspiel. Freundlich, gut gelaunt und ein bisschen angeberisch, mit einem Lachen in der Stimme. Hochdeutsch, deutlich gesprochen.' },
  tante: { voice: 'Sulafat', style: 'Fröhliche Tante mit Strohhut in einem lustigen Kinderhörspiel. Weiche, warme Frauenstimme, leicht gerührt und überschwänglich. Hochdeutsch, deutlich gesprochen.' },
  schwester: { voice: 'Zephyr', style: 'Freche junge Schwester in einem lustigen Kinderhörspiel. Helle, quirlige Frauenstimme, schnell und neckisch. Hochdeutsch, deutlich gesprochen.' },
  bruder: { voice: 'Zubenelgenubi', style: 'Übermütiger junger Bruder in einem lustigen Kinderhörspiel. Lässige, begeisterte junge Männerstimme, etwas zu laut. Hochdeutsch, deutlich gesprochen.' },
  kapitaenin: { voice: 'Leda', style: 'Junge, mutige Kapitänin, die Heldin in einem lustigen Kinderhörspiel. Fröhlich, schlagfertig und frech, mit einem Lachen in der Stimme, zügig gesprochen. Hochdeutsch, deutlich.' },
};

const headers: Record<string, string> = { 'Content-Type': 'application/json' };
if (process.env.OPENROUTER_API_KEY) headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY}`;

async function post(path: string, body: unknown): Promise<Response> {
  for (let i = 0; ; i++) {
    const response = await fetch(`${API}${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) }).catch((error: unknown) => error as Error);
    if (response instanceof Response && response.ok) return response;
    const why = response instanceof Response ? `${response.status} ${(await response.text()).slice(0, 200)}` : response.message;
    // Kein Schlüssel oder kein Guthaben: Da hilft kein zweiter Versuch.
    if (i >= 3 || (response instanceof Response && [400, 401, 402, 403].includes(response.status))) throw new Error(why);
    await new Promise((done) => setTimeout(done, 2000 * 2 ** i));
  }
}

function ffmpeg(...args: string[]): string {
  const run = spawnSync('ffmpeg', ['-y', '-hide_banner', ...args], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg: ${run.stderr.slice(-300)}`);
  return run.stderr;
}

/** Nur die Buchstaben. Ausrufe wie „Uff“ oder „Haha“ zählen nicht: Die schreibt jeder anders auf. */
const plain = (text: string): string => text.toLowerCase().replaceAll('ß', 'ss').replace(/(?<![a-zäöü])(?:uff?|oh?|pah|bah|ah?|ha(?:ha)*|aua|au|autsch|oje|oh je|kra+h|br+|psst|juhu)(?![a-zäöü])/g, '').replace(/[^a-zäöü]/g, '');

/** Stille wegschneiden, alle gleich laut machen, als OGG ablegen. */
function finish(raw: string, target: string, pitch: number): void {
  const clean = `${raw}.sauber.wav`;
  const cut = 'silenceremove=start_periods=1:start_threshold=-45dB';
  // Höher ohne schneller: schneller abspielen und danach wieder dehnen.
  const higher = pitch === 1 ? '' : `,aresample=44100,asetrate=${Math.round(44100 * pitch)},aresample=44100,atempo=${(1 / pitch).toFixed(4)}`;
  ffmpeg('-i', raw, '-af', `${cut},areverse,${cut},areverse${higher}`, '-ac', '1', '-ar', '44100', clean);
  const loud = Number(/mean_volume: (-?[\d.]+) dB/.exec(ffmpeg('-i', clean, '-af', 'volumedetect', '-f', 'null', '-'))?.[1]);
  if (!Number.isFinite(loud)) throw new Error('Die Aufnahme ist stumm');
  mkdirSync(dirname(target), { recursive: true });
  ffmpeg('-i', clean, '-af', `volume=${(-19 - loud).toFixed(1)}dB,alimiter=limit=0.9:level=false,apad=pad_dur=0.06`, '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', '3', target);
}

async function heard(raw: string): Promise<string> {
  const audio = `${raw}.mp3`;
  ffmpeg('-i', raw, '-b:a', '64k', audio);
  const response = await post('/chat/completions', {
    model: LISTENER,
    temperature: 0,
    max_tokens: 300,
    messages: [{ role: 'user', content: [
      { type: 'text', text: 'Schreibe genau auf, was hier auf Deutsch gesprochen wird. Antworte nur mit dem gesprochenen Text.' },
      { type: 'input_audio', input_audio: { data: readFileSync(audio).toString('base64'), format: 'mp3' } },
    ] }],
  });
  const answer = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  return answer.choices?.[0]?.message?.content ?? '';
}

async function record(one: Recording, dir: string): Promise<string | null> {
  const target = join(ASSETS, `${one.file}.ogg`);
  let last = '';
  for (let i = 0; i < TRIES; i++) {
    const raw = join(dir, `${one.file.replaceAll('/', '_')}_${i}.wav`);
    const { voice, style, pitch = 1 } = CAST[one.voice];
    const response = await post('/audio/speech', { model: SPEAKER, input: one.text, voice, instructions: style, response_format: 'wav' });
    writeFileSync(raw, Buffer.from(await response.arrayBuffer()));
    try {
      finish(raw, target, pitch);
    } catch (error) {
      last = String(error);
      continue;
    }
    last = await heard(raw);
    if (plain(last) === plain(one.text)) return null;
  }
  return last;
}

const data = (name: string) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'data', `${name}.json`), 'utf8'));
const { foes, sayings } = data('fencing');
const names = { boss: data('campaign').boss.name as string, fortress: (data('island').levels as { name: string }[]).map((level) => level.name) };
const all = recordings(Object.values(foes), sayings, names);
const texts: Record<string, string> = existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) : {};
const args = process.argv.slice(2);
const wishes = args.filter((arg) => !arg.startsWith('--'));
const todo = all.filter((one) => wishes.length > 0 ? wishes.some((wish) => `${one.file}.`.includes(wish)) : texts[one.file] !== one.text || !existsSync(join(ASSETS, `${one.file}.ogg`)));
console.log(`${all.length} Aufnahmen, davon ${todo.length} zu erzeugen (${todo.reduce((sum, one) => sum + one.text.length, 0)} Zeichen).`);
if (args.includes('--liste')) {
  for (const one of todo) console.log(`  ${one.file}: ${one.text}`);
  process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), 'stimmen-'));
const queue = [...todo];
const doubtful: string[] = [];
let done = 0;
const save = (): void => {
  mkdirSync(dirname(LIST), { recursive: true });
  // In fester Reihenfolge, und nur, was es noch geben soll.
  writeFileSync(LIST, `${JSON.stringify(Object.fromEntries(all.filter((one) => texts[one.file] !== undefined).map((one) => [one.file, texts[one.file]])), null, 1)}\n`);
};
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let one = queue.shift(); one; one = queue.shift()) {
    try {
      const wrong = await record(one, dir);
      if (wrong !== null) doubtful.push(`${one.file}: „${one.text}“ klingt wie „${wrong.trim()}“`);
      texts[one.file] = one.text;
      save();
      if (++done % 25 === 0) console.log(`  ${done} von ${todo.length}`);
    } catch (error) {
      doubtful.push(`${one.file}: nicht erzeugt (${String(error)})`);
    }
  }
}));
rmSync(dir, { recursive: true });

// Aufnahmen, die niemand mehr braucht, nur nennen und nicht selbst löschen.
const wanted = new Set(all.map((one) => `${one.file}.ogg`));
let bytes = 0;
for (const voice of readdirSync(join(ASSETS, VOICE_DIR), { withFileTypes: true })) {
  if (!voice.isDirectory()) continue;
  for (const name of readdirSync(join(ASSETS, VOICE_DIR, voice.name))) {
    bytes += statSync(join(ASSETS, VOICE_DIR, voice.name, name)).size;
    if (!wanted.has(`${VOICE_DIR}/${voice.name}/${name}`)) console.log(`Nicht mehr gebraucht: ${voice.name}/${name}`);
  }
}
console.log(`Fertig: ${done} erzeugt, zusammen ${(bytes / 1e6).toFixed(1)} MB. Zum Nachhören (${doubtful.length}):`);
for (const line of doubtful) console.log(`  ${line}`);
