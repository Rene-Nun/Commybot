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

type Palabra = { txt: string; size: number; peso: number; color: string; fuente: string; espaciado: number; ancho: number };
type Unidad = { palabras: Palabra[]; ancho: number };
type Linea = { unidades: Unidad[]; ancho: number };

function transformar(t: string, tr: string | undefined): string {
  if (tr === 'upper') return t.toUpperCase();
  if (tr === 'lower') return t.toLowerCase();
  return t;
}

// Cada segmento es una unidad: no se parte a la mitad si cabe entero.
function construirUnidades(ctx: any, segs: Segmento[], base: number, acento: string, neutro: string, familia: string, espGlobal: number, factor: number): Unidad[] {
  const out: Unidad[] = [];
  for (const seg of segs) {
    const size = base * (seg.escala ?? 1) * factor;
    const peso = seg.peso ?? 800;
    const fuente = seg.fuente || familia;
    const esp = (seg.espaciado ?? 0) + espGlobal;
    const color = resolverColor(seg.color, acento, neutro);
    const texto = transformar(String(seg.texto || ''), seg.transform);
    ctx.font = peso + ' ' + Math.round(size) + 'px "' + fuente + '"';
    const palabras: Palabra[] = [];
    let ancho = 0;
    texto.split(/\s+/).filter(Boolean).forEach((w, i) => {
      const a = medirTexto(ctx, w, esp);
      palabras.push({ txt: w, size, peso, color, fuente, espaciado: esp, ancho: a });
      ancho += a + (i > 0 ? size * 0.26 : 0);
    });
    if (palabras.length) out.push({ palabras, ancho });
  }
  return out;
}

function partirLineas(unidades: Unidad[], anchoMax: number): Linea[] {
  const lineas: Linea[] = [];
  let actual: Unidad[] = [];
  let ancho = 0;
  const cerrar = () => {
    if (actual.length) lineas.push({ unidades: actual, ancho });
    actual = [];
    ancho = 0;
  };
  for (const u of unidades) {
    const espacio = actual.length ? actual[actual.length - 1].palabras[0].size * 0.26 : 0;
    if (u.ancho <= anchoMax && (!actual.length || ancho + espacio + u.ancho <= anchoMax)) {
      ancho = ancho + espacio + u.ancho;
      actual.push(u);
      continue;
    }
    // la unidad no cabe: si hay algo en la línea, se cierra y se reintenta
    if (actual.length) {
      cerrar();
      if (u.ancho <= anchoMax) {
        actual.push(u);
        ancho = u.ancho;
        continue;
      }
    }
    // unidad más ancha que el lienzo: se parte por palabras
    let parcial: Palabra[] = [];
    let anchoParcial = 0;
    for (const p of u.palabras) {
      const sep = parcial.length ? p.size * 0.26 : 0;
      if (parcial.length && anchoParcial + sep + p.ancho > anchoMax) {
        lineas.push({ unidades: [{ palabras: parcial, ancho: anchoParcial }], ancho: anchoParcial });
        parcial = [p];
        anchoParcial = p.ancho;
      } else {
        anchoParcial += sep + p.ancho;
        parcial.push(p);
      }
    }
    if (parcial.length) {
      actual = [{ palabras: parcial, ancho: anchoParcial }];
      ancho = anchoParcial;
    }
  }
  cerrar();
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
  const inter = spec.interlineado && spec.interlineado >= 1 ? spec.interlineado : 1.12;
  const espGlobal = spec.espaciado_letras || 0;
  const arriba = String(spec.posicion || '').startsWith('superior');
  const altoMax = ALTO * (spec.escala === 'dominante' ? 0.54 : spec.escala === 'discreto' ? 0.3 : 0.42);

  let lineas: Linea[] = [];
  let principal = 0;
  let leading = 0;
  let altoTotal = 0;
  let factor = 1;

  for (let intento = 0; intento < 24; intento++) {
    const unidades = construirUnidades(ctx, spec.titular, base, acento, neutro, familia, espGlobal, factor);
    lineas = partirLineas(unidades, anchoMax);
    principal = Math.max(1, ...lineas.map((l) => Math.max(...l.unidades.map((u) => Math.max(...u.palabras.map((p) => p.size))))));
    leading = principal * inter;
    altoTotal = lineas.length * leading;
    const anchoReal = Math.max(1, ...lineas.map((l) => l.ancho));
    if (altoTotal <= altoMax && anchoReal <= anchoMax) break;
    factor *= 0.92;
  }

  const yTop = arriba ? PAD : ALTO - PAD - altoTotal + leading * 0.78;

  ctx.save();
  const rot = Number(spec.rotacion) || 0;
  if (rot) {
    const cx = ANCHO / 2;
    const cy = yTop + (altoTotal - leading) / 2;
    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  let y = yTop;
  for (const linea of lineas) {
    let x = PAD;
    if (spec.alineacion === 'der') x = ANCHO - PAD - linea.ancho;
    else if (spec.alineacion === 'centro') x = (ANCHO - linea.ancho) / 2;

    if (spec.tratamiento === 'caja' || spec.tratamiento === 'highlight') {
      ctx.fillStyle = spec.tratamiento === 'caja' ? acento : 'rgba(0,0,0,0.55)';
      const extra = principal * 0.2;
      ctx.fillRect(x - extra, y - principal * 0.8 - extra * 0.6, linea.ancho + extra * 2, principal * 1.0 + extra * 1.2);
    }
    if (spec.tratamiento === 'barra') {
      ctx.fillStyle = acento;
      ctx.fillRect(x, y - principal * 0.78, Math.max(8, principal * 0.075), principal * 0.78);
      x += principal * 0.3;
    }

    let cursor = x;
    for (const u of linea.unidades) {
      for (let i = 0; i < u.palabras.length; i++) {
        const p = u.palabras[i];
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