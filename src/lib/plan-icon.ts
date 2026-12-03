/**
 * M06.5: icono de cada plan, elegido solo a partir de su nombre (y, si el nombre no dice nada, de su tipo).
 * Es presentación: no se guarda ni cambia nada del plan. La primera regla que coincide gana, así que van de más
 * concreta a más general. Se compara sin tildes ni mayúsculas y por palabras enteras o su comienzo.
 */
export type PlanIconKey =
  | 'plane' | 'home' | 'food' | 'drink' | 'car' | 'bike' | 'party' | 'gift' | 'heart' | 'baby' | 'pet' | 'study' | 'health' | 'sport'
  | 'music' | 'ticket' | 'tech' | 'watch' | 'sofa' | 'tools' | 'work' | 'sun' | 'snow' | 'tent' | 'shield' | 'bitcoin' | 'invest' | 'bank'
  | 'cart' | 'piggy' | 'bag' | 'layers' | 'users';

const RULES: [PlanIconKey, string[]][] = [
  ['shield', ['emergencia', 'colchon', 'imprevisto', 'seguro']],
  ['bitcoin', ['bitcoin', 'btc', 'cripto', 'crypto', 'ethereum', 'eth']],
  ['invest', ['inversion', 'invertir', 'etf', 'acciones', 'bolsa', 'fondo indexado', 'indexado', 'cartera']],
  ['snow', ['esqui', 'nieve', 'navidad', 'reyes', 'invierno']],
  ['sun', ['playa', 'verano', 'vacaciones', 'crucero', 'isla']],
  ['tent', ['fin de semana', 'finde', 'escapada', 'camping', 'acampada', 'casa rural', 'rural', 'excursion', 'ruta', 'camino']],
  ['plane', ['viaje', 'vuelo', 'vuelos', 'interrail', 'erasmus', 'luna de miel', 'italia', 'paris', 'londres', 'japon', 'lisboa', 'roma', 'nueva york', 'tailandia', 'oporto', 'berlin', 'amsterdam', 'marruecos', 'mexico']],
  ['heart', ['boda', 'aniversario', 'pareja', 'san valentin', 'pedida']],
  ['baby', ['bebe', 'embarazo', 'bautizo', 'comunion', 'canastilla', 'guarderia']],
  ['party', ['cumple', 'cumpleanos', 'fiesta', 'despedida', 'evento', 'celebracion', 'nochevieja', 'fallas', 'feria', 'carnaval']],
  ['gift', ['regalo', 'regalos', 'amigo invisible', 'detalle']],
  ['drink', ['cervezas', 'cerveza', 'canas', 'copas', 'bar', 'vermut', 'tardeo']],
  ['food', ['cena', 'comida', 'almuerzo', 'desayuno', 'restaurante', 'barbacoa', 'paella', 'tapas', 'brunch', 'merienda', 'pizza', 'sushi']],
  ['cart', ['compra', 'super', 'supermercado', 'mercadona', 'despensa']],
  ['home', ['piso', 'casa', 'hogar', 'alquiler', 'hipoteca', 'entrada', 'vivienda', 'mudanza', 'comunidad', 'facturas', 'luz', 'gastos comunes']],
  ['sofa', ['muebles', 'sofa', 'cocina', 'salon', 'colchon nuevo', 'decoracion', 'ikea']],
  ['tools', ['reforma', 'obra', 'arreglo', 'reparacion', 'taller', 'averia']],
  ['bike', ['bici', 'bicicleta', 'patinete']],
  ['car', ['coche', 'moto', 'furgo', 'furgoneta', 'gasolina', 'carnet', 'itv']],
  ['pet', ['perro', 'gato', 'mascota', 'veterinario']],
  ['study', ['master', 'carrera', 'universidad', 'curso', 'estudios', 'oposicion', 'oposiciones', 'matricula', 'colegio', 'academia', 'ingles']],
  ['health', ['dentista', 'medico', 'salud', 'operacion', 'gafas', 'ortodoncia', 'fisio']],
  ['sport', ['gimnasio', 'gym', 'padel', 'futbol', 'maraton', 'deporte', 'crossfit']],
  ['music', ['concierto', 'festival', 'guitarra', 'piano', 'musica']],
  ['ticket', ['entradas', 'teatro', 'cine', 'partido', 'abono']],
  ['watch', ['reloj', 'rolex', 'joya', 'anillo']],
  ['tech', ['movil', 'iphone', 'ordenador', 'portatil', 'macbook', 'ipad', 'tablet', 'consola', 'play', 'camara', 'tele', 'television']],
  ['work', ['negocio', 'empresa', 'autonomo', 'oficina', 'proyecto']],
  ['bank', ['impuestos', 'hacienda', 'renta', 'deuda', 'prestamo', 'jubilacion', 'pension']],
  ['piggy', ['ahorro', 'ahorrar', 'hucha', 'poco a poco', 'objetivo', 'meta']],
];

function normalize(text: string): string {
  return ` ${text.normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
}

export function planIconKey(plan: { name?: string; kind?: string; tandas?: boolean }): PlanIconKey {
  const name = normalize(plan.name || '');
  for (const [key, words] of RULES) {
    // Palabra entera, o comienzo de palabra para las de 5 letras o más («cumple» → «cumpleaños»).
    if (words.some((word) => name.includes(` ${word} `) || (word.length >= 5 && name.includes(` ${word}`)))) return key;
  }
  if (plan.tandas) return 'layers';
  if (plan.kind === 'gastos') return 'users';
  if (plan.kind === 'inversion') return 'invest';
  if (plan.kind === 'patrimonio') return 'bag';
  return 'piggy';
}
