import test from 'node:test';
import assert from 'node:assert/strict';
import { maskNumbers, SseReader } from './ai-stream.ts';

test('SSE: eventos partidos en cualquier punto, CRLF y comentarios', () => {
  const reader = new SseReader();
  const text = 'event: meta\r\ndata: {"mode":"demo","demo":true}\r\n\r\n: ping\n\nevent: delta\ndata: {"type":"delta","text":"Hola "}\n\nevent: done\ndata: {"conversationId":null,"saved":false,"message":{"role":"assistant","text":"Hola","kind":"answer"},"suggestions":[],"limited":false}\n\n';
  const events = [];
  for (let index = 0; index < text.length; index += 7) events.push(...reader.push(text.slice(index, index + 7)));
  assert.deepEqual(events.map((event) => event.type), ['meta', 'delta', 'done']);
  assert.equal((events[1] as { text: string }).text, 'Hola ');
  assert.equal((events[0] as { demo: boolean }).demo, true);
});

test('SSE: un bloque ilegible se descarta sin inventar nada', () => {
  const reader = new SseReader();
  assert.deepEqual(reader.push('event: delta\ndata: {roto\n\n'), []);
  assert.equal(reader.push('event: error\ndata: {"code":"timeout","message":"x"}\n\n')[0].type, 'error');
});

test('el nombre del evento manda sobre un campo type del contenido', () => {
  const reader = new SseReader();
  assert.equal(reader.push('event: tool\ndata: {"type":"delta","name":"net_worth"}\n\n')[0].type, 'tool');
});

test('ocultar cifras también en las respuestas', () => {
  assert.equal(maskNumbers('Tu patrimonio es 61.234,56 € (12,1 %) a 3 meses.'), 'Tu patrimonio es ••• € (••• %) a ••• meses.');
  assert.equal(maskNumbers('Sin cifras.'), 'Sin cifras.');
});
