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
    expect(parseClientMsg(JSON.stringify({ type: 'join', protocol: 1, name: ' Anna ' }))).toEqual({
      type: 'join',
      protocol: 1,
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

  it.each([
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
});
