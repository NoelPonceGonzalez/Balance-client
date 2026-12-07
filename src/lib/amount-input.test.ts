import test from 'node:test';
import assert from 'node:assert/strict';
import { amountValue, applyTyping, parsePasted, rawFromNumber, settleDisplay, toDisplay , moneyFromText } from './amount-input.ts';

// Simula teclear carácter a carácter al final del campo, como lo haría el navegador.
function typeAll(chars: string, decimals = 2) {
  let display = '';
  let raw = '';
  for (const char of chars) {
    const next = display + char;
    const result = applyTyping(display, next, next.length, { decimals }, char);
    if (result) {
      display = result.display;
      raw = result.raw;
    }
  }
  return { display, raw };
}

test('vacío sigue vacío y nunca se convierte en un importe válido', () => {
  assert.equal(toDisplay(''), '');
  assert.equal(amountValue(''), null);
  const cleared = applyTyping('5', '', 0, {});
  assert.deepEqual(cleared, { raw: '', display: '', caret: 0 });
  assert.equal(Number(cleared?.raw) > 0, false);
});

test('se escribe en español: coma decimal y miles como el resto de Balance', () => {
  assert.deepEqual(typeAll('1234,56'), { display: '1234,56', raw: '1234.56' });
  assert.deepEqual(typeAll('12930,4'), { display: '12.930,4', raw: '12930.4' });
  assert.deepEqual(typeAll('1234567'), { display: '1.234.567', raw: '1234567' });
  // El punto tecleado (teclado de escritorio) es la coma decimal.
  assert.deepEqual(typeAll('99.8'), { display: '99,8', raw: '99.8' });
  // Empezar por la coma deja «0,».
  assert.deepEqual(typeAll(',5'), { display: '0,5', raw: '0.5' });
});

test('el valor canónico es el que Number() ya entendía (sin redondeo)', () => {
  for (const [typed, expected] of [['0,01', 0.01], ['1234,56', 1234.56], ['0,1', 0.1], ['250000', 250000]] as const) {
    assert.equal(Number(typeAll(typed).raw), expected);
  }
  assert.equal(Number(typeAll('0,00012345', 8).raw), 0.00012345);
});

test('no deja escribir más decimales de los que admite el campo, ni letras, ni dos comas', () => {
  assert.equal(typeAll('12,345').display, '12,34');
  assert.equal(typeAll('0,123456789', 8).display, '0,12345678');
  assert.equal(applyTyping('12', '12a', 3, {}, 'a'), null);
  assert.equal(applyTyping('1,2', '1,2,', 4, {}, ','), null);
  assert.equal(applyTyping('3', '3,', 2, { decimals: 0 }, ','), null);
});

test('un importe ya guardado con más decimales no se recorta al editarlo', () => {
  const display = toDisplay('12.345');
  assert.equal(display, '12,345');
  // Borrar el último dígito sí se acepta (no añade decimales).
  assert.deepEqual(applyTyping(display, '12,34', 5, {}), { raw: '12.34', display: '12,34', caret: 5 });
  // Escribir un dígito más, no.
  assert.equal(applyTyping(display, '12,3456', 7, {}, '6'), null);
});

test('no supera los dígitos que Number() representa sin perder precisión', () => {
  const long = typeAll('1234567890123456');
  assert.equal(long.raw, '123456789012345');
  assert.equal(String(Number(long.raw)), long.raw);
});

test('el cursor se queda junto al mismo dígito al reagrupar los miles', () => {
  // «1234|» + «5» → «12.345|»
  assert.deepEqual(applyTyping('1234', '12345', 5, {}, '5'), { raw: '12345', display: '12.345', caret: 6 });
  // Escribir en medio: «12.|345» + «9» → «129.345», cursor tras el 9.
  assert.deepEqual(applyTyping('12.345', '12.9345', 4, {}, '9'), { raw: '129345', display: '129.345', caret: 3 });
  // Borrar un dígito de en medio: «12.3|45» → «12.45» → «1245» (cuatro cifras, sin punto) con el cursor tras el 2.
  assert.deepEqual(applyTyping('12.345', '12.45', 3, {}), { raw: '1245', display: '1245', caret: 2 });
  // Borrar el punto de miles no borra nada: el número queda igual y el cursor no salta al final.
  const dot = applyTyping('12.345', '12345', 2, {});
  assert.equal(dot?.display, '12.345');
  assert.equal(dot?.caret, 2);
});

test('los ceros de la izquierda se quitan sin mover el cursor de sitio', () => {
  assert.deepEqual(applyTyping('0', '05', 2, {}, '5'), { raw: '5', display: '5', caret: 1 });
  assert.deepEqual(applyTyping('0,', '0,0', 3, {}, '0'), { raw: '0.0', display: '0,0', caret: 3 });
});

test('pegar desde un banco, un exchange o una hoja de cálculo', () => {
  assert.equal(parsePasted('1.234,56'), '1234.56');
  assert.equal(parsePasted('1,234.56'), '1234.56');
  assert.equal(parsePasted('€ 12,5'), '12.5');
  assert.equal(parsePasted('12,50 €'), '12.50');
  assert.equal(parsePasted('1 234,56'), '1234.56');
  assert.equal(parsePasted('1.234'), '1234');
  assert.equal(parsePasted('1.234', { decimals: 8 }), '1.234');
  assert.equal(parsePasted('0.00012', { decimals: 8 }), '0.00012');
  assert.equal(parsePasted('0.001'), null);
  assert.equal(parsePasted('0.50'), '0.50');
  assert.equal(parsePasted('1.234.567'), '1234567');
  assert.equal(parsePasted('-5'), null);
  assert.equal(parsePasted('hola'), null);
  assert.equal(parsePasted(''), null);
  assert.equal(parsePasted('12,345'), null);
});

test('al salir del campo en euros se completan los céntimos sin cambiar el número', () => {
  assert.equal(settleDisplay('99.8'), '99,80');
  assert.equal(settleDisplay('99'), '99');
  assert.equal(settleDisplay('99.'), '99');
  assert.equal(settleDisplay('0.00012', 8), '0,00012');
  assert.equal(Number('99.8'), Number('99.80'));
});

test('un número guardado vuelve al campo tal cual', () => {
  assert.equal(rawFromNumber(99.8), '99.8');
  assert.equal(rawFromNumber(0.0000001), '0.0000001');
  assert.equal(rawFromNumber(null), '');
  assert.equal(toDisplay(rawFromNumber(12930.4)), '12.930,4');
});

test('importe escrito a mano: los miles con punto no se leen como decimales', () => {
  assert.equal(moneyFromText('1.500'), 1500);
  assert.equal(moneyFromText('1.500,50'), 1500.5);
  assert.equal(moneyFromText('12,5'), 12.5);
  assert.equal(moneyFromText('12.5'), 12.5);
  assert.equal(moneyFromText(' 80 € '), 80);
  assert.ok(Number.isNaN(moneyFromText('')));
  assert.ok(Number.isNaN(moneyFromText('abc')));
});
