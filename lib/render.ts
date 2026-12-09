import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import type { Especificacion, Segmento } from './diseno';
import { TAMANO_BASE } from './diseno';

const ANCHO = 1024;
const ALTO = 1024;
const PAD = 72;

function resolverColor(c: string | undefined, acento: string, neutro: string): string {
  if (!c) return neutro;
  if (c === 'acento') return acento;
  if (c === 'neutro') return neutro;
  return c;
}

function dataUrlABuffer(dataUrl: string): Buffer {
  const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
  return Buffer.from(b64, 'base64');
}

async function cargarFuente(slug: string): Promise<string> {
  const familia = slug || 'inter';
  const url =
    'https://cdn.jsdelivr.net/npm/@fontsource/' + familia + '/files/' + familia + '-latin-800-normal.woff';
  try {
    const res = await fetch(url);
    if (!res.ok) return 'inter';
    const key = GlobalFonts.register(Buffer.from(await res.arrayBuffer()), familia);
    return key ? familia : 'inter';
  } catch {
    return 'inter';
  }
}

// --- medida y dibujo con espaciado de letras propio ---

function medirTexto(ctx: any, texto: string, espaciado: number): number {
  const base = ctx.measureText(texto).width;
  if (!espaciado) return base;
  return base + espaciado * Math.max(0, texto.length - 1);
}

function dibujarTexto(ctx: any, texto: string, x: number, y: number, espaciado: number, modo: 'fill' | 'stroke') {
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

type Palabra = {
  txt: string;
  size: number;
  peso: number;
  color: string;
  fuente: string;
  espaciado: number;
  ancho: number;
};

type Linea = { palabras: Palabra[]; ancho: number; alto: number; size: number };

function transformar(t: string, tr: string | undefined): string {
  if (tr === 'upper') return t.toUpperCase();
  if (tr === 'lower') return t.toLowerCase();
  return t;
}

function construirPalabras(ctx: any, segs: Segmento[], base: number, acento: string, neutro: string, familia: string, espGlobal: number, factor: number): Palabra[] {
  const out: Palabra[] = [];
  for (const seg of segs) {
    const size = base * (seg.escala ?? 1) * factor;
    const peso = seg.peso ?? 800;
    const fuente = seg.fuente || familia;
    const esp = (seg.espaciado ?? 0) + espGlobal;
    const color = resolverColor(seg.color, acento, neutro);
    const texto = transformar(String(seg.texto || ''), seg.transform);
    ctx.font = peso + ' ' + Math.round(size) + 'px "' + fuente + '"';
    for (const w of texto.split(/\s+/).filter(Boolean)) {
      out.push({ txt: w, size, peso, color, fuente, espaciado: esp, ancho: medirTexto(ctx, w, esp) });
    }
  }
  return out;
}

function partirLineas(ctx: any, palabras: Palabra[], anchoMax: number, interlineado: number): Linea[] {
  const lineas: Linea[] = [];
  let actual: Palabra[] = [];
  let ancho = 0;
  for (const p of palabras) {
    ctx.font = p.peso + ' ' + Math.round(p.size) + 'px "' + p.fuente + '"';
    const espacio = p.size * 0.26;
    const necesario = actual.length ? ancho + espacio + p.ancho : p.ancho;
    if (actual.length && necesario > anchoMax) {
      const maxSize = Math.max(...actual.map((x) => x.size));
      lineas.push({ palabras: actual, ancho, alto: maxSize * interlineado, size: maxSize });
      actual = [p];
      ancho = p.ancho;
    } else {
      ancho = necesario;
      actual.push(p);
    }
  }
  if (actual.length) {
    const maxSize = Math.max(...actual.map((x) => x.size));
    lineas.push({ palabras: actual, ancho, alto: maxSize * interlineado, size: maxSize });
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
}): Promise<Buffer> {
  const spec = input.especificacion;
  const acento = input.acento || '#DC2626';
  const neutro = '#ffffff';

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
  const interlineado = spec.interlineado && spec.interlineado > 0.6 ? spec.interlineado : 1.05;
  const espGlobal = spec.espaciado_letras || 0;
  const arriba = String(spec.posicion || '').startsWith('superior');
  const altoMax = ALTO * (spec.escala === 'dominante' ? 0.56 : spec.escala === 'discreto' ? 0.3 : 0.42);

  // Ajuste: si el bloque no cabe en alto, se reduce el tamaño por pasos.
  let lineas: Linea[] = [];
  let factor = 1;
  let altoTotal = 0;
  for (let i = 0; i < 24; i++) {
    const palabras = construirPalabras(ctx, spec.titular, base, acento, neutro, familia, espGlobal, factor);
    lineas = partirLineas(ctx, palabras, anchoMax, interlineado);
    altoTotal = lineas.reduce((s, l) => s + l.alto, 0);
    const anchoReal = Math.max(...lineas.map((l) => l.ancho), 1);
    if (altoTotal <= altoMax && anchoReal <= anchoMax) break;
    factor *= 0.92;
  }

  // posición vertical del bloque
  const yTop = arriba ? PAD : ALTO - PAD - altoTotal;

  ctx.save();
  const rot = Number(spec.rotacion) || 0;
  if (rot) {
    const cx = ANCHO / 2;
    const cy = yTop + altoTotal / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  let y = yTop;
  for (const linea of lineas) {
    let x = PAD;
    if (spec.alineacion === 'der') x = ANCHO - PAD - linea.ancho;
    else if (spec.alineacion === 'centro') x = (ANCHO - linea.ancho) / 2;

    // fondos por línea (caja, barra, highlight)
    if (spec.tratamiento === 'caja' || spec.tratamiento === 'highlight') {
      ctx.fillStyle = spec.tratamiento === 'caja' ? acento : 'rgba(0,0,0,0.55)';
      const padY = linea.size * (spec.tratamiento === 'caja' ? 0.34 : 0.16);
      const inset = linea.size * 0.18;
      ctx.fillRect(x - inset, y - linea.size * 0.82 - padY, linea.ancho + inset * 2, linea.size * 1.02 + padY * 2);
    }
    if (spec.tratamiento === 'barra') {
      ctx.fillStyle = acento;
      ctx.fillRect(x, y - linea.size * 0.82, Math.max(8, linea.size * 0.08), linea.size * 0.82);
      x += linea.size * 0.28;
    }

    let cursor = x;
    for (const p of linea.palabras) {
      ctx.font = p.peso + ' ' + Math.round(p.size) + 'px "' + p.fuente + '"';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      if (spec.tratamiento === 'outline') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(2, p.size * 0.045);
        dibujarTexto(ctx, p.txt, cursor, y, p.espaciado, 'stroke');
      } else if (spec.tratamiento === 'sombra') {
        ctx.fillStyle = p.color;
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = p.size * 0.18;
        ctx.shadowOffsetY = p.size * 0.05;
        dibujarTexto(ctx, p.txt, cursor, y, p.espaciado, 'fill');
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      } else if (spec.tratamiento === 'degradado') {
        const g = ctx.createLinearGradient(cursor, y - p.size, cursor + p.ancho, y);
        g.addColorStop(0, acento);
        g.addColorStop(1, '#ffffff');
        ctx.fillStyle = g;
        dibujarTexto(ctx, p.txt, cursor, y, p.espaciado, 'fill');
      } else {
        ctx.fillStyle = spec.tratamiento === 'caja' || spec.tratamiento === 'highlight' ? '#ffffff' : p.color;
        dibujarTexto(ctx, p.txt, cursor, y, p.espaciado, 'fill');
      }

      cursor += p.ancho + p.size * 0.26;
    }
    y += linea.alto;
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