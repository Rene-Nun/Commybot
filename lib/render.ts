import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import type { Especificacion, LineaTitular } from './diseno';
import { ESCALA_TIPO, REM } from './diseno';

const W = 1024;
const H = 1024;
const INK = '#0C0E11';
const PAPER = '#F6F3EC';

export type ZonaCaja = { x: number; y: number; w: number; h: number };

function dataUrlABuffer(dataUrl: string): Buffer {
  const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
  return Buffer.from(b64, 'base64');
}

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

function medir(ctx: any, texto: string, esp: number): number {
  const base = ctx.measureText(texto).width;
  return esp ? base + esp * Math.max(0, texto.length - 1) : base;
}

function trazar(ctx: any, texto: string, x: number, y: number, esp: number) {
  if (!esp) {
    ctx.fillText(texto, x, y);
    return;
  }
  let cursor = x;
  for (const ch of Array.from(texto)) {
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + esp;
  }
}

type Pieza = { texto: string; size: number; peso: number; fam: string; color: string; esp: number; w: number; lead: number };
type Fila = { p: Pieza; gap: number };
type Paleta = { superficie: string; texto: string; muted: string; acento: string };

function paleta(spec: Especificacion, acento: string): Paleta {
  const oscuro = spec.color_base === 'oscuro';
  return {
    superficie: oscuro ? INK : PAPER,
    texto: oscuro ? '#F7F4EE' : INK,
    muted: oscuro ? 'rgba(247,244,238,0.72)' : 'rgba(12,14,17,0.66)',
    acento,
  };
}

function pieza(
  ctx: any,
  texto: string,
  size: number,
  peso: number,
  track: number,
  lead: number,
  color: string
): Pieza {
  const fam = familia(peso);
  const esp = size * track;
  ctx.font = peso + ' ' + Math.round(size) + 'px "' + fam + '"';
  return { texto, size, peso, fam, color, esp, w: medir(ctx, texto, esp), lead };
}

function altoFilas(filas: Fila[]): number {
  let h = 0;
  for (const f of filas) h += f.gap + f.p.size * f.p.lead;
  return h;
}

function dibujarFilas(ctx: any, filas: Fila[], x0: number, ancho: number, y0: number, alineacion: string) {
  let y = y0;
  for (const f of filas) {
    y += f.gap;
    const x =
      alineacion === 'centro' ? x0 + (ancho - f.p.w) / 2 : alineacion === 'der' ? x0 + ancho - f.p.w : x0;
    ctx.font = f.p.peso + ' ' + Math.round(f.p.size) + 'px "' + f.p.fam + '"';
    ctx.fillStyle = f.p.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    trazar(ctx, f.p.texto, x, y + f.p.size * 0.8, f.p.esp);
    y += f.p.size * f.p.lead;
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
  const base = ESCALA_TIPO[spec.escala] || 96;
  const colorDe = (c?: string) => (c === 'acento' ? col.acento : c || col.texto);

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

  const panelW = Math.round(W * 0.38);
  const areaFoto =
    spec.estructura === 'panel' ? { x: 0, y: 0, w: W - panelW, h: H } : { x: 0, y: 0, w: W, h: H };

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

  const armar = (factor: number): Fila[] => {
    const f: Fila[] = [];
    if (spec.etiqueta) {
      f.push({
        p: pieza(ctx, spec.etiqueta, base * REM.etiqueta.rel * factor, REM.etiqueta.peso, REM.etiqueta.track, REM.etiqueta.lead, col.acento),
        gap: 0,
      });
    }
    spec.titular.forEach((l: LineaTitular, idx) => {
      const rem = l.rol === 'principal' ? REM.principal : REM.secundaria;
      f.push({
        p: pieza(ctx, l.texto, base * rem.rel * factor, rem.peso, rem.track, rem.lead, colorDe(l.color)),
        gap: idx === 0 ? (spec.etiqueta ? base * 0.18 * factor : 0) : 0,
      });
    });
    if (spec.apoyo) {
      f.push({
        p: pieza(ctx, spec.apoyo, base * REM.apoyo.rel * factor, REM.apoyo.peso, REM.apoyo.track, REM.apoyo.lead, col.muted),
        gap: base * 0.34 * factor,
      });
    }
    return f;
  };

  const ajustar = (ancho: number, altoMax: number) => {
    let factor = 2.4;
    let filas = armar(factor);
    let guardia = 0;
    while (
      (Math.max(1, ...filas.map((x) => x.p.w)) > ancho || altoFilas(filas) > altoMax) &&
      guardia++ < 40
    ) {
      factor *= 0.92;
      filas = armar(factor);
    }
    return { filas, alto: altoFilas(filas), factor };
  };

  if (spec.estructura === 'panel') {
    ctx.fillStyle = col.superficie;
    ctx.fillRect(W - panelW, 0, panelW, H);

    const padX = 40;
    const padY = 68;
    const ancho = panelW - padX * 2;
    const altoMax = H - padY * 2;

    const plan = ajustar(ancho, altoMax);
    const y0 = padY + Math.max(0, (altoMax - plan.alto) / 2);
    dibujarFilas(ctx, plan.filas, W - panelW + padX, ancho, y0, spec.alineacion);

    if (logo) {
      const lh = 44;
      const lw = Math.min(lh * logoRatio, 132);
      ctx.drawImage(logo, W - panelW + padX, H - padY - lh, lw, lh);
    }
  } else {
    const padH = 60;
    const padV = 52;

    const plan = ajustar(W - padH * 2, H * 0.54);
    const bandaAlto = Math.round(plan.alto + padV * 2);
    const top = H - bandaAlto;

    ctx.fillStyle = col.superficie;
    ctx.fillRect(0, top, W, bandaAlto);
    dibujarFilas(ctx, plan.filas, padH, W - padH * 2, top + padV, spec.alineacion);

    if (logo) {
      const lh = 44;
      const lw = Math.min(lh * logoRatio, 132);
      ctx.drawImage(logo, W - padH - lw, top + padV + 4, lw, lh);
    }
  }

  return canvas.toBuffer('image/png');
}
