import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import type { Especificacion, LineaTitular, Transform } from './diseno';
import { TAMANO_BASE } from './diseno';

const W = 1024;
const H = 1024;

const INK = '#0C0E11';
const PAPER = '#F6F3EC';

export type ZonaCaja = { x: number; y: number; w: number; h: number };

function dataUrlABuffer(dataUrl: string): Buffer {
  const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
  return Buffer.from(b64, 'base64');
}

// --- tipografía: cada peso se registra con su propia familia ---
// Antes se registraba solo el 800: todo salía igual de negro y no había
// jerarquía posible. Ahora hay 400 a 900 y cada línea elige el suyo.

const PESOS = [400, 500, 600, 700, 800, 900];
const cache = new Map<number, string>();

async function cargarPesos(slug: string): Promise<void> {
  await Promise.all(
    PESOS.map(async (peso) => {
      if (cache.has(peso)) return;
      const url =
        'https://cdn.jsdelivr.net/npm/@fontsource/' + slug + '/files/' + slug + '-latin-' + peso + '-normal.woff';
      try {
        const res = await fetch(url);
        if (!res.ok) {
          cache.set(peso, 'sans-serif');
          return;
        }
        const alias = 'ff' + peso;
        const ok = GlobalFonts.register(Buffer.from(await res.arrayBuffer()), alias);
        cache.set(peso, ok ? alias : 'sans-serif');
      } catch {
        cache.set(peso, 'sans-serif');
      }
    })
  );
}

function familia(peso: number): string {
  let mejor = 900;
  for (const p of PESOS) if (Math.abs(p - peso) < Math.abs(mejor - peso)) mejor = p;
  return cache.get(mejor) || 'sans-serif';
}

// --- medida y trazo ---

function medir(ctx: any, texto: string, esp: number): number {
  const base = ctx.measureText(texto).width;
  return esp ? base + esp * Math.max(0, texto.length - 1) : base;
}

function dibujar(ctx: any, texto: string, x: number, y: number, esp: number, modo: 'fill' | 'stroke') {
  if (!esp) {
    if (modo === 'fill') ctx.fillText(texto, x, y);
    else ctx.strokeText(texto, x, y);
    return;
  }
  let cursor = x;
  for (const ch of Array.from(texto)) {
    if (modo === 'fill') ctx.fillText(ch, cursor, y);
    else ctx.strokeText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + esp;
  }
}

function transformar(t: string, tr?: Transform): string {
  if (tr === 'upper') return t.toUpperCase();
  if (tr === 'lower') return t.toLowerCase();
  if (tr === 'capitalize') return t.replace(/\b\p{L}/gu, (m) => m.toUpperCase());
  return t;
}

type Pieza = { texto: string; size: number; peso: number; fam: string; color: string; esp: number; w: number };

type Paleta = { superficie: string; texto: string; muted: string; acento: string };

function paleta(spec: Especificacion, acento: string): Paleta {
  const oscuro = spec.color_base === 'oscuro';
  return {
    superficie: oscuro ? INK : PAPER,
    texto: oscuro ? '#F7F4EE' : INK,
    muted: oscuro ? 'rgba(247,244,238,0.74)' : 'rgba(12,14,17,0.68)',
    acento,
  };
}

function pieza(
  ctx: any,
  texto: string,
  size: number,
  peso: number,
  color: string,
  extra: number,
  tr: Transform | undefined,
  espGlobal: number
): Pieza {
  const fam = familia(peso);
  const t = transformar(texto, tr);
  const mayus = tr === 'upper';
  const esp = espGlobal + extra + (mayus ? size * 0.055 : 0);
  ctx.font = Math.round(peso) + ' ' + Math.round(size) + 'px "' + fam + '"';
  return { texto: t, size, peso, fam, color, esp, w: medir(ctx, t, esp) };
}

function envolver(ctx: any, texto: string, size: number, peso: number, esp: number, maxW: number): string[] {
  const fam = familia(peso);
  ctx.font = Math.round(peso) + ' ' + Math.round(size) + 'px "' + fam + '"';
  const palabras = texto.split(/\s+/).filter(Boolean);
  const salida: string[] = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? actual + ' ' + p : p;
    if (actual && medir(ctx, prueba, esp) > maxW) {
      salida.push(actual);
      actual = p;
    } else {
      actual = prueba;
    }
  }
  if (actual) salida.push(actual);
  return salida.slice(0, 3);
}

