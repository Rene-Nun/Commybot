import type { Especificacion, Estructura, Base, Alineacion, Escala } from './diseno';

// La variedad no se le pide al modelo: se garantiza aquí.
// Si la pieza repite la estructura de la anterior, se cambia a la menos usada.

const ESTRUCTURAS: readonly Estructura[] = ['banda', 'panel'];
const BASES: readonly Base[] = ['oscuro', 'claro'];
const ALINEACIONES: readonly Alineacion[] = ['izq', 'centro', 'der'];
const ESCALAS: readonly Escala[] = ['dominante', 'equilibrado', 'discreto'];

export type Huella = {
  estructura: string;
  base: string;
  alineacion: string;
  escala: string;
};

function menosUsado<T extends string>(opciones: readonly T[], recientes: string[], actual: T): T {
  const cuenta = new Map<string, number>();
  for (const o of opciones) cuenta.set(o, 0);
  for (const r of recientes) if (cuenta.has(r)) cuenta.set(r, (cuenta.get(r) || 0) + 1);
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
  const ultimas = (Array.isArray(anteriores) ? anteriores : []).slice(-4);
  if (!ultimas.length) return spec;

  const estructuras = ultimas.map((h) => h.estructura);
  const bases = ultimas.map((h) => h.base);
  const alineaciones = ultimas.map((h) => h.alineacion);
  const escalas = ultimas.map((h) => h.escala);

  const ultima = ultimas[ultimas.length - 1];
  const estructura = ultima.estructura === spec.estructura ? menosUsado(ESTRUCTURAS, estructuras, spec.estructura) : spec.estructura;
  const color_base = ultima.base === spec.color_base ? menosUsado(BASES, bases, spec.color_base) : spec.color_base;
  const alineacion = ultimas.filter((h) => h.alineacion === spec.alineacion).length >= 2 ? menosUsado(ALINEACIONES, alineaciones, spec.alineacion) : spec.alineacion;
  const escala = ultimas.length >= 3 && ultimas.every((h) => h.escala === spec.escala) ? menosUsado(ESCALAS, escalas, spec.escala) : spec.escala;

  return { ...spec, estructura, color_base, alineacion, escala };
}

export function huella(spec: Especificacion): Huella {
  return { estructura: spec.estructura, base: spec.color_base, alineacion: spec.alineacion, escala: spec.escala };
}
