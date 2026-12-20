import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { luminancia } from './evaluacion';

export type ZonaCaja = { x: number; y: number; w: number; h: number };

export type ZonaTexto = {
  x?: number;
  y?: number;
  w: number;
  h?: number;
  rol: 'dominante' | 'secundaria' | 'apoyo';
  tamano: number;
  min?: number;
  alineacion?: 'izq' | 'centro' | 'der';
  peso?: number;
  familia?: string;
  fuente?: 'exhibicion' | 'apoyo';
  color?: string;
  color_fijo?: boolean;
  angulo?: number;
  curva?: number;
  dx?: number;
  dy?: number;
  ancla?: 'abajo_izquierda' | 'abajo_derecha';
  max_lineas?: number;
  max_caracteres?: number;
  opcional?: boolean;
  pide?: string;
  colores_linea?: string[];
  velo?: { tipo?: string; color?: string; intensidad?: string; solo_si_contraste_bajo?: boolean };
};

export type Variante = { id: string; nombre?: string; cambios: Record<string, any> };

export type Layout = {
  id: string;
  variantes?: Variante[];
  ejemplos?: Record<string, string>;
  nombre: string;
  lienzo: { ancho: number; alto: number };
  margen: number;
  prueba?: { paleta?: string[]; fuentes?: { exhibicion?: string; apoyo?: string } };
  cuando?: string;
  requiere?: string[];
  contrato_foto?: { zonas_libres: ZonaCaja[]; nota?: string };
  contraste_minimo?: number;
  angulo_camara?: string;
  decoracion?: { tipo: string; intensidad?: string };
  choque_logo?: { zona: string; accion: string };
  zonas: {
    textos: Record<string, ZonaTexto>;
    producto: ZonaCaja;
    marco?: { margen: number; grosor: number; radio: number; color?: string };
    logo: ZonaCaja;
  };
};

export const EXPECTATIVA: Layout = {
  id: 'expectativa',
  nombre: 'Expectativa y realidad',
  ejemplos: { frase_inicial: 'Lo que vi…', remate: 'Lo que tomé', descripcion: 'Enchiladas Suizas 3 pzas.' },
  lienzo: { ancho: 1080, alto: 1350 },
  margen: 4,
  cuando: 'Cuando el gancho compara lo que el cliente imagina con lo que de verdad recibe.',
  angulo_camara: 'picado_suave',
  requiere: ['producto'],
  prueba: { paleta: ['#FFFFFF'], fuentes: { exhibicion: 'inter', apoyo: 'inter' } },
  zonas: {
    textos: {
      frase_inicial: { x: 10, y: 5.5, w: 60, rol: 'secundaria', tamano: 6, min: 3.5, alineacion: 'izq', peso: 600, color: 'claro', fuente: 'apoyo', pide: 'La expectativa, en primera persona y breve; deja la idea abierta.' },
      remate: { x: 22.5, y: 20, w: 55, rol: 'dominante', tamano: 6.8, min: 4, alineacion: 'centro', peso: 600, color: 'claro', fuente: 'apoyo', pide: 'La respuesta corta y concreta a esa expectativa; la palabra más fuerte al final.' },
      descripcion: { ancla: 'abajo_izquierda', angulo: 30, curva: -16, dx: -2, dy: -5, w: 17, rol: 'apoyo', tamano: 2.9, min: 2, alineacion: 'izq', peso: 500, color: 'claro', fuente: 'apoyo', pide: 'Nombre del platillo o producto y porción o medida si la hay.' },
    },
    producto: { x: 31.5, y: 30, w: 40, h: 43 },
    marco: { margen: 1.6, grosor: 0.7, radio: 4, color: 'claro' },
    logo: { x: 39.4, y: 82.5, w: 24, h: 11 },
  },
  contrato_foto: {
    zonas_libres: [{ x: 0, y: 0, w: 100, h: 27 }, { x: 0, y: 76, w: 100, h: 24 }],
    nota: 'El producto queda dentro del marco; el tercio de arriba y la franja de abajo, limpios.',
  },
};

export const CELEBRACION_02: Layout = {
  id: 'celebracion_02',
  nombre: 'Celebración',
  ejemplos: {
    frase_gancho: 'Juntos encendemos la ilusión',
    subtitulo: 'Celebra esta época en Vips',
    descripcion: 'Pavo en su jugo (120g)',
    legales: 'Vigencia del 26 de octubre de 2026 al 10 de enero de 2027. Consulta términos y condiciones en vips.com.mx/terminosycondiciones',
  },
  lienzo: { ancho: 1080, alto: 1080 },
  margen: 4,
  cuando: 'Cuando la promoción es de temporada o celebración y el mensaje es emocional.',
  angulo_camara: 'picado_suave',
  prueba: { paleta: ['#E8B33A', '#FFFFFF', '#2B1B12'], fuentes: { exhibicion: 'playfair-display', apoyo: 'inter' } },
  requiere: ['producto'],
  zonas: {
    textos: {
      frase_gancho: { x: 46.7, y: 5.2, w: 36.6, h: 20.4, rol: 'dominante', tamano: 8, min: 4, alineacion: 'centro', peso: 700, fuente: 'exhibicion', color: 'claro', max_lineas: 3, max_caracteres: 36, pide: 'Frase de temporada o celebración que invite a compartir; puede ocupar hasta 3 líneas.' },
      subtitulo: { x: 12.3, y: 29.7, w: 74, h: 4.9, rol: 'secundaria', tamano: 4.6, min: 3, alineacion: 'centro', peso: 700, fuente: 'exhibicion', color: 'acento', max_lineas: 1, max_caracteres: 40, pide: 'Invitación corta que nombre la marca o el lugar.' },
      descripcion: { ancla: 'abajo_derecha', angulo: -30, curva: -16, dx: 2, dy: -10.5, w: 30, rol: 'apoyo', tamano: 2.3, min: 2, alineacion: 'izq', peso: 500, fuente: 'apoyo', color: 'claro', max_caracteres: 30, max_lineas: 1, pide: 'Nombre del producto y porción, peso o medida.' },
      legales: { x: 13, y: 91.5, w: 74, h: 4.7, rol: 'apoyo', tamano: 1.6, min: 1.3, alineacion: 'centro', peso: 400, fuente: 'apoyo', color: 'claro', max_lineas: 2, opcional: true, pide: 'Vigencia y condiciones de la promoción; vacío si no hay datos.' },
    },
    producto: { x: 11.9, y: 43.2, w: 73.3, h: 40 },
    logo: { x: 18.7, y: 7.2, w: 24, h: 17.7 },
  },
  contrato_foto: {
    zonas_libres: [{ x: 0, y: 0, w: 100, h: 36 }],
    nota: 'El producto ocupa la franja central; el tercio superior queda libre para logo y titular.',
  },
  variantes: [
    { id: 'espejo_logo_titular', nombre: 'Logo a la derecha, titular a la izquierda', cambios: {
      'zonas.logo.x': 57.3,
      'zonas.textos.frase_gancho.x': 16.7,
    } },
    { id: 'descripcion_izquierda', nombre: 'Descripción abajo a la izquierda', cambios: {
      'zonas.textos.descripcion.ancla': 'abajo_izquierda',
      'zonas.textos.descripcion.angulo': 30,
      'zonas.textos.descripcion.dx': 15,
      'zonas.textos.descripcion.dy': -10.5,
    } },
    { id: 'sin_subtitulo', nombre: 'Sin subtítulo', cambios: {
      'zonas.textos.subtitulo': null,
    } },
  ],
};

export function aplicarVariante(layout: Layout, id?: string): { layout: Layout; aplicada: string | null } {
  if (!id) return { layout, aplicada: null };
  const v = (layout.variantes || []).find((x) => x.id === id);
  if (!v) return { layout, aplicada: null };
  const copia: any = JSON.parse(JSON.stringify(layout));
  for (const ruta of Object.keys(v.cambios)) {
    const partes = ruta.split('.');
    let obj = copia;
    for (let i = 0; i < partes.length - 1; i++) obj = obj ? obj[partes[i]] : undefined;
    if (!obj) continue;
    const ult = partes[partes.length - 1];
    const val = v.cambios[ruta];
    if (val === null) delete obj[ult];
    else obj[ult] = val;
  }
  return { layout: copia as Layout, aplicada: v.id };
}

