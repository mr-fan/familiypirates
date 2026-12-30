import { describe, expect, it } from 'vitest';
import { nameKey, parseClientMsg, sanitizeName } from '../shared/protocol.ts';

describe('sanitizeName', () => {
  it('räumt Leerzeichen und Steuerzeichen auf', () => {
    expect(sanitizeName('  Käpt\u0000n   Blau\n')).toBe('Käpt n Blau');
  });

  it('kürzt auf 16 Zeichen', () => {
    expect(sanitizeName('x'.repeat(40))).toBe('x'.repeat(16));
  });

  it('lehnt Leeres und Nicht-Text ab', () => {
    expect(sanitizeName('   ')).toBeNull();
    expect(sanitizeName('')).toBeNull();
    expect(sanitizeName(42)).toBeNull();
    expect(sanitizeName(null)).toBeNull();
  });

  it('nameKey unterscheidet keine Groß- und Kleinschreibung', () => {
    expect(nameKey('Anna')).toBe(nameKey('ANNA'));
  });
});

describe('parseClientMsg', () => {
  it('nimmt gültige Eingaben an', () => {
    expect(parseClientMsg('{"type":"input","rudder":-1,"sails":2}')).toEqual({ type: 'input', rudder: -1, sails: 2 });
  });

  it('nimmt eine Anmeldung an und bereinigt den Namen', () => {
    expect(parseClientMsg(JSON.stringify({ type: 'join', protocol: 3, name: ' Anna ' }))).toEqual({
      type: 'join',
      protocol: 3,
      name: 'Anna',
    });
    const token = 'a'.repeat(32);
    expect(parseClientMsg(JSON.stringify({ type: 'join', protocol: 1, name: 'Anna', token }))).toEqual({
      type: 'join',
      protocol: 1,
      name: 'Anna',
      token,
    });
  });

  it('übernimmt keine zusätzlichen Felder', () => {
    const msg = parseClientMsg('{"type":"input","rudder":0,"sails":1,"x":5000,"gold":99}');
    expect(msg).toEqual({ type: 'input', rudder: 0, sails: 1 });
  });

  it('nimmt Feuerbefehle für links, rechts und beide Seiten an', () => {
    for (const side of ['left', 'right', 'both']) {
      expect(parseClientMsg(JSON.stringify({ type: 'fire', side, damage: 999 }))).toEqual({ type: 'fire', side });
    }
    expect(parseClientMsg('{"type":"fire"}')).toBeNull();
    expect(parseClientMsg('{"type":"fire","side":"up"}')).toBeNull();
    expect(parseClientMsg('{"type":"fire","side":1}')).toBeNull();
  });

  it('nimmt einen Handel an', () => {
    const raw = '{"type":"trade","port":"scherenhafen","good":"holz","action":"buy","amount":5,"gold":999}';
    expect(parseClientMsg(raw)).toEqual({ type: 'trade', port: 'scherenhafen', good: 'holz', action: 'buy', amount: 5 });
  });

  it('nimmt Eingaben am Kartentisch an und verwirft unmögliche', () => {
    expect(parseClientMsg('{"type":"cards","action":"sit","stake":10,"gold":99}')).toEqual({ type: 'cards', action: 'sit', stake: 10 });
    expect(parseClientMsg('{"type":"cards","action":"hover","index":-1}')).toEqual({ type: 'cards', action: 'hover', index: -1 });
    expect(parseClientMsg('{"type":"cards","action":"draw","index":4,"card":"pirat"}')).toEqual({ type: 'cards', action: 'draw', index: 4 });
    for (const action of ['start', 'shuffle', 'leave']) expect(parseClientMsg(`{"type":"cards","action":"${action}"}`)).toEqual({ type: 'cards', action });
    for (const bad of ['"action":"win"', '"action":"sit"', '"action":"sit","stake":-5', '"action":"stake","stake":2.5', '"action":"draw","index":-1', '"action":"raise","index":99', '"action":"draw"']) {
      expect(parseClientMsg(`{"type":"cards",${bad}}`), bad).toBeNull();
    }
  });

  it('nimmt Eingaben zu den Rätseln am Schatzort an und verwirft unmögliche', () => {
    expect(parseClientMsg('{"type":"puzzle","action":"dig","cell":12,"gold":5}')).toEqual({ type: 'puzzle', action: 'dig', cell: 12 });
    expect(parseClientMsg('{"type":"puzzle","action":"step","dir":3}')).toEqual({ type: 'puzzle', action: 'step', dir: 3 });
    expect(parseClientMsg('{"type":"puzzle","action":"pick","angle":-40,"ms":800}')).toEqual({ type: 'puzzle', action: 'pick', angle: -40, ms: 800 });
    for (const action of ['hint', 'leave']) expect(parseClientMsg(`{"type":"puzzle","action":"${action}","solved":true}`)).toEqual({ type: 'puzzle', action });
    for (const bad of ['"action":"solve"', '"action":"dig","cell":-1', '"action":"dig","cell":1.5', '"action":"dig"', '"action":"step","dir":4', '"action":"pick","angle":200,"ms":5', '"action":"pick","angle":2,"ms":-5', '"action":"pick","angle":2']) {
      expect(parseClientMsg(`{"type":"puzzle",${bad}}`), bad).toBeNull();
    }
  });

  it('nimmt die Nachrichten zur Schatzkarte an und übernimmt nichts Zusätzliches', () => {
    expect(parseClientMsg('{"type":"buyPiece","gold":0}')).toEqual({ type: 'buyPiece' });
    expect(parseClientMsg('{"type":"dig","x":5,"y":7}')).toEqual({ type: 'dig' });
    expect(parseClientMsg('{"type":"buyLetter","nation":"spanien"}')).toEqual({ type: 'buyLetter' });
    expect(parseClientMsg('{"type":"pardon","gold":0}')).toEqual({ type: 'pardon' });
    expect(parseClientMsg('{"type":"news","nation":"england"}')).toEqual({ type: 'news' });
    expect(parseClientMsg('{"type":"sellPiece","piece":2,"to":4}')).toEqual({ type: 'sellPiece', piece: 2 });
    expect(parseClientMsg('{"type":"givePiece","piece":0,"to":3}')).toEqual({ type: 'givePiece', piece: 0, to: 3 });
  });

  it.each([
    ['Kartenteil mit falscher Nummer', '{"type":"sellPiece","piece":3}'],
    ['Kartenteil mit negativer Nummer', '{"type":"givePiece","piece":-1,"to":2}'],
    ['Kartenteil als Text', '{"type":"sellPiece","piece":"1"}'],
    ['Kartenteil ohne Empfänger', '{"type":"givePiece","piece":1}'],
    ['Kartenteil an Kommazahl', '{"type":"givePiece","piece":1,"to":1.5}'],
    ['Kartenteil an Nummer 0', '{"type":"givePiece","piece":1,"to":0}'],
    ['Handel ohne Menge', '{"type":"trade","port":"a","good":"holz","action":"buy"}'],
    ['Handel mit Menge 0', '{"type":"trade","port":"a","good":"holz","action":"buy","amount":0}'],
    ['Handel mit negativer Menge', '{"type":"trade","port":"a","good":"holz","action":"sell","amount":-3}'],
    ['Handel mit Kommazahl', '{"type":"trade","port":"a","good":"holz","action":"buy","amount":1.5}'],
    ['Handel mit riesiger Menge', '{"type":"trade","port":"a","good":"holz","action":"buy","amount":100000}'],
    ['Handel mit Menge als Text', '{"type":"trade","port":"a","good":"holz","action":"buy","amount":"5"}'],
    ['Handel mit unbekannter Aktion', '{"type":"trade","port":"a","good":"holz","action":"steal","amount":1}'],
    ['Handel mit seltsamer Ware', '{"type":"trade","port":"a","good":"__proto__","action":"buy","amount":1}'],
    ['Handel mit seltsamem Hafen', '{"type":"trade","port":"../x","good":"holz","action":"buy","amount":1}'],
    ['kein JSON', 'hallo'],
    ['leer', ''],
    ['Liste', '[1,2,3]'],
    ['null', 'null'],
    ['unbekannter Typ', '{"type":"teleport","x":1,"y":2}'],
    ['Ruder außerhalb', '{"type":"input","rudder":5,"sails":0}'],
    ['Ruder als Kommazahl', '{"type":"input","rudder":0.5,"sails":0}'],
    ['Segel außerhalb', '{"type":"input","rudder":0,"sails":3}'],
    ['Segel als Text', '{"type":"input","rudder":0,"sails":"2"}'],
    ['Anmeldung ohne Namen', '{"type":"join","protocol":1}'],
    ['Anmeldung mit leerem Namen', '{"type":"join","protocol":1,"name":"  "}'],
    ['Anmeldung ohne Version', '{"type":"join","name":"Anna"}'],
    ['kaputtes Kennzeichen', '{"type":"join","protocol":1,"name":"Anna","token":"../../etc"}'],
    ['zu lang', `{"type":"join","protocol":1,"name":"${'x'.repeat(600)}"}`],
  ])('verwirft: %s', (_label, raw) => {
    expect(parseClientMsg(raw)).toBeNull();
  });

  it('nimmt die Wahl zwischen Kapitän und Kapitänin nur als ja oder nein an', () => {
    const style = { type: 'style', ship: ' Wilde   Hilde ', look: 2, flag: 'rosa-halb-weiss-herz-hell' };
    expect(parseClientMsg(JSON.stringify(style))).toEqual({ ...style, ship: 'Wilde Hilde' });
    expect(parseClientMsg(JSON.stringify({ ...style, ship: '' }))).toMatchObject({ ship: '' });
    expect(parseClientMsg(JSON.stringify({ ...style, ship: 'x'.repeat(50) }))).toMatchObject({ ship: 'x'.repeat(18) });
    for (const bad of [{ look: 4 }, { look: -1 }, { look: 1.5 }, { look: '1' }, { ship: 5 }, { ship: 'x'.repeat(201) }, { flag: 'rosa' }, { flag: 'rosa-halb-weiss-herz-bunt' }, { flag: 'rosa-halb-weiss-<svg>-hell' }, { flag: null }]) {
      expect(parseClientMsg(JSON.stringify({ ...style, ...bad }))).toBeNull();
    }
    expect(parseClientMsg(JSON.stringify({ type: 'captain', female: true }))).toEqual({ type: 'captain', female: true });
    expect(parseClientMsg(JSON.stringify({ type: 'captain', female: false }))).toEqual({ type: 'captain', female: false });
    for (const bad of ['ja', 1, null, undefined, {}]) expect(parseClientMsg(JSON.stringify({ type: 'captain', female: bad }))).toBeNull();
  });

  it('nimmt Nachrichten zum Entern und Fechten nur in der richtigen Form an', () => {
    expect(parseClientMsg('{"type":"board","x":5}')).toEqual({ type: 'board' });
    expect(parseClientMsg('{"type":"giveUp"}')).toEqual({ type: 'giveUp' });
    expect(parseClientMsg('{"type":"answer","round":3,"choice":0}')).toEqual({ type: 'answer', round: 3, choice: 0 });
    for (const bad of [{}, { round: 1 }, { choice: 1 }, { round: 0, choice: 1 }, { round: 1.5, choice: 1 }, { round: 1, choice: -1 }, { round: 1, choice: 6 }, { round: '1', choice: 1 }, { round: 1, choice: null }]) {
      expect(parseClientMsg(JSON.stringify({ type: 'answer', ...bad }))).toBeNull();
    }
  });

  it('nimmt eigene Sprüche an und räumt sie auf', () => {
    const add = (taunt: unknown, answer: unknown = 'Kein Wunder, er lag auf deinem Tisch!') => parseClientMsg(JSON.stringify({ type: 'addSaying', taunt, answer }));
    expect(add('  Du  alter\n Fisch ')).toEqual({ type: 'addSaying', taunt: 'Du alter Fisch!', answer: 'Kein Wunder, er lag auf deinem Tisch!' });
    expect(add('Bist du ein Fisch?')).toMatchObject({ taunt: 'Bist du ein Fisch?' });
    for (const bad of ['', '   ', 'a', '!!!!!!', '12345', 5, null, undefined, 'x'.repeat(61), 'x'.repeat(300)]) expect(add(bad)).toBeNull();
    expect(add('Du alter Fisch!', '')).toBeNull();
    // Die längsten Sprüche mit Umlauten passen noch in eine Nachricht.
    expect(add('ä'.repeat(59), 'ö'.repeat(59))).not.toBeNull();
    expect(parseClientMsg('{"type":"removeSaying","id":"eigen_12"}')).toEqual({ type: 'removeSaying', id: 'eigen_12' });
    for (const id of ['fisch', 'eigen_0', 'eigen_', 'eigen_1x', 7, null]) expect(parseClientMsg(JSON.stringify({ type: 'removeSaying', id }))).toBeNull();
  });
});
