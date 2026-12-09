// lib/diseno.ts
//
// El contrato. El modelo ya no decide tamaños, pesos ni interlineados: eso es
// una escala del sistema. Decide papel (qué línea carga el golpe) y palabras.
// Todo lo que se puede contar, se cuenta aquí y no se le pide al modelo.

export const ESTRUCTURAS = ['banda', 'panel'] as const;
export const ESCALAS = ['dominante', 'equilibrado', 'discreto'] as const;
export const ALINEACIONES = ['izq', 'centro', 'der'] as const;
export const BASES = ['oscuro', 'claro'] as const;
export const ROLES = ['principal', 'secundaria'] as const;

export type Estructura = (typeof ESTRUCTURAS)[number];
export type Escala = (typeof ESCALAS)[number];
export type Alineacion = (typeof ALINEACIONES)[number];
export type Base = (typeof BASES)[number];
export type Rol = (typeof ROLES)[number];

export type LineaTitular = { texto: string; rol: Rol; color?: string };

export type Especificacion = {
  estructura: Estructura;
  etiqueta: string;
  titular: LineaTitular[];
  apoyo: string;
  alineacion: Alineacion;
  escala: Escala;
  color_base: Base;
  foto: { foco: number; oscurecer: number };
};

// La escala tipográfica. Un solo sistema para todas las piezas: así dos
// diseños distintos se ven de la misma casa.
export const ESCALA_TIPO = {
  dominante: 116,
  equilibrado: 96,
  discreto: 78,
} as const;

export const REM = {
  etiqueta: { rel: 0.2, peso: 700, track: 0.1, lead: 1 },
  principal: { rel: 1, peso: 900, track: -0.015, lead: 0.94 },
  secundaria: { rel: 0.52, peso: 500, track: 0, lead: 1 },
  apoyo: { rel: 0.17, peso: 400, track: 0.005, lead: 1 },
} as const;

// Palabras que no sostienen una línea: si una línea queda con una sola de
// estas, está mal cortada.
const VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'u',
  'a', 'en', 'con', 'por', 'para', 'que', 'al', 'se', 'su', 'sus', 'lo', 'mi', 'tu',
  'mas', 'sin', 'ya', 'no', 'es', 'son', 'the', 'and', 'of',
]);

export function palabras(s: string): string[] {
  return s.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
}

