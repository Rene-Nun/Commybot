// lib/diseno.ts
//
// El contrato del diseño: lo emite el director de arte (un modelo) y lo ejecuta
// el renderizador. No es una lista de diseños ni de prohibiciones: es un vocabulario
// de capacidades con parámetros. La variedad sale de combinar, no de enumerar.

export const TRANSFORMS = ['none', 'upper', 'lower', 'capitalize'] as const;
export const ALINEACIONES = ['izq', 'der', 'centro'] as const;
export const DECORACIONES = ['none', 'subrayado', 'tachado', 'resaltado'] as const;
export const ORIENTACIONES = ['horizontal', 'vertical', 'apilado'] as const;
export const TRATAMIENTOS = ['solido', 'outline', 'sombra', 'caja', 'barra', 'degradado', 'highlight', 'recorte'] as const;
export const CAPAS = ['sobre_foto', 'detras_sujeto', 'en_banda'] as const;
export const JERARQUIAS = ['uniforme', 'contraste_peso', 'contraste_tamano', 'contraste_color'] as const;
export const ESCALAS = ['dominante', 'equilibrado', 'discreto'] as const;
export const POSICIONES = ['superior_izq', 'superior_der', 'inferior_izq', 'inferior_der', 'centro', 'zona_de_aire'] as const;
export const COLORES = ['acento_marca', 'neutro', 'de_la_foto', 'duotono'] as const;
export const LOGOS = ['lockup', 'esquina', 'integrado', 'marca_de_agua'] as const;

export type Transform = (typeof TRANSFORMS)[number];
export type Alineacion = (typeof ALINEACIONES)[number];
export type Decoracion = (typeof DECORACIONES)[number];
export type Orientacion = (typeof ORIENTACIONES)[number];
export type Tratamiento = (typeof TRATAMIENTOS)[number];
export type Capa = (typeof CAPAS)[number];
export type Jerarquia = (typeof JERARQUIAS)[number];
export type Escala = (typeof ESCALAS)[number];
export type Posicion = (typeof POSICIONES)[number];
export type ColorEstrategia = (typeof COLORES)[number];
export type LogoTratamiento = (typeof LOGOS)[number];

export type Segmento = {
  texto: string;
  peso?: number;
  escala?: number;
  color?: string;
  transform?: Transform;
  italic?: boolean;
  fuente?: string;
  rotacion?: number;
  espaciado?: number;
  decoracion?: Decoracion;
  alineacion?: Alineacion;
};

export type Especificacion = {
  titular: Segmento[];
  alineacion: Alineacion;
  interlineado: number;
  espaciado_letras: number;
  rotacion: number;
  orientacion: Orientacion;
  ancho_max: number;
  tratamiento: Tratamiento;
  capa: Capa;
  jerarquia: Jerarquia;
  escala: Escala;
  posicion: Posicion;
  color: ColorEstrategia;
  logo: LogoTratamiento;
};

export const TAMANO_BASE: Record<Escala, number> = {
  dominante: 108,
  equilibrado: 72,
  discreto: 46,
};

// --- normalización: el director puede equivocarse, el sistema no ---

type Crudo = Record<string, unknown>;

function txt(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function elige<T extends string>(v: unknown, permitidos: readonly T[], def: T): T {
  return typeof v === 'string' && (permitidos as readonly string[]).includes(v) ? (v as T) : def;
}

function num(v: unknown, def: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

function colorValido(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  if (v === 'acento' || v === 'neutro') return v;
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
  return undefined;
}

// Convierte lo que devuelva el modelo en una especificación siempre válida.
export function normalizarEspecificacion(raw: unknown, titularRespaldo?: string): Especificacion {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Crudo;
  const segsRaw = Array.isArray(r.titular) ? r.titular : [];
  const titular: Segmento[] = [];
  for (const s of segsRaw.slice(0, 6)) {
    const o = (s && typeof s === 'object' ? s : {}) as Crudo;
    const t = txt(o.texto, 90);
    if (!t) continue;
    titular.push({
      texto: t,
      peso: num(o.peso, 800, 100, 900),
      escala: num(o.escala, 1, 0.5, 2.4),
      color: colorValido(o.color),
      transform: elige(o.transform, TRANSFORMS, 'none'),
      italic: Boolean(o.italic),
      rotacion: o.rotacion === undefined ? undefined : num(o.rotacion, 0, -12, 12),
      espaciado: o.espaciado === undefined ? undefined : num(o.espaciado, 0, -6, 20),
      decoracion: elige(o.decoracion, DECORACIONES, 'none'),
      alineacion: o.alineacion ? elige(o.alineacion, ALINEACIONES, 'izq') : undefined,
    });
  }
  if (!titular.length) {
    const respaldo = txt(titularRespaldo, 90) || 'Visítanos hoy';
    titular.push({ texto: respaldo, peso: 800, escala: 1 });
  }

  return {
    titular,
    alineacion: elige(r.alineacion, ALINEACIONES, 'izq'),
    interlineado: num(r.interlineado, 1.12, 1, 1.6),
    espaciado_letras: num(r.espaciado_letras, 0, -8, 24),
    rotacion: num(r.rotacion, 0, -12, 12),
    orientacion: elige(r.orientacion, ORIENTACIONES, 'horizontal'),
    ancho_max: num(r.ancho_max, 880, 320, 960),
    tratamiento: elige(r.tratamiento, TRATAMIENTOS, 'sombra'),
    capa: elige(r.capa, CAPAS, 'sobre_foto'),
    jerarquia: elige(r.jerarquia, JERARQUIAS, 'uniforme'),
    escala: elige(r.escala, ESCALAS, 'equilibrado'),
    posicion: elige(r.posicion, POSICIONES, 'inferior_izq'),
    color: elige(r.color, COLORES, 'neutro'),
    logo: elige(r.logo, LOGOS, 'esquina'),
  };
}

export const EJEMPLO: Especificacion = {
  titular: [
    { texto: 'TUS TENIS', peso: 300, transform: 'upper', espaciado: 2 },
    { texto: 'al 30%', peso: 900, color: 'acento', escala: 1.4 },
  ],
  alineacion: 'izq',
  interlineado: 1.1,
  espaciado_letras: -1,
  rotacion: 0,
  orientacion: 'horizontal',
  ancho_max: 780,
  tratamiento: 'sombra',
  capa: 'sobre_foto',
  jerarquia: 'contraste_peso',
  escala: 'dominante',
  posicion: 'inferior_izq',
  color: 'neutro',
  logo: 'esquina',
};