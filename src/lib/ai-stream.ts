/**
 * MACROFASE 04 (C) — Cliente del asistente. La respuesta llega por streaming (text/event-stream) sobre un POST con
 * las mismas cabeceras que `api()` (EventSource no permite enviar el token). Lo que se enseña sale tal cual del
 * servidor: no hay texto de relleno ni animaciones que simulen pensar.
 */
import { ApiError } from './api';
import { freshToken } from './session';

export interface AiSource {
  tool: string;
  title: string;
  asOf: string;
  quality: 'complete' | 'partial' | 'estimated' | 'unknown';
  basis: 'confirmed' | 'forecast' | 'mixed';
  unknowns: string[];
  simulation: boolean;
}

export interface AiMessage {
  role: 'user' | 'assistant';
  text: string;
  at?: string;
  kind: 'question' | 'answer' | 'action' | 'advice' | 'error';
  sources?: AiSource[];
  ungrounded?: string[];
  demo?: boolean;
}

export type AskEvent =
  | { type: 'meta'; mode: 'off' | 'demo' | 'live' | 'not-configured'; demo: boolean }
  | { type: 'tool'; name: string; title: string | null; ok: boolean }
  | { type: 'delta'; text: string }
  | { type: 'done'; conversationId: string | null; saved: boolean; message: AiMessage; suggestions: string[]; limited: boolean }
  | { type: 'error'; code: string; message: string };

/** Lector incremental de eventos SSE: admite trozos partidos en cualquier punto y finales de línea CRLF. */
export class SseReader {
  private buffer = '';
  push(chunk: string): AskEvent[] {
    this.buffer += chunk.replace(/\r\n?/g, '\n');
    const out: AskEvent[] = [];
    let cut = this.buffer.indexOf('\n\n');
    while (cut >= 0) {
      const block = this.buffer.slice(0, cut);
      this.buffer = this.buffer.slice(cut + 2);
      let name = 'message';
      const data: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith(':')) continue;
        if (line.startsWith('event:')) name = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
      if (data.length) {
        try {
          const payload = JSON.parse(data.join('\n')) as Record<string, unknown>;
          out.push({ ...payload, type: name } as AskEvent);
        } catch {
          // Un bloque ilegible se descarta: nunca se inventa contenido.
        }
      }
      cut = this.buffer.indexOf('\n\n');
    }
    return out;
  }
}

/** Con «ocultar cifras» activo, las cifras de las respuestas también se ocultan. */
export function maskNumbers(text: string): string {
  return text.replace(/[-−+]?\d[\d.,  ]*\d|\d/g, '•••');
}

export async function askStream(
  body: { question: string; conversationId: string | null },
  options: { signal: AbortSignal; onEvent: (event: AskEvent) => void },
): Promise<void> {
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'text/event-stream' });
  const token = await freshToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const gate = sessionStorage.getItem('pat_gate');
  if (gate) headers.set('X-Balance-Gate', gate);
  let response: Response;
  try {
    response = await fetch('/api/ai/ask', { method: 'POST', headers, body: JSON.stringify(body), signal: options.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new ApiError('Consulta cancelada.', 499, 'cancelled');
    throw new ApiError('No hay conexión con el servidor.', 0, 'offline');
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}) as Record<string, string>);
    if (data.code === 'lock') {
      sessionStorage.removeItem('pat_gate');
      window.dispatchEvent(new Event('pat-lock'));
    }
    throw new ApiError(data.error || 'No se ha podido completar.', response.status, data.code);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const sse = new SseReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const event of sse.push(decoder.decode(value, { stream: true }))) options.onEvent(event);
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new ApiError('Consulta cancelada.', 499, 'cancelled');
    throw new ApiError('Se ha cortado la conexión.', 0, 'offline');
  }
}

export const QUALITY_TEXT: Record<AiSource['quality'], string> = {
  complete: 'completo',
  estimated: 'con estimaciones',
  partial: 'faltan datos',
  unknown: 'sin datos',
};
