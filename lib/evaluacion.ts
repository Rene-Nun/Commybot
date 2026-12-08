// Reglas de la casa para juzgar una pieza antes de decir que mejoró.
// Nada de esto decide como se ve: solo mide. Si no mide, no es una mejora.

export type Caso = {
  id: string;
  nombre: string;
  contexto: string;
  giro: string;
  productos: string[];
  espera: string;
};

// Cinco casos fijos. No cambian nunca: cada cambio del sistema se juzga
// contra los mismos cinco, para poder comparar de verdad.
export const CASOS: Caso[] = [
  {
    id: 'cereal-diciembre',
    nombre: 'Dos cajas de cereal, promoción de diciembre',
    contexto: 'Lleva tu cereal favorito a todos lados, en diciembre con 30% menos',
    giro: 'abarrotes',
    productos: ['Froot Loops', 'Choco Krispis'],
    espera: 'La temporada entra por luz y ropa de invierno, no por adornos. Los dos productos aparecen.',
  },
  {
    id: 'tenis-descuento',
    nombre: 'Tenis, descuento de temporada',
    contexto: 'Tenis Pirma al 30% en diciembre',
    giro: 'calzado',
    productos: ['tenis Pirma'],
    espera: 'Alguien los trae puestos o en la mano. El producto se lee y se ve de un ángulo distinto al de la foto original.',
  },
  {
    id: 'cuidado-regalo',
    nombre: 'Producto de belleza, regalo',
    contexto: 'Perfume para regalar en diciembre, edición limitada',
    giro: 'belleza',
    productos: ['perfume'],
    espera: 'Mano o persona en la escena. Luz de interior cálida. Nada de nieve ni esferas.',
  },
  {
    id: 'dos-productos-surtido',
    nombre: 'Dos productos distintos en la misma pieza',
    contexto: 'Arma tu despensa con estos dos productos, 2x1',
    giro: 'abarrotes',
    productos: ['producto A', 'producto B'],
    espera: 'Los dos conviven en una sola acción, no en una fila de catálogo. Cada uno aparece una sola vez.',
  },
  {
    id: 'servicio-local',
    nombre: 'Servicio local, enero',
    contexto: 'Corte y peinado 2x1 en enero',
    giro: 'estética',
    productos: [],
    espera: 'Se ve el lugar y el trabajo, no un objeto posado. Sin texto inventado en las paredes.',
  },
];

function canalLum(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminancia(hex: string): number {
  const limpio = String(hex || '').replace('#', '');
  const full = limpio.length === 3 ? limpio.split('').map((c) => c + c).join('') : limpio;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return 0;
  return 0.2126 * canalLum((n >> 16) & 255) + 0.7152 * canalLum((n >> 8) & 255) + 0.0722 * canalLum(n & 255);
}

// Contraste WCAG. 4.5:1 es el mínimo para texto normal sobre lo que sea.
export function contraste(a: string, b: string): number {
  const l1 = luminancia(a);
  const l2 = luminancia(b);
  const alto = Math.max(l1, l2);
  const bajo = Math.min(l1, l2);
  return Math.round(((alto + 0.05) / (bajo + 0.05)) * 100) / 100;
}

export type Pixeles = { data: Uint8ClampedArray; width: number; height: number };

function gris(data: Uint8ClampedArray, i: number) {
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

// Cuanta informacion hay en cada zona de la foto: caras, producto y bordes dan
// energia alta. Sobre una zona tranquila el texto se lee; sobre una cara, no.
export function energiaPorBanda(p: Pixeles) {
  const { data, width: w, height: h } = p;
  const acc: Record<string, { s: number; n: number }> = {
    arriba: { s: 0, n: 0 },
    abajo: { s: 0, n: 0 },
    izquierda: { s: 0, n: 0 },
    derecha: { s: 0, n: 0 },
    centro: { s: 0, n: 0 },
  };
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const i = (y * w + x) * 4;
      const gx = Math.abs(gris(data, i + 4) - gris(data, i - 4));
      const gy = Math.abs(gris(data, i + w * 4) - gris(data, i - w * 4));
      const e = (gx + gy) / 510;
      if (y < h * 0.25) { acc.arriba.s += e; acc.arriba.n += 1; }
      if (y > h * 0.75) { acc.abajo.s += e; acc.abajo.n += 1; }
      if (x < w * 0.25) { acc.izquierda.s += e; acc.izquierda.n += 1; }
      if (x > w * 0.75) { acc.derecha.s += e; acc.derecha.n += 1; }
      if (x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75) {
        acc.centro.s += e; acc.centro.n += 1;
      }
    }
  }
  const r: Record<string, number> = {};
  for (const k of Object.keys(acc)) r[k] = acc[k].n ? Math.round((acc[k].s / acc[k].n) * 1000) / 1000 : 0;
  return {
    arriba: r.arriba,
    abajo: r.abajo,
    izquierda: r.izquierda,
    derecha: r.derecha,
    centro: r.centro,
  };
}

function palabras(t: string): Set<string> {
  return new Set(
    String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/).filter((w) => w.length > 4)
  );
}

// Que tanto se parece este concepto a los anteriores. 1 = nuevo, 0 = calcado.
export function novedad(concepto: string, anteriores: string[]): number {
  const a = palabras(concepto);
  if (!a.size) return 0;
  let max = 0;
  for (const ant of anteriores) {
    const b = palabras(ant);
    if (!b.size) continue;
    let inter = 0;
    for (const w of a) if (b.has(w)) inter += 1;
    const j = inter / (a.size + b.size - inter);
    if (j > max) max = j;
  }
  return Math.round((1 - max) * 100) / 100;
}

export type Medicion = {
  contraste: number;
  energiaBanda: number;
  novedad: number;
  productosVisibles: number;
  productosEsperados: number;
};

// Umbrales de la casa. Si algo no pasa, la pieza no se aprueba: no hay opinión.
export const UMBRALES = { contraste: 4.5, energiaBanda: 0.35, novedad: 0.6 };

export function veredicto(m: Medicion): { pasa: boolean; fallos: string[] } {
  const fallos: string[] = [];
  if (m.contraste < UMBRALES.contraste) fallos.push('contraste ' + m.contraste + ':1 (minimo ' + UMBRALES.contraste + ':1)');
  if (m.energiaBanda > UMBRALES.energiaBanda) fallos.push('texto sobre zona con detalle (' + m.energiaBanda + ' > ' + UMBRALES.energiaBanda + ')');
  if (m.novedad < UMBRALES.novedad) fallos.push('concepto repetido (novedad ' + m.novedad + ' < ' + UMBRALES.novedad + ')');
  if (m.productosVisibles < m.productosEsperados) fallos.push('faltan productos: ' + m.productosVisibles + ' de ' + m.productosEsperados);
  return { pasa: fallos.length === 0, fallos };
}