export const AROMA_03: Layout = {
  id: 'aroma_03',
  nombre: 'Aroma y deseo',
  ejemplos: {
    frase_gancho: 'Ya huele a la época más especial del año',
    descripcion: 'Romeritos con tortitas de camarón',
    legales: 'Vigencia del 26 de octubre de 2026 al 10 de enero de 2027. Consulta términos y condiciones en vips.com.mx/terminosycondiciones',
  },
  lienzo: { ancho: 1080, alto: 1350 },
  margen: 4,
  cuando: 'Cuando el producto se disfruta con los sentidos —olor, vapor, antojo— y el gancho pinta la escena.',
  angulo_camara: 'picado_suave',
  decoracion: { tipo: 'destellos', intensidad: 'sutil' },
  requiere: ['producto'],
  zonas: {
    textos: {
      frase_gancho: { x: 12, y: 7.3, w: 76.3, h: 11.7, rol: 'dominante', tamano: 6, min: 3.5, alineacion: 'centro', peso: 700, fuente: 'exhibicion', color: 'claro', colores_linea: ['claro', 'acento'], max_lineas: 2, max_caracteres: 44, velo: { tipo: 'degradado', color: 'oscuro', intensidad: 'suave', solo_si_contraste_bajo: true }, pide: 'Frase de dos lineas que pinta el antojo o la escena; la segunda linea es la mas fuerte.' },
      descripcion: { x: 4.5, y: 82.8, w: 19, h: 4.7, rol: 'apoyo', tamano: 2.4, min: 1.8, alineacion: 'centro', peso: 700, fuente: 'apoyo', color: 'claro', max_lineas: 3, max_caracteres: 36, velo: { tipo: 'degradado', color: 'oscuro', intensidad: 'suave', solo_si_contraste_bajo: true }, pide: 'Nombre del platillo o producto y porcion o medida si la hay.' },
      legales: { x: 21.3, y: 94.1, w: 57.5, h: 3.4, rol: 'apoyo', tamano: 1.6, min: 1.3, alineacion: 'centro', peso: 400, fuente: 'apoyo', color: 'oscuro', max_lineas: 2, opcional: true, pide: 'Vigencia y condiciones de la promocion; vacio si no hay datos.' },
    },
    producto: { x: 28.1, y: 67, w: 43.2, h: 19.4 },
    logo: { x: 79.6, y: 84.5, w: 16.1, h: 9.7 },
  },
  contraste_minimo: 4.5,
  prueba: { paleta: ['#E8B33A', '#FFFFFF', '#2B1B12'], fuentes: { exhibicion: 'playfair-display', apoyo: 'inter' } },
  contrato_foto: {
    zonas_libres: [
      { x: 6, y: 4, w: 88, h: 19 },
      { x: 3, y: 80.5, w: 23, h: 10 },
      { x: 76, y: 80.5, w: 22, h: 15.5 },
    ],
    nota: 'El producto vive en la franja inferior central; la banda del titular (arriba), la de la descripcion (abajo a la izquierda) y la del logo (abajo a la derecha) quedan lisas y despejadas.',
  },
  choque_logo: { zona: 'legales', accion: 'subir_logo' },
  variantes: [
    { id: 'espejo_descripcion_logo', nombre: 'Descripcion a la derecha y logo a la izquierda', cambios: { 'zonas.textos.descripcion.x': 62.6, 'zonas.logo.x': 4.3 } },
    { id: 'sin_decoracion', nombre: 'Sin decoracion (lo cumple la foto)', cambios: {} },
    { id: 'descripcion_derecha', nombre: 'Descripcion a la derecha', cambios: { 'zonas.textos.descripcion.x': 62.6 } },
  ],
};

export const LAYOUTS: Record<string, Layout> = {
  expectativa: EXPECTATIVA,
  celebracion_02: CELEBRACION_02,
  aroma_03: AROMA_03,
};

// Angulos de camara del producto, de frente a cenital. "Parecido" = mismo o vecino en la escala.
export const ANGULOS_CAMARA = ['nivel', 'picado_suave', 'picado_alto'];

export function anguloCompatible(requerido: string, observado: string): boolean {
  if (!requerido || !observado) return false;
  if (requerido === observado) return true;
  if (requerido === 'contrapicado' || observado === 'contrapicado') return false;
  const a = ANGULOS_CAMARA.indexOf(requerido);
  const b = ANGULOS_CAMARA.indexOf(observado);
  return a >= 0 && b >= 0 && Math.abs(a - b) <= 1;
}

export type RolesColor = { acento: string | null; claro: string; oscuro: string; origen: 'paleta' | 'neutro' };

function normalHex(c: string): string | null {
  const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(String(c || '').trim());
  if (!m) return null;
  let h = m[1].toUpperCase();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return '#' + h;
}

