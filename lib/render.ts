import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import type { Especificacion } from './diseno';
import { TAMANO_BASE } from './diseno';

const ANCHO = 1024;
const ALTO = 1024;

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

// Registra la fuente (peso 800). Devuelve el alias para usarlo en ctx.font.
async function cargarFuente(slug: string): Promise<string> {
  const familia = slug || 'inter';
  const url = `https://cdn.jsdelivr.net/npm/@fontsource/${familia}/files/${familia}-latin-800-normal.woff`;
  try {
    const res = await fetch(url);
    if (!res.ok) return 'inter';
    const ok = GlobalFonts.registerFromBuffer(Buffer.from(await res.arrayBuffer()), familia);
    return ok ? familia : 'inter';
  } catch {
    return 'inter';
  }
}

export type RenderInput = {
  imagen?: string;          // data URL de la foto de fondo
  especificacion: Especificacion;
  logo?: string;            // data URL del logo
  logo_ancho?: number;
  logo_alto?: number;
  acento?: string;          // color de marca hex
  familia_fuente?: string;  // slug de la fuente
};

export async function renderBanner(input: RenderInput): Promise<Buffer> {
  const spec = input.especificacion;
  const acento = input.acento || '#DC2626';
  const neutro = '#ffffff';

  const canvas = createCanvas(ANCHO, ALTO);
  const ctx = canvas.getContext('2d');

  // fondo
  if (input.imagen) {
    const img = await loadImage(dataUrlABuffer(input.imagen));
    ctx.drawImage(img, 0, 0, ANCHO, ALTO);
  } else {
    ctx.fillStyle = '#141414';
    ctx.fillRect(0, 0, ANCHO, ALTO);
  }

  // fuente y tamaño base
  const familia = await cargarFuente(input.familia_fuente || 'inter');
  const base = TAMANO_BASE[spec.escala];
  const pad = 64;

  // posición (v1: superior / inferior, alineado a la izquierda)
  const arriba = spec.posicion.startsWith('superior');
  const x = pad;
  const y = arriba ? 132 : ALTO - pad;

  ctx.save();
  if (spec.rotacion) {
    ctx.translate(x, y);
    ctx.rotate((spec.rotacion * Math.PI) / 180);
    ctx.translate(-x, -y);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // segmentos en línea
  let cursor = x;
  for (const seg of spec.titular) {
    const size = base * (seg.escala ?? 1);
    const color = resolverColor(seg.color, acento, neutro);
    const texto =
      seg.transform === 'upper' ? seg.texto.toUpperCase()
      : seg.transform === 'lower' ? seg.texto.toLowerCase()
      : seg.texto;

    ctx.font = `800 ${size}px "${familia}"`;
    const ancho = ctx.measureText(texto).width;

    if (spec.tratamiento === 'outline') {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeText(texto, cursor, y);
    } else if (spec.tratamiento === 'sombra') {
      ctx.fillStyle = color;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = size * 0.16;
      ctx.shadowOffsetY = size * 0.05;
      ctx.fillText(texto, cursor, y);
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    } else if (spec.tratamiento === 'caja') {
      ctx.fillStyle = acento;
      ctx.fillRect(cursor - size * 0.25, y - size * 1.0, ancho + size * 0.5, size * 1.35);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(texto, cursor, y);
    } else if (spec.tratamiento === 'barra') {
      ctx.fillStyle = acento;
      ctx.fillRect(cursor, y - size * 1.0, ancho, Math.max(6, size * 0.07));
      ctx.fillStyle = color;
      ctx.fillText(texto, cursor, y);
    } else if (spec.tratamiento === 'degradado') {
      const g = ctx.createLinearGradient(cursor, y - size, cursor + ancho, y);
      g.addColorStop(0, acento);
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.fillText(texto, cursor, y);
    } else {
      // solido (y fallback)
      ctx.fillStyle = color;
      ctx.fillText(texto, cursor, y);
    }

    cursor += ancho + size * 0.22;
  }

  ctx.restore();

  // logo en esquina
  if (input.logo) {
    const limg = await loadImage(dataUrlABuffer(input.logo));
    const ratio = input.logo_alto && input.logo_ancho ? input.logo_ancho / input.logo_alto : 3;
    const lh = 96;
    const lw = Math.min(lh * ratio, 320);
    const lx = ANCHO - pad - lw;
    const ly = arriba ? ALTO - pad - lh : pad;
    ctx.drawImage(limg, lx, ly, lw, lh);
  }

  return canvas.toBuffer('image/png');
}