export function normal(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Un titular de banner son dos o tres palabras. Se cuenta, no se pide.
export function titularCorto(t: string): boolean {
  const p = palabras(t);
  return p.length >= 1 && p.length <= 3 && t.length <= 26;
}

export function apoyoCorto(a: string): boolean {
  return palabras(a).length <= 5;
}

export function comparte(a: string, b: string): boolean {
  const pa = normal(a).split(' ').filter((w) => w && !VACIAS.has(w));
  const pb = new Set(normal(b).split(' ').filter((w) => w && !VACIAS.has(w)));
  return pa.some((w) => pb.has(w));
}

function esVacia(p: string): boolean {
  return VACIAS.has(normal(p));
}

// Cortes con reglas objetivas: sin palabras partidas, sin líneas de una sola
// palabra vacía, sin empezar con signo de puntuación.
function limpiar(lineas: LineaTitular[]): LineaTitular[] {
  const out: LineaTitular[] = [];
  for (const l of lineas) {
    let texto = l.texto.replace(/\s+/g, ' ').trim();
    if (!texto) continue;
    texto = texto.replace(/^[,.;:!?]+/, '').trim();
    if (!texto) continue;
    const p = palabras(texto);
    if (out.length && p.length === 1 && esVacia(p[0])) {
      out[out.length - 1].texto += ' ' + texto;
      continue;
    }
    if (out.length && p.length > 1 && esVacia(p[0])) {
      out[out.length - 1].texto += ' ' + p[0];
      texto = p.slice(1).join(' ');
    }
    out.push({ texto, rol: l.rol, color: l.color });
  }
  return out;
}

// Reparto determinista cuando el modelo no da cortes usables.
export function partirTitular(texto: string): LineaTitular[] {
  const p = palabras(texto).slice(0, 3);
  if (!p.length) return [{ texto: 'Tu marca', rol: 'principal' }];
  if (p.length === 1) return [{ texto: p[0], rol: 'principal' }];
  if (p.length === 2) return [{ texto: p[0], rol: 'secundaria' }, { texto: p[1], rol: 'principal' }];
  return limpiar([
    { texto: p[0], rol: 'secundaria' },
    { texto: p.slice(1).join(' '), rol: 'principal' },
  ]);
}

export function cortesValidos(titular: string, lineas: LineaTitular[]): boolean {
  if (!lineas.length || lineas.length > 3) return false;
  const propias = new Set(normal(titular).split(' ').filter(Boolean));
  const dichas = normal(lineas.map((l) => l.texto).join(' ')).split(' ').filter(Boolean);
  if (!dichas.length) return false;
  if (dichas.some((w) => !propias.has(w))) return false;
  if (dichas.length < propias.size) return false;
  const limpias = limpiar(lineas);
  if (limpias.length !== lineas.length) return false;
  if (limpias.length > 1 && palabras(limpias[0].texto).length === 1 && esVacia(palabras(limpias[0].texto)[0])) return false;
  const principales = limpias.filter((l) => l.rol === 'principal');
  if (principales.length !== 1) return false;
  return true;
}

type Crudo = Record<string, unknown>;

function texto(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function num(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

function elige<T extends string>(v: unknown, ok: readonly T[], def: T): T {
  return typeof v === 'string' && (ok as readonly string[]).includes(v) ? (v as T) : def;
}

export function normalizarEspecificacion(crudo: Crudo, respaldo: string): Especificacion {
  const c = crudo && typeof crudo === 'object' ? crudo : {};

  const crudas: LineaTitular[] = [];
  for (const item of Array.isArray(c.titular) ? (c.titular as unknown[]) : []) {
    if (typeof item === 'string') {
      const t = texto(item, 40);
      if (t) crudas.push({ texto: t, rol: 'principal' });
    } else if (item && typeof item === 'object') {
      const o = item as Crudo;
      const t = texto(o.texto, 40);
      if (!t) continue;
      crudas.push({ texto: t, rol: elige(o.rol, ROLES, 'principal'), color: texto(o.color, 20) || undefined });
    }
  }

  const titular: LineaTitular[] = crudas.length
    ? (crudas.filter((l) => l.rol === 'principal').length === 1 ? limpiar(crudas) : partirTitular(crudas.map((l) => l.texto).join(' ')))
    : partirTitular(respaldo);

  const f = c.foto && typeof c.foto === 'object' ? (c.foto as Crudo) : {};

  return {
    estructura: elige(c.estructura, ESTRUCTURAS, 'banda'),
    etiqueta: texto(c.etiqueta, 18).toUpperCase(),
    titular: titular.slice(0, 3),
    apoyo: texto(c.apoyo, 44),
    alineacion: elige(c.alineacion, ALINEACIONES, 'izq'),
    escala: elige(c.escala, ESCALAS, 'equilibrado'),
    color_base: elige(c.color_base, BASES, 'oscuro'),
    foto: { foco: num(f.foco, 0.45, 0, 1), oscurecer: num(f.oscurecer, 0, 0, 0.85) },
  };
}

export const EJEMPLO: Especificacion = normalizarEspecificacion(
  {
    estructura: 'banda',
    etiqueta: 'Ya llegó',
    titular: [
      { texto: 'CHAMARRAS', rol: 'principal' },
      { texto: 'nuevas', rol: 'secundaria', color: 'acento' },
    ],
    apoyo: 'Tallas S a XL',
  },
  'Chamarras nuevas'
);
