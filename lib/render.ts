import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import type { Especificacion, Segmento } from './diseno';
import { TAMANO_BASE } from './diseno';

const ANCHO = 1024;
const ALTO = 1024;
const PAD = 72;

function dataUrlABuffer(dataUrl: string): Buffer {
  const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
  return Buffer.from(b64, 'base64');
}

async function cargarFuente(slug: string): Promise<string> {
  const familia = slug || 'inter';
  const url = 'https://cdn.jsdelivr.net/npm/@fontsource/' + familia + '/files/' + familia + '-latin-800-normal.woff';
  try {
    const res = await fetch(url);
    if (!res.ok) return 'inter';
    const key = GlobalFonts.register(Buffer.from(await res.arrayBuffer()), familia);
    return key ? familia : 'inter';
  } catch {
    return 'inter';
  }
}

function medir(ctx: any, texto: string, espaciado: number): number {
  const base = ctx.measureText(texto).width;
  return espaciado ? base + espaciado * Math.max(0, texto.length - 1) : base;
}

function dibujar(ctx: any, texto: string, x: number, y: number, espaciado: number, modo: 'fill' | 'stroke') {
  if (!espaciado) {
    if (modo === 'fill') ctx.fillText(texto, x, y);
    else ctx.strokeText(texto, x, y);
    return;
  }
  let cursor = x;
  for (const ch of Array.from(texto)) {
    if (modo === 'fill') ctx.fillText(ch, cursor, y);
    else ctx.strokeText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + espaciado;
  }
}

type Palabra = { txt: string; size: number; peso: number; color: string; fuente: string; espaciado: number; ancho: number };
type Linea = { palabras: Palabra[]; ancho: number };

function transformar(t: string, tr: string | undefined): string {
  if (tr === 'upper') return t.toUpperCase();
  if (tr === 'lower') return t.toLowerCase();
  return t;
}

function crearPalabras(ctx: any, segs: Segmento[], base: number, color: (c?: string) => string, familia: string, espGlobal: number, factor: number): Palabra[] {
  const out: Palabra[] = [];
  for (const seg of segs) {
    const size = base * (seg.escala ?? 1) * factor;
    const peso = seg.peso ?? 800;
    const fuente = seg.fuente || familia;
    const esp = (seg.espaciado ?? 0) + espGlobal;
    const col = color(seg.color);
    const texto = transformar(String(seg.texto || ''), seg.transform);
    ctx.font = peso + ' ' + Math.round(size) + 'px "' + fuente + '"';
    for (const w of texto.split(/\s+/).filter(Boolean)) {
      out.push({ txt: w, size, peso, color: col, fuente, espaciado: esp, ancho: medir(ctx, w, esp) });
    }
  }
  return out;
}

function anchoLinea(p: Palabra[]): number {
  let w = 0;
  p.forEach((pal, i) => { w += pal.ancho + (i > 0 ? pal.size * 0.26 : 0); });
  return w;
}

function partirLineas(palabras: Palabra[], anchoMax: number): Linea[] {
  const lineas: Linea[] = [];
  let actual: Palabra[] = [];
  let w = 0;
  for (const p of palabras) {
    const sep = actual.length ? p.size * 0.26 : 0;
    if (actual.length && w + sep + p.ancho > anchoMax) {
      lineas.push({ palabras: actual, ancho: w });
      actual = [p];
      w = p.ancho;
    } else {
      w += sep + p.ancho;
      actual.push(p);
    }
  }
  if (actual.length) lineas.push({ palabras: actual, ancho: w });

  // viuda: una sola palabra sola en la última línea se baja acompañada
  if (lineas.length > 1) {
    const ultima = lineas[lineas.length - 1];
    const previa = lineas[lineas.length - 2];
    if (ultima.palabras.length === 1 && previa.palabras.length > 1) {
      const movida = previa.palabras.pop() as Palabra;
      previa.ancho = anchoLinea(previa.palabras);
      ultima.palabras.unshift(movida);
      ultima.ancho = anchoLinea(ultima.palabras);
    }
  }
  return lineas;
}

