// lib/verificar.ts
//
// El medidor. No decide cómo se ve nada: dice si una pieza ya compuesta rompe
// alguna propiedad medible. Sirve igual para los cinco casos fijos, así que no
// es un parche para un producto: es la vara antes de tocar el compositor.

import { contraste } from './evaluacion';

export type Rol = 'titular' | 'dato' | 'apoyo' | 'etiqueta' | 'logo';

export type Capa = {
  id: string;
  rol: Rol;
  x: number;
  y: number;
  w: number;
  h: number;
  tamano: number;
  color: string;
  fondo?: string;
  ancho_texto?: number;
  detalle?: number;
};

export type Pieza = { ancho: number; alto: number; capas: Capa[] };

export type Defecto = {
  codigo: string;
  capa?: string;
  valor?: number;
  minimo?: number;
  detalle: string;
};

export const MARGEN = 0.04;
export const DETALLE_MAX = 0.35;
export const GRANDE = 48;

function seCruzan(a: Capa, b: Capa): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function revisar(pieza: Pieza): Defecto[] {
  const fallos: Defecto[] = [];
  const capas = Array.isArray(pieza?.capas) ? pieza.capas : [];

  // Un solo dominante: si dos compiten por el tamaño máximo, la vista no sabe
  // dónde entrar.
  const textos = capas.filter((c) => c.rol !== 'logo');
  if (textos.length) {
    const max = Math.max(...textos.map((c) => c.tamano));
    const dominantes = textos.filter((c) => c.tamano >= max * 0.95);
    if (dominantes.length > 1) {
      fallos.push({
        codigo: 'dos_dominantes',
        valor: dominantes.length,
        minimo: 1,
        detalle: 'compiten ' + dominantes.map((c) => c.id).join(' y ') + ' a ' + Math.round(max) + ' px',
      });
    }
  }

  // Contraste medido contra el color real que hay detrás.
  for (const c of capas) {
    if (!c.fondo) {
      fallos.push({ codigo: 'sin_fondo_medido', capa: c.id, detalle: 'no se midió el fondo detrás de ' + c.id });
      continue;
    }
    const r = contraste(c.color, c.fondo);
    const min = c.tamano >= GRANDE ? 3 : 4.5;
    if (r < min) {
      fallos.push({
        codigo: 'contraste_bajo',
        capa: c.id,
        valor: Math.round(r * 100) / 100,
        minimo: min,
        detalle: c.color + ' sobre ' + c.fondo,
      });
    }
  }

  // Nada encimado, incluido el logo.
  for (let i = 0; i < capas.length; i++) {
    for (let j = i + 1; j < capas.length; j++) {
      if (seCruzan(capas[i], capas[j])) {
        fallos.push({
          codigo: 'encimado',
          capa: capas[i].id,
          detalle: capas[i].id + ' se cruza con ' + capas[j].id,
        });
      }
    }
  }

  // Márgenes: nada pegado al borde.
  for (const c of capas) {
    const holgura = Math.min(c.x, c.y, 1 - c.x - c.w, 1 - c.y - c.h);
    if (holgura < MARGEN) {
      fallos.push({
        codigo: 'margen',
        capa: c.id,
        valor: Math.round(holgura * 1000) / 1000,
        minimo: MARGEN,
        detalle: c.id + ' a ' + Math.round(holgura * 100) + '% del borde',
      });
    }
  }

  // El texto cabe en su caja.
  for (const c of capas) {
    if (typeof c.ancho_texto === 'number') {
      const disponible = c.w * pieza.ancho;
      if (c.ancho_texto > disponible) {
        fallos.push({
          codigo: 'no_cabe',
          capa: c.id,
          valor: Math.round(c.ancho_texto - disponible),
          detalle: 'sobran ' + Math.round(c.ancho_texto - disponible) + ' px',
        });
      }
    }
  }

  // El texto no cae sobre una zona con información.
  for (const c of capas) {
    if (typeof c.detalle === 'number' && c.detalle > DETALLE_MAX) {
      fallos.push({
        codigo: 'zona_sucia',
        capa: c.id,
        valor: Math.round(c.detalle * 100) / 100,
        minimo: DETALLE_MAX,
        detalle: 'detalle alto detrás de ' + c.id,
      });
    }
  }

  return fallos;
}

export function pasa(fallos: Defecto[]): boolean {
  return fallos.length === 0;
}

export function resumen(fallos: Defecto[]): string {
  if (!fallos.length) return 'sin defectos';
  return fallos.map((f) => f.codigo + (f.capa ? ':' + f.capa : '')).join(', ');
}
