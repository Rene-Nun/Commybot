// lib/diseno.ts
//
// El contrato del diseño. El director de arte (un modelo) decide la composición
// y el renderizador la ejecuta. No es una lista de plantillas: es una estructura
// con geometría propia y un titular partido en líneas por decisión, no por ancho.

export const ESTRUCTURAS = ['banda', 'panel'] as const;
export const ESCALAS = ['dominante', 'equilibrado', 'discreto'] as const;
export const ALINEACIONES = ['izq', 'centro', 'der'] as const;
export const BASES = ['oscuro', 'claro'] as const;
export const LOGOS = ['banda', 'esquina', 'ninguno'] as const;
export const TRANSFORMS = ['none', 'upper', 'lower', 'capitalize'] as const;

export type Estructura = (typeof ESTRUCTURAS)[number];
export type Escala = (typeof ESCALAS)[number];
export type Alineacion = (typeof ALINEACIONES)[number];
export type Base = (typeof BASES)[number];
export type LogoTratamiento = (typeof LOGOS)[number];
export type Transform = (typeof TRANSFORMS)[number];

// Una línea del titular es una decisión de composición: qué dice y con qué
// jerarquía. El salto lo pone el director; el motor no lo recalcula.
export type LineaTitular = {
  texto: string;
  escala?: number;
  peso?: number;
  color?: string;
  transform?: Transform;
  espaciado?: number;
};

export type Especificacion = {
  estructura: Estructura;
  etiqueta: string;
  titular: LineaTitular[];
  apoyo: string;
  alineacion: Alineacion;
  interlineado: number;
  espaciado_letras: number;
  escala: Escala;
  color_base: Base;
  logo: LogoTratamiento;
  foto: { foco: number; oscurecer: number };
};

export const TAMANO_BASE: Record<Escala, number> = {
  dominante: 104,
  equilibrado: 84,
  discreto: 66,
};

type Crudo = Record<string, unknown>;

function txt(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function num(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function elige<T extends string>(v: unknown, permitidos: readonly T[], def: T): T {
  return typeof v === 'string' && (permitidos as readonly string[]).includes(v) ? (v as T) : def;
}

// Si el director no manda líneas, se parte el respaldo en bloques cortos.
// Es el único lugar donde el motor decide saltos, y es un plan B.
function partirDeGolpe(texto: string): LineaTitular[] {
  const palabras = texto.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!palabras.length) return [{ texto: 'Tu marca', escala: 1 }];
  const porLinea = palabras.length <= 2 ? 1 : palabras.length <= 4 ? 2 : 3;
  const lineas: LineaTitular[] = [];
  for (let i = 0; i < palabras.length; i += porLinea) {
    lineas.push({ texto: palabras.slice(i, i + porLinea).join(' '), escala: i === 0 ? 0.6 : 1 });
  }
  return lineas.slice(0, 4);
}

export function normalizarEspecificacion(crudo: Crudo, respaldo: string): Especificacion {
  const c = crudo && typeof crudo === 'object' ? crudo : {};
  const estructura = elige(c.estructura, ESTRUCTURAS, 'banda');
  const escala = elige(c.escala, ESCALAS, 'equilibrado');
  const alineacion = elige(c.alineacion, ALINEACIONES, 'izq');
  const color_base = elige(c.color_base, BASES, 'oscuro');
  const logo = elige(c.logo, LOGOS, 'banda');

  const crudas: LineaTitular[] = [];
  const entrada = Array.isArray(c.titular) ? (c.titular as unknown[]) : [];
  for (const item of entrada) {
    if (typeof item === 'string') {
      const t = txt(item, 40);
      if (t) crudas.push({ texto: t, escala: 1 });
      continue;
    }
    if (item && typeof item === 'object') {
      const o = item as Crudo;
      const t = txt(o.texto, 40);
      if (!t) continue;
      const peso = num(o.peso, 900, 100, 900);
      crudas.push({
        texto: t,
        escala: num(o.escala, 1, 0.3, 1.6),
        peso: Math.round(peso / 100) * 100,
        color: txt(o.color, 24) || undefined,
        transform: elige(o.transform, TRANSFORMS, 'none'),
        espaciado: num(o.espaciado, 0, -0.04, 0.3),
      });
    }
  }

  const titular = crudas.length ? crudas.slice(0, 4) : partirDeGolpe(respaldo);

  const f = c.foto && typeof c.foto === 'object' ? (c.foto as Crudo) : {};
  const foto = {
    foco: num(f.foco, 0.45, 0, 1),
    oscurecer: num(f.oscurecer, 0, 0, 0.85),
  };

  return {
    estructura,
    etiqueta: txt(c.etiqueta, 20).toUpperCase(),
    titular,
    apoyo: txt(c.apoyo, 64),
    alineacion,
    interlineado: num(c.interlineado, 0.94, 0.8, 1.4),
    espaciado_letras: num(c.espaciado_letras, 0, -0.03, 0.25),
    escala,
    color_base,
    logo,
    foto,
  };
}

export const EJEMPLO: Especificacion = normalizarEspecificacion(
  {
    estructura: 'banda',
    etiqueta: 'Ya llegó',
    titular: [
      { texto: 'CHAMARRAS', escala: 1, peso: 900 },
      { texto: 'nuevas', escala: 0.9, peso: 700, color: 'acento' },
    ],
    apoyo: 'Tallas S a XL · Cambios sin problema',
  },
  'Chamarras nuevas'
);
