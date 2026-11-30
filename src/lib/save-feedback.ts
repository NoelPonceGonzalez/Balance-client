import { ApiError } from './api';

/**
 * Qué decir cuando un guardado no se confirma (Bloque F.2). Sin respuesta del servidor no se sabe si llegó:
 * se dice así y se pide revisar antes de repetir (el servidor frena los movimientos repetidos con su huella,
 * pero no las órdenes límite). Los errores de validación se enseñan tal cual los manda el servidor.
 */
export function saveErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'timeout') return 'El servidor ha tardado demasiado y no sabemos si se ha guardado. Revisa la lista antes de repetirlo.';
    if (error.status === 0) return 'Sin conexión con Balance: no se ha podido confirmar si se ha guardado. Revisa la lista antes de repetirlo.';
    if (error.status >= 500) return `${error.message.replace(/\.$/, '')}. Prueba otra vez en un momento; si dudas, revisa antes la lista.`;
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'No se ha podido guardar.';
}

/** Lo que corrige quien escribe (falta el importe, la pieza…): se enseña junto al formulario, sin alarma. */
export class FormProblem extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}
