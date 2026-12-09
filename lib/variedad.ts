import type { Especificacion } from './diseno';

// La variedad no se le pide al modelo: se garantiza aquí.
// Si la especificación repite lo que ya salió en las últimas piezas, se cambia
// a la opción menos usada. El modelo propone; el sistema evita la repetición.

const TRATAMIENTOS = ['sombra', 'caja', 'outline', 'barra', 'degradado', 'solido', 'highlight'] as const;
const POSICIONES = ['inferior_izq', 'superior_der', 'inferior_der', 'superior_izq', 'centro'] as const;
const ALINEACIONES = ['izq', 'der', 'centro'] as const;
const COLORES = ['acento_marca', 'neutro', 'de_la_foto', 'duotono'] as const;
const ESCALAS = ['dominante', 'equilibrado', 'discreto'] as const;

export type Huella = {
  tratamiento: string;
  posicion: string;
  alineacion: string;
  color: string;
  escala: string;
};

function menosUsado<T extends string>(opciones: readonly T[], recientes: string[], actual: T): T {
  const cuenta = new Map<string, number>();
  for (const o of opciones) cuenta.set(o, 0);
  for (const r of recientes) {
    if (cuenta.has(r)) cuenta.set(r, (cuenta.get(r) || 0) + 1);
  }
  let mejor: T = actual;
  let menor = Number.MAX_SAFE_INTEGER;
  for (const o of opciones) {
    const n = cuenta.get(o) || 0;
    if (n < menor) {
      menor = n;
      mejor = o;
    }
  }
  return menor === 0 ? mejor : actual;
}

export function variar(spec: Especificacion, anteriores: Huella[]): Especificacion {
  const ultimas = anteriores.slice(-4);
  const tratos = ultimas.map((h) => h.tratamiento);
  const posiciones = ultimas.map((h) => h.posicion);
  const alineaciones = ultimas.map((h) => h.alineacion);
  const colores = ultimas.map((h) => h.color);
  const escalas = ultimas.map((h) => h.escala);

  const repetido = ultimas.length > 0 && ultimas[ultimas.length - 1].tratamiento === spec.tratamiento && ultimas[ultimas.length - 1].posicion === spec.posicion;

  const tratamiento = repetido ? menosUsado(TRATAMIENTOS, tratos, spec.tratamiento) : spec.tratamiento;
  const posicion = repetido ? menosUsado(POSICIONES, posiciones, spec.posicion) : spec.posicion;
  const alineacion = ultimas.filter((h) => h.alineacion === spec.alineacion).length >= 2 ? menosUsado(ALINEACIONES, alineaciones, spec.alineacion) : spec.alineacion;
  const color = ultimas.length >= 2 && ultimas.every((h) => h.color === spec.color) ? menosUsado(COLORES, colores, spec.color) : spec.color;
  const escala = ultimas.length >= 2 && ultimas.every((h) => h.escala === spec.escala) ? menosUsado(ESCALAS, escalas, spec.escala) : spec.escala;

  return { ...spec, tratamiento, posicion, alineacion, color, escala };
}