export async function renderBanner(input: {
  imagen?: string;
  especificacion: Especificacion;
  logo?: string;
  logo_ancho?: number;
  logo_alto?: number;
  acento?: string;
  familia_fuente?: string;
  luz_zona?: number;
}): Promise<Buffer> {
  const spec = input.especificacion;
  const acento = input.acento || '#DC2626';
  const claro = typeof input.luz_zona === 'number' && input.luz_zona > 0.55;
  const neutro = claro ? '#111111' : '#ffffff';

  const color = (c?: string): string => {
    if (c === 'acento') return acento;
    if (c === 'neutro' || !c) return neutro;
    return c;
  };

  const canvas = createCanvas(ANCHO, ALTO);
  const ctx = canvas.getContext('2d') as any;

  if (input.imagen) {
    const img = await loadImage(dataUrlABuffer(input.imagen));
    ctx.drawImage(img, 0, 0, ANCHO, ALTO);
  } else {
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, ANCHO, ALTO);
  }

  const familia = await cargarFuente(input.familia_fuente || 'inter');
  const base = TAMANO_BASE[spec.escala] || 72;
  const anchoMax = Math.min(spec.ancho_max || 880, ANCHO - PAD * 2);
  const inter = spec.interlineado && spec.interlineado >= 1 ? spec.interlineado : 1.12;
  const espGlobal = spec.espaciado_letras || 0;
  const arriba = String(spec.posicion || '').startsWith('superior');
  const altoMax = ALTO * (spec.escala === 'dominante' ? 0.54 : spec.escala === 'discreto' ? 0.3 : 0.42);
  const alineacion = spec.alineacion || 'izq';

  let lineas: Linea[] = [];
  let principal = 0;
  let leading = 0;
  let altoTotal = 0;
  let factor = 1;

  for (let intento = 0; intento < 24; intento++) {
    const palabras = crearPalabras(ctx, spec.titular, base, color, familia, espGlobal, factor);
    lineas = partirLineas(palabras, anchoMax);
    principal = Math.max(1, ...palabras.map((p) => p.size));
    leading = principal * inter;
    altoTotal = lineas.length * leading;
    const anchoReal = Math.max(1, ...lineas.map((l) => l.ancho));
    if (altoTotal <= altoMax && anchoReal <= anchoMax) break;
    factor *= 0.92;
  }

  const yTop = arriba ? PAD + principal * 0.86 : ALTO - PAD - (lineas.length - 1) * leading;

  ctx.save();
  const rot = Number(spec.rotacion) || 0;
  if (rot) {
    const cy = yTop + ((lineas.length - 1) * leading) / 2;
    ctx.translate(ANCHO / 2, cy);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.translate(-ANCHO / 2, -cy);
  }

  const anchoBloque = Math.max(1, ...lineas.map((l) => l.ancho));
  const altoBloque = (lineas.length - 1) * leading + principal;

  // fondos a nivel de bloque (no por línea)
  if (spec.tratamiento === 'caja' || spec.tratamiento === 'highlight') {
    const padX = principal * 0.34;
    const padY = principal * 0.26;
    let x0 = PAD;
    if (alineacion === 'der') x0 = ANCHO - PAD - anchoBloque;
    else if (alineacion === 'centro') x0 = (ANCHO - anchoBloque) / 2;
    ctx.fillStyle = spec.tratamiento === 'caja' ? acento : 'rgba(0,0,0,0.55)';
    ctx.fillRect(x0 - padX, yTop - principal * 0.86 - padY, anchoBloque + padX * 2, altoBloque + padY * 2);
  }

  let xBase = PAD;
  if (spec.tratamiento === 'barra') {
    let x0 = PAD;
    if (alineacion === 'der') x0 = ANCHO - PAD - anchoBloque;
    else if (alineacion === 'centro') x0 = (ANCHO - anchoBloque) / 2;
    const anchoBarra = Math.max(8, principal * 0.07);
    ctx.fillStyle = acento;
    ctx.fillRect(x0 - principal * 0.34, yTop - principal * 0.86, anchoBarra, altoBloque);
    xBase = PAD + anchoBarra;
  }

  let y = yTop;
  for (const linea of lineas) {
    let x = xBase;
    if (alineacion === 'der') x = ANCHO - PAD - linea.ancho;
    else if (alineacion === 'centro') x = (ANCHO - linea.ancho) / 2;

    let cursor = x;
    for (const p of linea.palabras) {
      ctx.font = p.peso + ' ' + Math.round(p.size) + 'px "' + p.fuente + '"';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      if (spec.tratamiento === 'outline') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, p.size * 0.045);
        dibujar(ctx, p.txt, cursor, y, p.espaciado, 'stroke');
      } else if (spec.tratamiento === 'sombra') {
        ctx.fillStyle = p.color;
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = p.size * 0.18;
        ctx.shadowOffsetY = p.size * 0.05;
        dibujar(ctx, p.txt, cursor, y, p.espaciado, 'fill');
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else if (spec.tratamiento === 'degradado') {
        const g = ctx.createLinearGradient(cursor, y - p.size, cursor + p.ancho, y);
        g.addColorStop(0, acento);
        g.addColorStop(1, '#ffffff');
        ctx.fillStyle = g;
        dibujar(ctx, p.txt, cursor, y, p.espaciado, 'fill');
      } else {
        const sobreFondo = spec.tratamiento === 'caja' || spec.tratamiento === 'highlight';
        ctx.fillStyle = sobreFondo ? (claro ? '#111111' : '#ffffff') : p.color;
        dibujar(ctx, p.txt, cursor, y, p.espaciado, 'fill');
      }

      cursor += p.ancho + p.size * 0.26;
    }
    y += leading;
  }

  ctx.restore();

  if (input.logo) {
    const limg = await loadImage(dataUrlABuffer(input.logo));
    const ratio = input.logo_alto && input.logo_ancho ? input.logo_ancho / input.logo_alto : 3;
    const lh = 96;
    const lw = Math.min(lh * ratio, 300);
    const lx = ANCHO - PAD - lw;
    const ly = arriba ? ALTO - PAD - lh : PAD;
    ctx.drawImage(limg, lx, ly, lw, lh);
  }

  return canvas.toBuffer('image/png');
}