function cromaHex(h: string): number {
  const n = parseInt(h.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
}

// La marca no dicta "el dorado"; dicta una lista de colores. Aqui se decide cual cumple cada rol.
// Si la paleta no trae algo que sirva, el rol cae a neutro (blanco / casi negro), nunca a los colores de una referencia.
export function resolverRoles(paleta?: string[] | string): RolesColor {
  const crudos = Array.isArray(paleta) ? paleta : String(paleta || '').split(/[\s,]+/);
  const cols: string[] = [];
  for (const c of crudos) {
    const h = normalHex(c);
    if (h && !cols.includes(h)) cols.push(h);
  }
  if (!cols.length) return { acento: null, claro: '#FFFFFF', oscuro: '#141414', origen: 'neutro' };

  let claro = '#FFFFFF';
  let oscuro = '#141414';
  let usado = false;
  const porLum = [...cols].sort((a, b) => luminancia(b) - luminancia(a));
  const masClaro = porLum[0];
  if (luminancia(masClaro) >= 0.85) { claro = masClaro; usado = true; }
  const masOscuro = porLum[porLum.length - 1];
  if (luminancia(masOscuro) <= 0.15) { oscuro = masOscuro; usado = true; }

  let acento: string | null = null;
  let mejorCroma = 0.18;
  for (const c of cols) {
    if (c === claro || c === oscuro) continue;
    const cr = cromaHex(c);
    if (cr > mejorCroma) { mejorCroma = cr; acento = c; }
  }
  if (acento) usado = true;

  return { acento, claro, oscuro, origen: usado ? 'paleta' : 'neutro' };
}

export const PARES_FUENTE: Record<string, { exhibicion: string; apoyo: string }> = {
  clasico: { exhibicion: 'playfair-display', apoyo: 'inter' },
  moderno: { exhibicion: 'montserrat', apoyo: 'inter' },
  juvenil: { exhibicion: 'poppins', apoyo: 'inter' },
  impacto: { exhibicion: 'oswald', apoyo: 'inter' },
};

function slugFuente(nombre: string): string {
  return String(nombre || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// exhibicion / apoyo: el par lo elige el tono de la marca; si no hay tono ni fuente, cae al par neutro (moderno).
export function resolverFuentes(tono?: string, familiaMarca?: string, pedidas?: { exhibicion?: string; apoyo?: string }): { exhibicion: string; apoyo: string; par: string } {
  if (pedidas && (pedidas.exhibicion || pedidas.apoyo)) {
    const p = PARES_FUENTE.moderno;
    return {
      exhibicion: (pedidas.exhibicion && slugFuente(pedidas.exhibicion)) || p.exhibicion,
      apoyo: (pedidas.apoyo && slugFuente(pedidas.apoyo)) || p.apoyo,
      par: 'pedido',
    };
  }
  const t = String(tono || '').toLowerCase();
  if (/clasic|clasico|elegant|tradicion|artesan|sofistic|familiar|cercan|luj|premium|seri[oa]/.test(t)) return { ...PARES_FUENTE.clasico, par: 'clasico' };
  if (/juven|divert|alegr|amigab|casual|rock|energ|fiesta/.test(t)) return { ...PARES_FUENTE.juvenil, par: 'juvenil' };
  if (/impact|promoci|direct|urgent|oferta|descuento|vende|fuerte/.test(t)) return { ...PARES_FUENTE.impacto, par: 'impacto' };
  if (/modern|minimal|profesional|limpio|tech/.test(t)) return { ...PARES_FUENTE.moderno, par: 'moderno' };
  if (familiaMarca && slugFuente(familiaMarca)) return { exhibicion: slugFuente(familiaMarca), apoyo: 'inter', par: 'marca' };
  return { ...PARES_FUENTE.moderno, par: 'neutro' };
}

const PESOS = [400, 500, 600, 700, 800, 900];
const fuentes = new Map<string, Record<number, string>>();

async function cargarFamilia(slug: string): Promise<Record<number, string>> {
  const ya = fuentes.get(slug);
  if (ya) return ya;
  const map: Record<number, string> = {};
  await Promise.all(
    PESOS.map(async (peso) => {
      const url = 'https://cdn.jsdelivr.net/npm/@fontsource/' + slug + '/files/' + slug + '-latin-' + peso + '-normal.woff';
      try {
        const res = await fetch(url);
        if (!res.ok) { map[peso] = 'sans-serif'; return; }
        const alias = 'lx-' + slug + '-' + peso;
        const ok = GlobalFonts.register(Buffer.from(await res.arrayBuffer()), alias);
        map[peso] = ok ? alias : 'sans-serif';
      } catch {
        map[peso] = 'sans-serif';
      }
    })
  );
  fuentes.set(slug, map);
  return map;
}

function familia(map: Record<number, string>, peso: number): string {
  let mejor = 900;
  for (const p of PESOS) if (Math.abs(p - peso) < Math.abs(mejor - peso)) mejor = p;
  return map[mejor] || 'sans-serif';
}

function aBuffer(dataUrl: string): Buffer {
  const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
  return Buffer.from(b64, 'base64');
}

function canalLum(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function cubrir(ctx: any, img: any, W: number, H: number): void {
  const s = Math.max(W / img.width, H / img.height);
  const sw = W / s;
  const sh = H / s;
  const sx = (img.width - sw) / 2;
  const sy = (img.height - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
}

function razonLum(lumTexto: number, fondo: number): number {
  return (Math.max(lumTexto, fondo) + 0.05) / (Math.min(lumTexto, fondo) + 0.05);
}

// Contraste contra los pixeles del fondo (no contra el promedio): el percentil 85 si el texto es
// claro y el 15 si es oscuro. La usan renderLayout y medirLegibilidadEscena.
function contrasteSobreLum(lumTexto: number, lums: number[]): number {
  if (!lums.length) return 0;
  const s = lums.slice().sort((p, q) => p - q);
  const mediana = s[Math.floor(s.length / 2)];
  const idx = lumTexto >= mediana ? Math.min(s.length - 1, Math.floor(s.length * 0.85)) : Math.max(0, Math.floor(s.length * 0.15));
  return razonLum(lumTexto, s[idx]);
}

// WCAG AA: 3:1 para texto grande (24 px, o 18.7 px en negrita o mas) y 4.5:1 para texto normal.
// Un logo es una marca grafica: 3:1.
export const UMBRAL_LOGO = 3;

export function esTextoGrande(px: number, peso: number): boolean {
  return px >= 24 || (px >= 18.66 && peso >= 700);
}

export function umbralTexto(px: number, peso: number, minimo: number): number {
  return esTextoGrande(px, peso) ? Math.min(minimo, 3) : minimo;
}

function r2n(v: number): number {
  return Math.round(v * 100) / 100;
}

export type MedidaLegibilidadZona = {
  id: string;
  tipo: 'texto' | 'logo';
  caja: { x: number; y: number; w: number; h: number };
  contraste_blanco: number;
  contraste_negro: number;
  mejor: number;
  color: 'claro' | 'oscuro';
  umbral: number;
  ok: boolean;
};

export type MedicionEscena = { ok: boolean; zonas: MedidaLegibilidadZona[]; fallos: string[] };

// Mide sobre la imagen que se va a usar de fondo si cada zona de texto y la del logo admiten un
// color legible (blanco o negro) SIN velo. Usa la caja declarada de cada zona y la misma cuenta
// de percentiles que renderLayout, en el mismo lienzo (la imagen se cubre igual que al componer).
export async function medirLegibilidadEscena(fondo: string, layout: Layout, opciones?: { logo?: boolean }): Promise<MedicionEscena> {
  const zonas: MedidaLegibilidadZona[] = [];
  const fallos: string[] = [];
  try {
    const L = layout;
    const W = L.lienzo.ancho;
    const H = L.lienzo.alto;
    const base = L.contraste_minimo ?? 4.5;
    const img = await loadImage(aBuffer(fondo));
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d') as any;
    cubrir(ctx, img, W, H);
    const datos = ctx.getImageData(0, 0, W, H).data as Uint8ClampedArray;
    const muestrear = (bx: number, by: number, bw: number, bh: number): number[] => {
      const x0 = Math.max(0, Math.floor(bx));
      const y0 = Math.max(0, Math.floor(by));
      const x1 = Math.min(W, Math.ceil(bx + bw));
      const y1 = Math.min(H, Math.ceil(by + bh));
      const out: number[] = [];
      if (x1 <= x0 || y1 <= y0) return out;
      for (let y = y0; y < y1; y += 6) {
        for (let x = x0; x < x1; x += 6) {
          const i = (y * W + x) * 4;
          out.push(0.2126 * canalLum(datos[i]) + 0.7152 * canalLum(datos[i + 1]) + 0.0722 * canalLum(datos[i + 2]));
        }
      }
      return out;
    };
    const medir = (id: string, tipo: 'texto' | 'logo', caja: { x: number; y: number; w: number; h: number }, umbral: number) => {
      const lums = muestrear(caja.x, caja.y, caja.w, caja.h);
      if (!lums.length) return;
      const b = contrasteSobreLum(luminancia('#FFFFFF'), lums);
      const n = contrasteSobreLum(luminancia('#111111'), lums);
      const mejor = Math.max(b, n);
      const ok = mejor >= umbral;
      zonas.push({ id, tipo, caja, contraste_blanco: r2n(b), contraste_negro: r2n(n), mejor: r2n(mejor), color: b >= n ? 'claro' : 'oscuro', umbral, ok });
      if (!ok) fallos.push(id + ': contraste ' + r2n(mejor) + ' (blanco ' + r2n(b) + ', negro ' + r2n(n) + '), minimo ' + umbral);
    };
    for (const id of Object.keys(L.zonas.textos)) {
      const z = L.zonas.textos[id];
      if (z.opcional) continue;
      if (typeof z.x !== 'number' || typeof z.y !== 'number') continue;
      const x = (z.x / 100) * W;
      const y = (z.y / 100) * H;
      const w = (z.w / 100) * W;
      const px = (z.tamano / 100) * W;
      const pxMin = ((z.min ?? z.tamano * 0.6) / 100) * W;
      const h = typeof z.h === 'number' ? (z.h / 100) * H : Math.min(H - y, px * 1.05 * Math.max(1, z.max_lineas ?? 2));
      const peso = z.peso || (z.rol === 'dominante' ? 900 : z.rol === 'secundaria' ? 600 : 500);
      medir(id, 'texto', { x, y, w, h }, umbralTexto(pxMin, peso, base));
    }
    if (!opciones || opciones.logo !== false) {
      const zL = L.zonas.logo;
      medir('logo', 'logo', { x: (zL.x / 100) * W, y: (zL.y / 100) * H, w: (zL.w / 100) * W, h: (zL.h / 100) * H }, UMBRAL_LOGO);
    }
    return { ok: fallos.length === 0, zonas, fallos };
  } catch {
    return { ok: false, zonas, fallos: ['no se pudo medir la escena'] };
  }
}


function rectRedondo(ctx: any, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function mejorCorte(ctx: any, palabras: string[], n: number): string[] {
  const m = palabras.length;
  if (n <= 1 || m <= 1) return [palabras.join(' ')];
  if (n >= m) return palabras.slice();
  let mejor: string[] = [palabras.join(' ')];
  let mejorMax = Infinity;
  const cortes: number[] = [];
  const probar = () => {
    const topes = [0, ...cortes, m];
    const lineas: string[] = [];
    let maxW = 0;
    for (let i = 0; i < topes.length - 1; i++) {
      const ln = palabras.slice(topes[i], topes[i + 1]).join(' ');
      lineas.push(ln);
      const w = ctx.measureText(ln).width;
      if (w > maxW) maxW = w;
    }
    if (maxW < mejorMax) { mejorMax = maxW; mejor = lineas; }
  };
  const buscar = (desde: number, quedan: number) => {
    if (quedan === 0) { probar(); return; }
    for (let i = desde; i <= m - quedan; i++) {
      cortes.push(i);
      buscar(i + 1, quedan - 1);
      cortes.pop();
    }
  };
  buscar(1, n - 1);
  return mejor;
}

export type Medida = {
  id: string;
  rol: string;
  px: number;
  px_original: number;
  lineas: number;
  familia: string;
  caja: { x: number; y: number; w: number; h: number };
  contraste: number;
  umbral: number;
  color: string;
  color_rol: string;
  color_origen: string;
  velo: boolean;
};

export type Reporte = {
  layout: string;
  variante: string | null;
  lienzo: { ancho: number; alto: number };
  paleta: { acento: string | null; claro: string; oscuro: string; origen: string };
  fuentes: { exhibicion: string; apoyo: string; par: string };
  textos: Medida[];
  marco: { x: number; y: number; w: number; h: number } | null;
  logo: { x: number; y: number; w: number; h: number; presente: boolean; contraste?: number; umbral?: number; version?: string; velo?: boolean };
  encuadre: { caja_foto: [number, number, number, number]; zona_producto: ZonaCaja } | null;
  decoracion: { tipo: string; intensidad: string; elementos: number } | null;
  fallos: string[];
  ok: boolean;
};

function colorConAlfa(hex: string, alfa: number): string {
  const h = normalHex(hex) || '#FFFFFF';
  const n = parseInt(h.slice(1), 16);
  const a = Math.max(0, Math.min(1, alfa));
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

// Coloca la foto en el lienzo de modo que la caja del producto (en % de la foto) quepa
// completa dentro de la zona que declara el layout, centrada y sin recortarla.
// Si se recibe una escena de fondo (generada por el modelo de imagen), el resto del lienzo
// es esa escena y la foto se funde en ella por su borde. Sin escena, el resto se llena con
// una extension desenfocada de la misma foto.
function encajarFotoEnZona(ctx: any, img: any, zona: ZonaCaja, caja: [number, number, number, number], W: number, H: number, escenaFondo?: any): void {
  const zx = (zona.x / 100) * W;
  const zy = (zona.y / 100) * H;
  const zw = (zona.w / 100) * W;
  const zh = (zona.h / 100) * H;
  const bx = (caja[0] / 100) * img.width;
  const by = (caja[1] / 100) * img.height;
  const bw = Math.max(1, (caja[2] / 100) * img.width);
  const bh = Math.max(1, (caja[3] / 100) * img.height);
  const k = Math.min(zw / bw, zh / bh);
  const dw = img.width * k;
  const dh = img.height * k;
  const dx = zx + zw / 2 - (bx + bw / 2) * k;
  const dy = zy + zh / 2 - (by + bh / 2) * k;

  const mw = 36;
  const mh = Math.max(1, Math.round((mw * H) / W));
  if (escenaFondo) {
    // Fondo: la escena generada por el modelo de imagen, cubriendo todo el lienzo.
    cubrir(ctx, escenaFondo, W, H);
  } else {
    // Fondo: la misma foto cubriendo todo el lienzo, reducida en pasos hasta ~W/20 para que al estirarla quede desenfocada.
    const objetivo = Math.max(48, Math.round(W / 20));
    let fw = Math.max(1, Math.round(W / 2));
    let fh = Math.max(1, Math.round((fw * H) / W));
    let fondo = createCanvas(fw, fh);
    let fctx = fondo.getContext('2d') as any;
    const escF = Math.max(fw / img.width, fh / img.height);
    const dwF = img.width * escF;
    const dhF = img.height * escF;
    fctx.imageSmoothingEnabled = true;
    fctx.drawImage(img, (fw - dwF) / 2, (fh - dhF) / 2, dwF, dhF);
    while (fw > objetivo) {
      const nw = Math.max(objetivo, Math.round(fw / 2));
      const nh = Math.max(1, Math.round((nw * H) / W));
      const sig = createCanvas(nw, nh);
      const sctx = sig.getContext('2d') as any;
      sctx.imageSmoothingEnabled = true;
      sctx.drawImage(fondo, 0, 0, fw, fh, 0, 0, nw, nh);
      fondo = sig;
      fw = nw;
      fh = nh;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fondo, 0, 0, fw, fh, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(0, 0, W, H);

  }

  const capa = createCanvas(W, H);
  const lctx = capa.getContext('2d') as any;
  lctx.drawImage(img, dx, dy, dw, dh);
  if (escenaFondo) {
    // Sobre escena generada: el borde del recorte se funde en la escena con una mascara de baja resolucion (borde suave).
    const smw = 20;
    const smh = Math.max(1, Math.round((smw * H) / W));
    const smask = createCanvas(smw, smh);
    const sctx2 = smask.getContext('2d') as any;
    sctx2.fillStyle = '#fff';
    sctx2.fillRect((dx / W) * smw, (dy / H) * smh, Math.max(1, (dw / W) * smw), Math.max(1, (dh / H) * smh));
    lctx.globalCompositeOperation = 'destination-in';
    lctx.imageSmoothingEnabled = true;
    lctx.drawImage(smask, 0, 0, smw, smh, 0, 0, W, H);
    // Ajuste de luz del producto a la escena (luminancia media) y sombra de contacto suave.
    try {
      const banda = 0.06;
      const bx0 = Math.max(0, Math.floor(zx - banda * W));
      const by0 = Math.max(0, Math.floor(zy - banda * H));
      const bx1 = Math.min(W, Math.ceil(zx + zw + banda * W));
      const by1 = Math.min(H, Math.ceil(zy + zh + banda * H));
      const sd = ctx.getImageData(bx0, by0, Math.max(1, bx1 - bx0), Math.max(1, by1 - by0));
      let lumEsc = 0;
      let nEsc = 0;
      for (let yy = 0; yy < sd.height; yy += 8) {
        for (let xx = 0; xx < sd.width; xx += 8) {
          const gx = bx0 + xx;
          const gy = by0 + yy;
          if (gx >= zx && gx <= zx + zw && gy >= zy && gy <= zy + zh) continue;
          const i4 = (yy * sd.width + xx) * 4;
          lumEsc += 0.2126 * canalLum(sd.data[i4]) + 0.7152 * canalLum(sd.data[i4 + 1]) + 0.0722 * canalLum(sd.data[i4 + 2]);
          nEsc++;
        }
      }
      const cd = lctx.getImageData(0, 0, W, H);
      const dd = cd.data as Uint8ClampedArray;
      let lumP = 0;
      let nP = 0;
      for (let i4 = 0; i4 < dd.length; i4 += 4 * 11) {
        if (dd[i4 + 3] < 128) continue;
        lumP += 0.2126 * canalLum(dd[i4]) + 0.7152 * canalLum(dd[i4 + 1]) + 0.0722 * canalLum(dd[i4 + 2]);
        nP++;
      }
      if (nEsc > 0 && nP > 0) {
        const gan = Math.max(0.78, Math.min(1.22, lumEsc / Math.max(0.02, lumP)));
        if (Math.abs(gan - 1) > 0.04) {
          for (let i4 = 0; i4 < dd.length; i4 += 4) {
            if (dd[i4 + 3] === 0) continue;
            dd[i4] = Math.max(0, Math.min(255, dd[i4] * gan));
            dd[i4 + 1] = Math.max(0, Math.min(255, dd[i4 + 1] * gan));
            dd[i4 + 2] = Math.max(0, Math.min(255, dd[i4 + 2] * gan));
          }
          lctx.putImageData(cd, 0, 0);
        }
      }
      const shW = 140;
      const shH = Math.max(1, Math.round((shW * H) / W));
      const sh = createCanvas(shW, shH);
      const shc = sh.getContext('2d') as any;
      shc.drawImage(capa, 0, 0, W, H, 0, 0, shW, shH);
      shc.globalCompositeOperation = 'source-in';
      shc.fillStyle = '#000000';
      shc.fillRect(0, 0, shW, shH);
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sh, 0, Math.round(zh * 0.05), W, H);
      ctx.restore();
    } catch { /* sin ajuste de luz: la foto se dibuja tal cual */ }
  } else {
    const mask = createCanvas(mw, mh);
    const kctx = mask.getContext('2d') as any;
    const mx0 = (Math.max(0, zona.x - 10) / 100) * mw;
    const my0 = (Math.max(0, zona.y - 12) / 100) * mh;
    const mx1 = (Math.min(100, zona.x + zona.w + 10) / 100) * mw;
    const my1 = (Math.min(100, zona.y + zona.h + 12) / 100) * mh;
    const r = Math.min(mw, mh) * 0.12;
    kctx.fillStyle = '#fff';
    kctx.beginPath();
    kctx.moveTo(mx0 + r, my0);
    kctx.lineTo(mx1 - r, my0);
    kctx.quadraticCurveTo(mx1, my0, mx1, my0 + r);
    kctx.lineTo(mx1, my1 - r);
    kctx.quadraticCurveTo(mx1, my1, mx1 - r, my1);
    kctx.lineTo(mx0 + r, my1);
    kctx.quadraticCurveTo(mx0, my1, mx0, my1 - r);
    kctx.lineTo(mx0, my0 + r);
    kctx.quadraticCurveTo(mx0, my0, mx0 + r, my0);
    kctx.closePath();
    kctx.fill();
    lctx.globalCompositeOperation = 'destination-in';
    lctx.imageSmoothingEnabled = true;
    lctx.drawImage(mask, 0, 0, mw, mh, 0, 0, W, H);
    // funde tambien el borde de la foto contra el fondo (que es la misma foto extendida)
    const fmw = 90;
    const fmh = Math.max(1, Math.round((fmw * H) / W));
    const mfoto = createCanvas(fmw, fmh);
    const mfctx = mfoto.getContext('2d') as any;
    mfctx.fillStyle = '#fff';
    mfctx.fillRect((dx / W) * fmw, (dy / H) * fmh, Math.max(1, (dw / W) * fmw), Math.max(1, (dh / H) * fmh));
    lctx.drawImage(mfoto, 0, 0, fmw, fmh, 0, 0, W, H);
  }
  ctx.drawImage(capa, 0, 0);
}

// Decoracion declarada por el layout: destellos sutiles alrededor de la zona del producto,
// fuera de la caja del producto y de las zonas de textos y logo. La dibuja el motor.
function dibujarDestellos(ctx: any, L: Layout, W: number, H: number, color: string | null): number {
  const intensa = !!L.decoracion && (L.decoracion.intensidad === 'media' || L.decoracion.intensidad === 'fuerte');
  const base = color || '#FFFFFF';
  let seed = 2166136261;
  for (const ch of L.id) {
    seed ^= ch.charCodeAt(0);
    seed = Math.imul(seed, 16777619) >>> 0;
  }
  const rnd = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const zp = L.zonas.producto;
  const y0 = Math.max(46, zp.y - 16);
  const y1 = Math.min(97, zp.y + zp.h + 10);
  const excl: ZonaCaja[] = [
    { x: zp.x - 3, y: zp.y - 3, w: zp.w + 6, h: zp.h + 6 },
    { x: L.zonas.logo.x - 2, y: L.zonas.logo.y - 2, w: L.zonas.logo.w + 4, h: L.zonas.logo.h + 4 },
  ];
  for (const zt of Object.values(L.zonas.textos)) {
    if (typeof zt.x === 'number' && typeof zt.y === 'number') {
      excl.push({ x: zt.x - 1, y: zt.y - 1, w: zt.w + 2, h: (zt.h || 8) + 2 });
    }
  }
  const dentro = (x: number, y: number): boolean => excl.some((e) => x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h);
  const total = intensa ? 26 : 18;
  let n = 0;
  for (let i = 0; i < 320 && n < total; i++) {
    const x = 3 + rnd() * 94;
    const y = y0 + rnd() * (y1 - y0);
    if (dentro(x, y)) continue;
    const rPct = (intensa ? 1.0 : 0.7) + rnd() * (intensa ? 1.5 : 1.1);
    const P = (rPct / 100) * W;
    const cx = (x / 100) * W;
    const cy = (y / 100) * H;
    const alfa = (intensa ? 0.38 : 0.32) + rnd() * 0.24;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = colorConAlfa(base, alfa);
    ctx.beginPath();
    const q = P * 0.2;
    ctx.moveTo(0, -P);
    ctx.quadraticCurveTo(q, -q, P, 0);
    ctx.quadraticCurveTo(q, q, 0, P);
    ctx.quadraticCurveTo(-q, q, -P, 0);
    ctx.quadraticCurveTo(-q, -q, 0, -P);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    n++;
  }
  return n;
}

export async function renderLayout(input: {
  layout: Layout;
  foto: string;
  foto_caja?: [number, number, number, number] | null;
  fondo?: string | null;
  logo?: string;
  textos: Record<string, string>;
  variante?: string;
  paleta?: string[] | string;
  fuentes?: { exhibicion?: string; apoyo?: string };
  tono?: string;
  familia_marca?: string;
}): Promise<{ png: Buffer; reporte: Reporte }> {
  const { layout: L, aplicada } = aplicarVariante(input.layout, input.variante);
  const W = L.lienzo.ancho;
  const H = L.lienzo.alto;
  const roles = resolverRoles(input.paleta);
  const fuentesR = resolverFuentes(input.tono, input.familia_marca, input.fuentes);
  const tokenHex = (tk?: string): string | null => {
    if (!tk) return null;
    if (tk === 'claro') return roles.claro;
    if (tk === 'oscuro') return roles.oscuro;
    if (tk === 'acento') return roles.acento;
    return normalHex(tk);
  };

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as any;

  const img = await loadImage(aBuffer(input.foto));
  let escenaFondo: any = null;
  if (typeof input.fondo === 'string' && input.fondo) {
    try { escenaFondo = await loadImage(aBuffer(input.fondo)); } catch { escenaFondo = null; }
  }
  const cajaFotoNum = Array.isArray(input.foto_caja) && input.foto_caja.length === 4 ? input.foto_caja.map(Number) : null;
  const cajaFotoOk =
    cajaFotoNum && cajaFotoNum.length === 4 && cajaFotoNum.every((v) => Number.isFinite(v))
      ? (cajaFotoNum as [number, number, number, number])
      : null;
  if (cajaFotoOk) encajarFotoEnZona(ctx, img, L.zonas.producto, cajaFotoOk, W, H, escenaFondo);
  else cubrir(ctx, img, W, H);

  const muestra = createCanvas(W, H);
  const mctx = muestra.getContext('2d') as any;
  mctx.drawImage(canvas as any, 0, 0);

  // Luminancias (WCAG, 0..1) de los pixeles ya renderizados dentro de una caja.
  const lumsFondo = (x: number, y: number, w: number, h: number): number[] => {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w));
    const y1 = Math.min(H, Math.ceil(y + h));
    if (x1 <= x0 || y1 <= y0) return [];
    const data = mctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    const paso = 6;
    const out: number[] = [];
    for (let yy = 0; yy < data.height; yy += paso) {
      for (let xx = 0; xx < data.width; xx += paso) {
        const i = (yy * data.width + xx) * 4;
        out.push(0.2126 * canalLum(data.data[i]) + 0.7152 * canalLum(data.data[i + 1]) + 0.0722 * canalLum(data.data[i + 2]));
      }
    }
    return out;
  };

  const lumMedia = (lums: number[]): number => (lums.length ? lums.reduce((a, b) => a + b, 0) / lums.length : 0);

  // Contraste contra los pixeles del fondo, no contra el promedio: se toma el lado peor para el
  // texto (el percentil 85 si el texto es claro, el 15 si es oscuro), asi un fondo mitad claro y
  // mitad foto ya no pasa por promedio.
  // Velo suave en los dos ejes (arriba-abajo y lados) dibujado en una capa aparte y estirado
  // con suavizado: sin franjas ni cuadricula sobre la foto.
  const pintarVelo = (
    c: any,
    v: { vx: number; vy: number; vw: number; vh: number },
    rgb: [number, number, number],
    aTop: number,
    aMid: number,
    aBot: number,
    bordePx: number
  ) => {
    const vw = Math.max(2, Math.round(v.vw));
    const vh = Math.max(2, Math.round(v.vh));
    const esc = Math.max(0.15, Math.min(1, 220 / Math.max(vw, vh)));
    const sw = Math.max(2, Math.round(vw * esc));
    const sh = Math.max(2, Math.round(vh * esc));
    const capa = createCanvas(sw, sh);
    const cc = capa.getContext('2d') as any;
    if (!cc) return;
    const rgba = (a: number) => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(4) + ')';
    const gv = cc.createLinearGradient(0, 0, 0, sh);
    gv.addColorStop(0, rgba(aTop));
    gv.addColorStop(0.5, rgba(aMid));
    gv.addColorStop(1, rgba(aBot));
    cc.fillStyle = gv;
    cc.fillRect(0, 0, sw, sh);
    const bf = Math.max(0, Math.min(0.49, bordePx / Math.max(1, vw)));
    const gh = cc.createLinearGradient(0, 0, sw, 0);
    gh.addColorStop(0, 'rgba(255,255,255,0)');
    gh.addColorStop(bf, 'rgba(255,255,255,1)');
    gh.addColorStop(1 - bf, 'rgba(255,255,255,1)');
    gh.addColorStop(1, 'rgba(255,255,255,0)');
    cc.globalCompositeOperation = 'destination-in';
    cc.fillStyle = gh;
    cc.fillRect(0, 0, sw, sh);
    cc.globalCompositeOperation = 'source-over';
    c.save();
    c.imageSmoothingEnabled = true;
    c.drawImage(capa as any, 0, 0, sw, sh, v.vx, v.vy, v.vw, v.vh);
    c.restore();
  };

  const contrasteSobre = contrasteSobreLum;

  const fallos: string[] = [];

  const zP = L.zonas.producto;
  const mz = L.zonas.marco;
  let marco: { x: number; y: number; w: number; h: number } | null = null;
  if (mz) {
    marco = {
      x: ((zP.x - mz.margen) / 100) * W,
      y: ((zP.y - mz.margen) / 100) * H,
      w: ((zP.w + 2 * mz.margen) / 100) * W,
      h: ((zP.h + 2 * mz.margen) / 100) * H,
    };
    ctx.save();
    ctx.strokeStyle = tokenHex(mz.color) || roles.claro;
    ctx.lineWidth = (mz.grosor / 100) * W;
    rectRedondo(ctx, marco.x, marco.y, marco.w, marco.h, (mz.radio / 100) * W);
    ctx.stroke();
    ctx.restore();
  }

  const refBox = marco || {
    x: (zP.x / 100) * W,
    y: (zP.y / 100) * H,
    w: (zP.w / 100) * W,
    h: (zP.h / 100) * H,
  };

  const decoracion = L.decoracion
    ? {
        tipo: L.decoracion.tipo,
        intensidad: L.decoracion.intensidad || 'sutil',
        elementos: L.decoracion.tipo === 'destellos' ? dibujarDestellos(ctx, L, W, H, roles.acento) : 0,
      }
    : null;

  const umbralBase = L.contraste_minimo ?? 4.5;
  const umbralLogo = UMBRAL_LOGO;
  const medidas: Medida[] = [];
  const cajas: { id: string; x: number; y: number; w: number; h: number }[] = [];

  for (const id of Object.keys(L.zonas.textos)) {
    const z = L.zonas.textos[id];
    const txt = (input.textos[id] || '').trim();
    if (!txt) {
      if (!z.opcional) fallos.push('falta texto: ' + id);
      continue;
    }
    if (z.max_caracteres && txt.length > z.max_caracteres) {
      fallos.push('excede caracteres: ' + id + ' (' + txt.length + '/' + z.max_caracteres + ')');
    }

    const rolFuente = z.fuente || (z.rol === 'dominante' ? 'exhibicion' : 'apoyo');
    const slug = z.familia || (rolFuente === 'apoyo' ? fuentesR.apoyo : fuentesR.exhibicion);
    const fm = await cargarFamilia(slug);
    const peso = z.peso || (z.rol === 'dominante' ? 900 : z.rol === 'secundaria' ? 600 : 500);
    const ft = familia(fm, peso);
    if (ft === 'sans-serif') fallos.push('fuente no disponible: ' + slug);
    const anchoZona = (z.w / 100) * W;
    const pxOriginal = (z.tamano / 100) * W;
    let px = pxOriginal;
    const pxMin = ((z.min ?? z.tamano * 0.6) / 100) * W;

    const ponerFont = () => { ctx.font = peso + ' ' + Math.round(px) + 'px "' + ft + '"'; };
    const palabras = txt.split(/\s+/);
    const maxL = Math.max(1, z.max_lineas ?? 2);
    const medir = (ls: string[]): number => {
      let m = 0;
      for (const ln of ls) {
        const wl = ctx.measureText(ln).width;
        if (wl > m) m = wl;
      }
      return m;
    };

    const ajustar = (): { wTxt: number; lineas: string[] } => {
      ponerFont();
      let w = ctx.measureText(txt).width;
      let ls: string[] = [txt];
      if (w > anchoZona) {
        let hecho = false;
        for (;;) {
          const w1 = ctx.measureText(txt).width;
          if (w1 <= anchoZona) { ls = [txt]; w = w1; hecho = true; break; }
          if (maxL > 1 && palabras.length > 1) {
            const c = mejorCorte(ctx, palabras, Math.min(maxL, palabras.length));
            const wc = medir(c);
            if (wc <= anchoZona) { ls = c; w = wc; hecho = true; break; }
          }
          if (px <= pxMin) break;
          px -= 1;
          ponerFont();
        }
        if (!hecho) {
          ponerFont();
          if (maxL > 1 && palabras.length > 1) {
            ls = mejorCorte(ctx, palabras, Math.min(maxL, palabras.length));
            w = medir(ls);
          } else {
            w = ctx.measureText(txt).width;
          }
        }
      }
      return { wTxt: w, lineas: ls };
    };

    let res = ajustar();
    let wTxt = res.wTxt;
    let lineas = res.lineas;
    if (z.h) {
      const hMax = (z.h / 100) * H + 2;
      while (px > pxMin && lineas.length * px * 1.05 > hMax) {
        px -= 1;
        res = ajustar();
        wTxt = res.wTxt;
        lineas = res.lineas;
      }
    }

    const altoLinea = px * 1.05;
    const altoTxt = altoLinea * lineas.length;
    if (z.h && altoTxt > (z.h / 100) * H + 2) fallos.push('no cabe en alto: ' + id);

    const g = ((z.angulo ?? 0) * Math.PI) / 180;
    const cu = Math.cos(g);
    const su = Math.sin(g);
    const borde = mz ? (mz.grosor / 100) * W : 0;
    const dxp = ((z.dx ?? 0) / 100) * W;
    const dyp = ((z.dy ?? 0) / 100) * H;
    const ax = z.ancla === 'abajo_derecha' ? refBox.x + refBox.w + dxp : refBox.x - borde + dxp;
    const ay = refBox.y + refBox.h + dyp;
    const sx = ax - wTxt * cu;
    const sy = ay - wTxt * su;

    const x0 = ((z.x ?? 0) / 100) * W;
    const y0 = ((z.y ?? 0) / 100) * H;
    const xBloque = z.alineacion === 'centro' ? x0 + (anchoZona - wTxt) / 2 : z.alineacion === 'der' ? x0 + anchoZona - wTxt : x0;

    let caja: { x: number; y: number; w: number; h: number };
    if (z.angulo) {
      const ys = -0.8 * px;
      const ye = (lineas.length - 1) * altoLinea + 0.25 * px;
      const puntos: number[][] = [];
      for (const xl of [0, wTxt]) for (const yl of [ys, ye]) puntos.push([sx + xl * cu - yl * su, sy + xl * su + yl * cu]);
      const xs = puntos.map((p) => p[0]);
      const ys2 = puntos.map((p) => p[1]);
      const bx = Math.min(...xs);
      const by = Math.min(...ys2);
      caja = { x: bx, y: by, w: Math.max(...xs) - bx, h: Math.max(...ys2) - by };
    } else {
      caja = { x: xBloque, y: y0, w: wTxt, h: altoTxt };
    }

    // Umbral segun el tamano final del texto (WCAG AA: 3:1 en texto grande, 4.5:1 en normal).
    const umbralContraste = umbralTexto(px, peso, umbralBase);

    // ---- Color: roles resueltos con la paleta y verificados contra la foto.
    const tokenLinea = (i: number): string => {
      if (z.colores_linea && z.colores_linea[i]) return z.colores_linea[i];
      return z.color || 'claro';
    };
    const porLinea = !z.angulo && !!z.colores_linea && z.colores_linea.length > 0;
    const numLineasColor = z.angulo ? 1 : Math.max(1, lineas.length);

    type VeloGeom = { vx: number; vy: number; vw: number; vh: number; aTop: number; aMid: number; aBot: number; rgb: [number, number, number] };

    const cajaLinea = (i: number): { x: number; y: number; w: number; h: number } => {
      if (!porLinea) return caja;
      ponerFont();
      const wl = ctx.measureText(lineas[i]).width;
      let xl = x0;
      if (z.alineacion === 'centro') xl = x0 + (anchoZona - wl) / 2;
      else if (z.alineacion === 'der') xl = x0 + anchoZona - wl;
      return { x: xl, y: y0 + i * altoLinea, w: wl, h: altoLinea };
    };

    // Luminancias del fondo simulando un velo encima, sin dibujarlo todavia.
    const lumsConVelo = (box: { x: number; y: number; w: number; h: number }, v: VeloGeom | null): number[] => {
      if (!v) return lumsFondo(box.x, box.y, box.w, box.h);
      const x0b = Math.max(0, Math.floor(box.x));
      const y0b = Math.max(0, Math.floor(box.y));
      const x1b = Math.min(W, Math.ceil(box.x + box.w));
      const y1b = Math.min(H, Math.ceil(box.y + box.h));
      if (x1b <= x0b || y1b <= y0b) return [];
      const data = mctx.getImageData(x0b, y0b, x1b - x0b, y1b - y0b);
      const paso = 6;
      const out: number[] = [];
      for (let yy = 0; yy < data.height; yy += paso) {
        for (let xx = 0; xx < data.width; xx += paso) {
          const pxg = x0b + xx;
          const pyg = y0b + yy;
          let a = 0;
          if (pxg >= v.vx && pxg <= v.vx + v.vw && pyg >= v.vy && pyg <= v.vy + v.vh) {
            const f = Math.max(0, Math.min(1, (pyg - v.vy) / v.vh));
            a = f <= 0.5 ? v.aTop + (v.aMid - v.aTop) * (f / 0.5) : v.aMid + (v.aBot - v.aMid) * ((f - 0.5) / 0.5);
          }
          const i4 = (yy * data.width + xx) * 4;
          const r = data.data[i4] * (1 - a) + v.rgb[0] * a;
          const gg = data.data[i4 + 1] * (1 - a) + v.rgb[1] * a;
          const b = data.data[i4 + 2] * (1 - a) + v.rgb[2] * a;
          out.push(0.2126 * canalLum(r) + 0.7152 * canalLum(gg) + 0.0722 * canalLum(b));
        }
      }
      return out;
    };

    const contrasteDe = (hs: string[], v: VeloGeom | null): number => {
      let m = Infinity;
      const nL = porLinea ? lineas.length : 1;
      for (let i = 0; i < nL; i++) {
        const box = cajaLinea(i);
        const hex = hs[Math.min(i, hs.length - 1)] || hs[0];
        const val = contrasteSobre(luminancia(hex), lumsConVelo(box, v));
        if (val < m) m = val;
      }
      return m;
    };

    const blanco = '#FFFFFF';
    const negro = '#111111';
    const veloGeom = (tipo: 'declarado' | 'neutro', alfa: number, rgb: [number, number, number]): VeloGeom => {
      const pad = px * 0.8;
      if (tipo === 'declarado') {
        return { vx: caja.x - pad, vy: caja.y - pad * 1.4, vw: caja.w + 2 * pad, vh: caja.h + pad * 2.4, aTop: 0, aMid: alfa, aBot: 0, rgb };
      }
      return { vx: caja.x - pad, vy: caja.y - pad * 1.3, vw: caja.w + 2 * pad, vh: caja.h + pad * 2.2, aTop: alfa * 0.6, aMid: alfa, aBot: alfa * 0.6, rgb };
    };

    const decl = [z.color || 'claro', ...(z.colores_linea || [])];
    const hayRol = decl.some((c) => c === 'acento' || c === 'claro' || c === 'oscuro');
    const origenDecl = hayRol ? (roles.origen === 'paleta' ? 'paleta' : 'neutro') : 'layout';
    const hexDecl: string[] = [];
    let declOk = true;
    for (let i = 0; i < numLineasColor; i++) {
      const h = tokenHex(tokenLinea(i));
      if (!h) { declOk = false; break; }
      hexDecl.push(h);
    }

    type Plan = { hs: string[]; origen: string; velo: VeloGeom | null };
    const planes: Plan[] = [];

    if (declOk) {
      const veloFijo = z.velo && !z.velo.solo_si_contraste_bajo;
      const vD = z.velo
        ? veloGeom('declarado', z.velo.intensidad === 'media' ? 0.58 : 0.42, z.velo.color === 'claro' ? [255, 255, 255] : [0, 0, 0])
        : null;
      if (veloFijo && vD) planes.push({ hs: hexDecl, origen: origenDecl, velo: vD });
      else planes.push({ hs: hexDecl, origen: origenDecl, velo: null });
      const claridad = hexDecl.reduce((s, h) => s + luminancia(h), 0) / hexDecl.length;
      const rgbDecl: [number, number, number] = claridad >= 0.35 ? [0, 0, 0] : [255, 255, 255];
      // Antes de usar velo: cambiar solo las lineas que no alcanzan contraste al contrario
      // del fondo de esa zona (blanco o negro, el que contraste mejor).
      // Si el layout declara color_fijo, el color es una decision de direccion de arte y no se cambia.
      if (!z.color_fijo) {
        const hsS = hexDecl.slice();
        let reemplazadas = 0;
        for (let i = 0; i < numLineasColor; i++) {
          const box = cajaLinea(i);
          const lums = lumsFondo(box.x, box.y, box.w, box.h);
          const propio = contrasteSobre(luminancia(hsS[i]), lums);
          if (propio >= umbralContraste) continue;
          const cw = contrasteSobre(luminancia(blanco), lums);
          const cb = contrasteSobre(luminancia(negro), lums);
          hsS[i] = cw >= cb ? blanco : negro;
          reemplazadas++;
        }
        if (reemplazadas > 0) {
          planes.push({ hs: hsS, origen: reemplazadas === numLineasColor ? 'neutro' : 'mixto', velo: null });
        }
      }
      // El velo declarado o neutro es el ultimo recurso, solo si ni el color ni el neutro alcanzan.
      if (!veloFijo && vD) planes.push({ hs: hexDecl, origen: origenDecl, velo: vD });
      for (const alfa of [0.45, 0.62, 0.78]) {
        planes.push({ hs: hexDecl, origen: origenDecl, velo: veloGeom('neutro', alfa, rgbDecl) });
      }
    }

    if (!z.color_fijo) {
      planes.push({ hs: Array.from({ length: numLineasColor }, () => blanco), origen: 'neutro', velo: null });
      planes.push({ hs: Array.from({ length: numLineasColor }, () => negro), origen: 'neutro', velo: null });
      const tinteNeutro: [number, number, number] = lumMedia(lumsFondo(caja.x, caja.y, caja.w, caja.h)) < 0.5 ? [0, 0, 0] : [255, 255, 255];
      const hexNeutro = tinteNeutro[0] === 0 ? blanco : negro;
      for (const alfa of [0.45, 0.62, 0.78]) {
        planes.push({ hs: Array.from({ length: numLineasColor }, () => hexNeutro), origen: 'neutro', velo: veloGeom('neutro', alfa, tinteNeutro) });
      }
    }

    let elegidoPlan = planes[0];
    let mejorV = -1;
    let halladoPlan: Plan | null = null;
    for (const p of planes) {
      const v = contrasteDe(p.hs, p.velo);
      if (v > mejorV) { mejorV = v; elegidoPlan = p; }
      if (v >= umbralContraste) { halladoPlan = p; break; }
    }
    const plan = halladoPlan || elegidoPlan;
    const elegido = plan.hs;
    const origenColor = plan.origen;
    let usoVelo = false;
    if (plan.velo) {
      const v = plan.velo;
      const borde = Math.max(1, Math.min(px * 1.1, v.vw * 0.22));
      for (const c of [ctx, mctx]) pintarVelo(c, v, v.rgb, v.aTop, v.aMid, v.aBot, borde);
      usoVelo = true;
    }
    const contraste = contrasteDe(elegido, null);
    const colorElegido = (i: number): string => elegido[Math.min(i, elegido.length - 1)] || elegido[0];

    // Dibujo
    if (z.angulo) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(g);
      ponerFont();
      ctx.textBaseline = 'alphabetic';
      if (z.curva) {
        const signo = z.curva >= 0 ? 1 : -1;
        const total = (Math.abs(z.curva) * Math.PI) / 180;
        for (let li = 0; li < lineas.length; li++) {
          ctx.fillStyle = colorElegido(li);
          const ln = lineas[li];
          const wLn = ctx.measureText(ln).width;
          const R = wLn / Math.max(total, 0.001);
          const cx = wTxt / 2;
          const baseY = li * altoLinea;
          let ac = -wLn / 2;
          for (const ch of Array.from(ln)) {
            const cw = ctx.measureText(ch).width;
            const ang = (ac + cw / 2) / R;
            const x = cx + R * Math.sin(ang);
            const y = baseY + signo * R * (1 - Math.cos(ang));
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(signo > 0 ? ang : -ang);
            ctx.textAlign = 'center';
            ctx.fillText(ch, 0, 0);
            ctx.restore();
            ac += cw;
          }
        }
      } else {
        ctx.textAlign = 'left';
        for (let i = 0; i < lineas.length; i++) {
          ctx.fillStyle = colorElegido(i);
          ctx.fillText(lineas[i], 0, i * altoLinea);
        }
      }
      ctx.restore();
    } else {
      ponerFont();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < lineas.length; i++) {
        const wl = ctx.measureText(lineas[i]).width;
        let xl = x0;
        if (z.alineacion === 'centro') xl = x0 + (anchoZona - wl) / 2;
        else if (z.alineacion === 'der') xl = x0 + anchoZona - wl;
        ctx.fillStyle = colorElegido(i);
        ctx.fillText(lineas[i], xl, y0 + px * 0.85 + i * altoLinea);
      }
    }

    if (contraste < umbralContraste) fallos.push('contraste ' + id + ': ' + contraste.toFixed(2));

    medidas.push({ id, rol: z.rol, px: Math.round(px), px_original: Math.round(pxOriginal), lineas: lineas.length, familia: slug, caja, contraste: Math.round(contraste * 100) / 100, umbral: Math.round(umbralContraste * 100) / 100, color: elegido.length > 1 ? elegido.join(' / ') : elegido[0], color_rol: z.color || 'claro', color_origen: origenColor, velo: usoVelo });
    cajas.push({ id, ...caja });
  }

  const pintarVeloSuave = (c: any, v: { vx: number; vy: number; vw: number; vh: number }, rgb: [number, number, number], alfa: number) => {
    const borde = Math.max(12, Math.min(v.vw, v.vh) * 0.3);
    pintarVelo(c, v, rgb, 0, alfa, 0, borde);
  };

  const logoZ: { x: number; y: number; w: number; h: number; presente: boolean; contraste?: number; umbral?: number; version?: string; velo?: boolean } = {
    x: 0, y: 0, w: 0, h: 0, presente: false,
  };
  let logo = logoZ;
  if (input.logo) {
    try {
      const lg = await loadImage(aBuffer(input.logo));
      const zL = L.zonas.logo;
      const bx = (zL.x / 100) * W;
      const by = (zL.y / 100) * H;
      const bw = (zL.w / 100) * W;
      const bh = (zL.h / 100) * H;
      const k = Math.min(bw / lg.width, bh / lg.height);
      const w = lg.width * k;
      const h = lg.height * k;
      const x = bx + (bw - w) / 2;
      let y = by + (bh - h) / 2;
      if (L.choque_logo && L.choque_logo.accion === 'subir_logo') {
        const otra = cajas.find((c) => c.id === L.choque_logo!.zona);
        if (otra) {
          for (let k2 = 0; k2 < 8; k2++) {
            const cruza = x < otra.x + otra.w && otra.x < x + w && y < otra.y + otra.h && otra.y < y + h;
            if (!cruza) break;
            y = otra.y - 0.5 * (H / 100) - h;
          }
        }
      }

      // Contraste del logo medido sobre los pixeles renderizados detras de su caja.
      const lumsLogoBox = () => lumsFondo(x, y, w, h);
      let lumsL = lumsLogoBox();
      let lumLogo = 0.5;
      let cobertura = 0;
      try {
        const tw = Math.max(1, Math.round(w));
        const th = Math.max(1, Math.round(h));
        const probe = createCanvas(tw, th);
        const pctx = probe.getContext('2d') as any;
        pctx.drawImage(lg, 0, 0, tw, th);
        const pd = pctx.getImageData(0, 0, tw, th).data as Uint8ClampedArray;
        const paso = Math.max(1, Math.floor(Math.min(tw, th) / 48));
        let suma = 0;
        let pesos = 0;
        for (let yy = 0; yy < th; yy += paso) {
          for (let xx = 0; xx < tw; xx += paso) {
            const i4 = (yy * tw + xx) * 4;
            const alfa = pd[i4 + 3] / 255;
            if (alfa < 0.4) continue;
            const l = 0.2126 * canalLum(pd[i4]) + 0.7152 * canalLum(pd[i4 + 1]) + 0.0722 * canalLum(pd[i4 + 2]);
            suma += l * alfa;
            pesos += alfa;
          }
        }
        if (pesos > 0) { lumLogo = suma / pesos; cobertura = pesos; }
      } catch { /* sin lectura del logo: se mide como neutro */ }

      let cLogo = cobertura > 0 ? contrasteSobre(lumLogo, lumsL) : umbralLogo;
      let versionLogo = 'original';
      let colorLogo: string | null = null;
      let lumEf = lumLogo;
      if (cobertura > 0 && cLogo < umbralLogo) {
        const cands = [
          { color: '#FFFFFF', nombre: 'recoloreado_claro' },
          { color: '#111111', nombre: 'recoloreado_oscuro' },
        ];
        let mejorC = cLogo;
        for (const o of cands) {
          const v = contrasteSobre(luminancia(o.color), lumsL);
          if (v > mejorC) { mejorC = v; colorLogo = o.color; versionLogo = o.nombre; lumEf = luminancia(o.color); cLogo = v; }
        }
      }
      let veloLogo = false;
      if (cobertura > 0 && cLogo < umbralLogo && lumsL.length) {
        const rgb: [number, number, number] = lumEf >= 0.4 ? [0, 0, 0] : [255, 255, 255];
        const lumVelo = rgb[0] === 0 ? 0 : 1;
        let alfaElegida = 0;
        for (const alfa of [0.45, 0.6, 0.75]) {
          const sim = lumsL.map((l) => l * (1 - alfa) + lumVelo * alfa);
          if (contrasteSobre(lumEf, sim) >= umbralLogo) { alfaElegida = alfa; break; }
        }
        if (!alfaElegida) alfaElegida = 0.75;
        const pad = Math.max(8, Math.max(w, h) * 0.22);
        const v = { vx: x - pad, vy: y - pad, vw: w + pad * 2, vh: h + pad * 2 };
        pintarVeloSuave(ctx, v, rgb, alfaElegida);
        pintarVeloSuave(mctx, v, rgb, alfaElegida);
        veloLogo = true;
        lumsL = lumsLogoBox();
        cLogo = contrasteSobre(lumEf, lumsL);
      }
      if (colorLogo) {
        try {
          const tw = Math.max(1, Math.round(w));
          const th = Math.max(1, Math.round(h));
          const tmp = createCanvas(tw, th);
          const tctx = tmp.getContext('2d') as any;
          tctx.drawImage(lg, 0, 0, tw, th);
          tctx.globalCompositeOperation = 'source-in';
          tctx.fillStyle = colorLogo;
          tctx.fillRect(0, 0, tw, th);
          ctx.drawImage(tmp as any, x, y, w, h);
        } catch {
          ctx.drawImage(lg, x, y, w, h);
        }
      } else {
        ctx.drawImage(lg, x, y, w, h);
      }
      if (cobertura > 0 && cLogo < umbralLogo) fallos.push('contraste logo: ' + cLogo.toFixed(2));
      logoZ.x = x; logoZ.y = y; logoZ.w = w; logoZ.h = h; logoZ.presente = true;
      logoZ.contraste = Math.round(cLogo * 100) / 100;
      logoZ.umbral = umbralLogo;
      logoZ.version = versionLogo;
      logoZ.velo = veloLogo;
      logo = logoZ;
    } catch {
      fallos.push('logo: no se pudo leer');
    }
  }

  for (let i = 0; i < cajas.length; i++) {
    for (let j = i + 1; j < cajas.length; j++) {
      const a = cajas[i];
      const b = cajas[j];
      const cruzan = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (cruzan) fallos.push('encimado: ' + a.id + ' / ' + b.id);
    }
  }

  const margenPx = (L.margen / 100) * W;
  for (const c of cajas) {
    if (c.x < margenPx - 1 || c.y < margenPx - 1 || c.x + c.w > W - margenPx + 1 || c.y + c.h > H - margenPx + 1) {
      fallos.push('fuera de margen: ' + c.id);
    }
  }

  return {
    png: canvas.toBuffer('image/png'),
    reporte: {
      layout: L.id,
      variante: aplicada,
      lienzo: { ancho: W, alto: H },
      paleta: roles,
      fuentes: fuentesR,
      textos: medidas,
      marco: marco ? { x: Math.round(marco.x), y: Math.round(marco.y), w: Math.round(marco.w), h: Math.round(marco.h) } : null,
      logo,
      encuadre: cajaFotoOk ? { caja_foto: cajaFotoOk, zona_producto: zP } : null,
      decoracion,
      fallos,
      ok: fallos.length === 0,
    },
  };
}