type Fila = { p: Pieza; gap: number };

function altoFilas(filas: Fila[], inter: number): number {
  let h = 0;
  for (const f of filas) h += f.gap + f.p.size * inter;
  return h;
}

function dibujarFilas(ctx: any, filas: Fila[], x0: number, ancho: number, y0: number, inter: number, alineacion: string) {
  let y = y0;
  for (const f of filas) {
    y += f.gap;
    const x =
      alineacion === 'centro'
        ? x0 + (ancho - f.p.w) / 2
        : alineacion === 'der'
          ? x0 + ancho - f.p.w
          : x0;
    const lineaBase = y + f.p.size * 0.8;
    ctx.font = Math.round(f.p.peso) + ' ' + Math.round(f.p.size) + 'px "' + f.p.fam + '"';
    ctx.fillStyle = f.p.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    dibujar(ctx, f.p.texto, x, lineaBase, f.p.esp, 'fill');
    y += f.p.size * inter;
  }
}

function cubrir(ctx: any, img: any, dx: number, dy: number, dw: number, dh: number, foco: number) {
  const s = Math.max(dw / img.width, dh / img.height);
  const sw = dw / s;
  const sh = dh / s;
  const sx = (img.width - sw) / 2;
  const sy = Math.max(0, (img.height - sh) * foco);
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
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
  zona?: ZonaCaja | null;
}): Promise<Buffer> {
  const spec = input.especificacion;
  const acento = input.acento || '#E11D48';
  const col = paleta(spec, acento);
  const inter = spec.interlineado || 0.94;
  const espGlobal = spec.espaciado_letras || 0;
  const base = TAMANO_BASE[spec.escala] || 84;

  await cargarPesos(input.familia_fuente || 'inter');

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as any;

  let img: any = null;
  if (input.imagen) {
    try {
      img = await loadImage(dataUrlABuffer(input.imagen));
    } catch {
      img = null;
    }
  }

  const estructura = spec.estructura;
  const panelW = Math.round(W * 0.38);
  const areaFoto = estructura === 'panel' ? { x: 0, y: 0, w: W - panelW, h: H } : { x: 0, y: 0, w: W, h: H };

  if (img) {
    cubrir(ctx, img, areaFoto.x, areaFoto.y, areaFoto.w, areaFoto.h, spec.foto?.foco ?? 0.45);
  } else {
    ctx.fillStyle = INK;
    ctx.fillRect(areaFoto.x, areaFoto.y, areaFoto.w, areaFoto.h);
  }

  const osc = Math.max(0, Math.min(0.85, spec.foto?.oscurecer ?? 0));
  if (osc > 0) {
    ctx.fillStyle = 'rgba(0,0,0,' + osc + ')';
    ctx.fillRect(areaFoto.x, areaFoto.y, areaFoto.w, areaFoto.h);
  }

  // --- logo ---
  let logo: any = null;
  let logoRatio = 3;
  if (input.logo) {
    try {
      logo = await loadImage(dataUrlABuffer(input.logo));
      if (logo && logo.width && logo.height) logoRatio = logo.width / logo.height;
    } catch {
      logo = null;
    }
  }
  if (logo && input.logo_ancho && input.logo_alto) logoRatio = input.logo_ancho / input.logo_alto;

  if (estructura === 'panel') {
    ctx.fillStyle = col.superficie;
    ctx.fillRect(W - panelW, 0, panelW, H);

    const padX = 36;
    const padY = 64;
    const ancho = panelW - padX * 2;
    const altoMax = H - padY * 2;
    let factor = 2.4;
    let filas: Fila[] = [];
    let alto = 0;

    for (let i = 0; i < 30; i++) {
      const f: Fila[] = [];
      if (spec.etiqueta) {
        f.push({
          p: pieza(ctx, spec.etiqueta, base * 0.2 * factor, 600, col.acento, 0, 'upper', espGlobal),
          gap: 0,
        });
        f[f.length - 1].gap = 0;
      }
      spec.titular.forEach((l: LineaTitular, idx) => {
        const size = base * 1.12 * (l.escala ?? 1) * factor;
        const color = l.color === 'acento' ? col.acento : l.color || col.texto;
        f.push({
          p: pieza(ctx, l.texto, size, l.peso ?? 900, color, 0, l.transform, espGlobal),
          gap: idx === 0 ? (spec.etiqueta ? base * 0.16 * factor : 0) : 0,
        });
      });
      if (spec.apoyo) {
        const asize = base * 0.28 * factor;
        const lineas = envolver(ctx, spec.apoyo, asize, 400, espGlobal * 0.4, ancho);
        lineas.forEach((t, idx) => {
          f.push({
            p: pieza(ctx, t, asize, 400, col.muted, 0, 'none', espGlobal * 0.4),
            gap: idx === 0 ? base * 0.34 * factor : asize * 0.22,
          });
        });
      }
      filas = f;
      alto = altoFilas(f, inter);
      const anchoMax = Math.max(1, ...f.map((x) => x.p.w));
      if (anchoMax <= ancho && alto <= altoMax) break;
      factor *= 0.92;
    }

    const y0 = padY + Math.max(0, (altoMax - alto) / 2);
    dibujarFilas(ctx, filas, W - panelW + padX, ancho, y0, inter, spec.alineacion);
  } else {
    // banda inferior: la foto respira, el texto vive en una barra sólida
    const padH = 56;
    const padV = 46;
    const logoAlto = 54;
    const logoAncho = logo ? Math.min(logoAlto * logoRatio, 150) : 0;
    const reserva = logo ? logoAncho + 36 : 0;
    const ancho = W - padH * 2 - reserva;
    const altoMax = H * 0.56;

    let factor = 2.4;
    let filas: Fila[] = [];
    let alto = 0;

    for (let i = 0; i < 30; i++) {
      const f: Fila[] = [];
      if (spec.etiqueta) {
        f.push({ p: pieza(ctx, spec.etiqueta, base * 0.2 * factor, 700, col.acento, 0, 'upper', espGlobal), gap: 0 });
      }
      spec.titular.forEach((l: LineaTitular, idx) => {
        const size = base * (l.escala ?? 1) * factor;
        const color = l.color === 'acento' ? col.acento : l.color || col.texto;
        f.push({
          p: pieza(ctx, l.texto, size, l.peso ?? 900, color, 0, l.transform, espGlobal),
          gap: idx === 0 ? (spec.etiqueta ? base * 0.14 * factor : 0) : 0,
        });
      });
      if (spec.apoyo) {
        const asize = base * 0.26 * factor;
        const lineas = envolver(ctx, spec.apoyo, asize, 400, espGlobal * 0.4, ancho);
        lineas.forEach((t, idx) => {
          f.push({
            p: pieza(ctx, t, asize, 400, col.muted, 0, 'none', espGlobal * 0.4),
            gap: idx === 0 ? base * 0.3 * factor : asize * 0.24,
          });
        });
      }
      filas = f;
      alto = altoFilas(f, inter);
      const anchoMax = Math.max(1, ...f.map((x) => x.p.w));
      if (anchoMax <= ancho && alto <= altoMax) break;
      factor *= 0.92;
    }

    const bandaAlto = Math.round(alto + padV * 2);
    const top = H - bandaAlto;
    ctx.fillStyle = col.superficie;
    ctx.fillRect(0, top, W, bandaAlto);

    dibujarFilas(ctx, filas, padH, ancho, top + padV, inter, spec.alineacion);

    if (logo) {
      const ly = top + (bandaAlto - logoAlto) / 2;
      const lx = W - padH - logoAncho;
      ctx.drawImage(logo, lx, ly, logoAncho, logoAlto);
    }
  }

  if (logo && estructura === 'panel') {
    const lh = 46;
    const lw = Math.min(lh * logoRatio, 140);
    ctx.drawImage(logo, W - panelW + 36, H - 64 - lh, lw, lh);
  }

  if (logo && spec.logo === 'esquina' && estructura !== 'panel') {
    const lh = 56;
    const lw = Math.min(lh * logoRatio, 160);
    ctx.drawImage(logo, W - 56 - lw, 56, lw, lh);
  }

  return canvas.toBuffer('image/png');
}
