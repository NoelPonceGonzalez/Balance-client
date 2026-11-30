import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './api.ts';
import { FormProblem, saveErrorText } from './save-feedback.ts';

test('sin respuesta del servidor no se afirma que no se haya guardado', () => {
  const offline = saveErrorText(new ApiError('No hay conexión con el servidor.', 0, 'offline'));
  assert.match(offline, /no se ha podido confirmar/);
  assert.match(offline, /Revisa la lista antes de repetirlo/);
  const slow = saveErrorText(new ApiError('El servidor ha tardado demasiado.', 0, 'timeout'));
  assert.match(slow, /no sabemos si se ha guardado/);
});

test('los errores del servidor y de validación se enseñan tal cual', () => {
  assert.equal(saveErrorText(new ApiError('La cantidad supera lo que tienes.', 400)), 'La cantidad supera lo que tienes.');
  assert.match(saveErrorText(new ApiError('Algo ha fallado.', 500)), /^Algo ha fallado\. Prueba otra vez/);
  assert.equal(saveErrorText(new FormProblem('Escribe el importe.', 'amount')), 'Escribe el importe.');
  assert.equal(saveErrorText('raro'), 'No se ha podido guardar.');
});
