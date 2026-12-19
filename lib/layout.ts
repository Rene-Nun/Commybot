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
  color?: string;
  angulo?: number;
  curva?: number;
  dx?: number;
  dy?: number;
  ancla?: 'abajo_izquierda';
};

export type Layout = {
  id: string;
  ejemplos?: Record<string, string>;
  nombre: string;
  lienzo: { ancho: number; alto: number };
  margen: number;
  zonas: {
    textos: Record<string, ZonaTexto>;
    producto: ZonaCaja;
    marco: { margen: number; grosor: number; radio: number; color?: string };
    logo: ZonaCaja;
  };
};

export const EXPECTATIVA: Layout = {
  id: 'expectativa',
  nombre: 'Expectativa y realidad',
  ejemplos: { frase_inicial: 'Lo que vi…', remate: 'Lo que tomé', descripcion: 'Enchiladas Suizas 3 pzas.' },
  lienzo: { ancho: 1080, alto: 1350 },
  margen: 4,
  zonas: {
    textos: {
      frase_inicial: { x: 10, y: 5.5, w: 60, rol: 'secundaria', tamano: 6, min: 3.5, alineacion: 'izq', peso: 600, color: '#FFFFFF' },
      remate: { x: 22.5, y: 20, w: 55, rol: 'dominante', tamano: 6.8, min: 4, alineacion: 'centro', peso: 600, color: '#FFFFFF' },
      descripcion: { ancla: 'abajo_izquierda', angulo: 30, curva: -16, dx: -2, dy: -5, w: 17, rol: 'apoyo', tamano: 2.9, min: 2, alineacion: 'izq', peso: 500, color: '#FFFFFF' },
    },
    producto: { x: 31.5, y: 30, w: 40, h: 43 },
    marco: { margen: 1.6, grosor: 0.7, radio: 4, color: '#FFFFFF' },
    logo: { x: 39.4, y: 82.5, w: 24, h: 11 },
  },
};

export const LAYOUTS: Record<string, Layout> = { expectativa: EXPECTATIVA };

const PESOS = [400, 500, 600, 700, 800, 900];
let fuentes: Record<number, string> | null = null;

async function cargarFuentes(): Promise<Record<number, string>> {
  if (fuentes) return fuentes;
  const map: Record<number, string> = {};
  await Promise.all(
    PESOS.map(async (peso) => {
      const url = 'https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-' + peso + '-normal.woff';
      try {
        const res = await fetch(url);
        if (!res.ok) { map[peso] = 'sans-serif'; return; }
        const alias = 'lx' + peso;
        const ok = GlobalFonts.register(Buffer.from(await res.arrayBuffer()), alias);
        map[peso] = ok ? alias : 'sans-serif';
      } catch {
        map[peso] = 'sans-serif';
      }
    })
  );
  fuentes = map;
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

export type Medida = {
  id: string;
  rol: string;
  px: number;
  px_original: number;
  lineas: number;
  caja: { x: number; y: number; w: number; h: number };
  contraste: number;
};

export type Reporte = {
  layout: string;
  lienzo: { ancho: number; alto: number };
  textos: Medida[];
  marco: { x: number; y: number; w: number; h: number };
  logo: { x: number; y: number; w: number; h: number; presente: boolean };
  fallos: string[];
  ok: boolean;
};

export async function renderLayout(input: {
  layout: Layout;
  foto: string;
  logo?: string;
  textos: Record<string, string>;
}): Promise<{ png: Buffer; reporte: Reporte }> {
  const L = input.layout;
  const W = L.lienzo.ancho;
  const H = L.lienzo.alto;
  const fam = await cargarFuentes();

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as any;

  const img = await loadImage(aBuffer(input.foto));
  cubrir(ctx, img, W, H);

  const muestra = createCanvas(W, H);
  const mctx = muestra.getContext('2d') as any;
  mctx.drawImage(canvas as any, 0, 0);

  const lumFondo = (x: number, y: number, w: number, h: number): number => {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(W, Math.ceil(x + w));
    const y1 = Math.min(H, Math.ceil(y + h));
    if (x1 <= x0 || y1 <= y0) return 0;
    const data = mctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    const paso = 6;
    let suma = 0;
    let n = 0;
    for (let yy = 0; yy < data.height; yy += paso) {
      for (let xx = 0; xx < data.width; xx += paso) {
        const i = (yy * data.width + xx) * 4;
        suma += 0.2126 * canalLum(data.data[i]) + 0.7152 * canalLum(data.data[i + 1]) + 0.0722 * canalLum(data.data[i + 2]);
        n++;
      }
    }
    return n ? suma / n : 0;
  };

  const razon = (lumTexto: number, fondo: number): number =>
    (Math.max(lumTexto, fondo) + 0.05) / (Math.min(lumTexto, fondo) + 0.05);

  const fallos: string[] = [];

  const zP = L.zonas.producto;
  const mz = L.zonas.marco;
  const marco = {
    x: ((zP.x - mz.margen) / 100) * W,
    y: ((zP.y - mz.margen) / 100) * H,
    w: ((zP.w + 2 * mz.margen) / 100) * W,
    h: ((zP.h + 2 * mz.margen) / 100) * H,
  };

  ctx.save();
  ctx.strokeStyle = mz.color || '#FFFFFF';
  ctx.lineWidth = (mz.grosor / 100) * W;
  rectRedondo(ctx, marco.x, marco.y, marco.w, marco.h, (mz.radio / 100) * W);
  ctx.stroke();
  ctx.restore();

  const medidas: Medida[] = [];
  const cajas: { id: string; x: number; y: number; w: number; h: number }[] = [];

  for (const id of Object.keys(L.zonas.textos)) {
    const z = L.zonas.textos[id];
    const txt = (input.textos[id] || '').trim();
    if (!txt) { fallos.push('falta texto: ' + id); continue; }

    const peso = z.peso || (z.rol === 'dominante' ? 900 : z.rol === 'secundaria' ? 600 : 500);
    const ft = familia(fam, peso);
    const color = z.color || '#FFFFFF';
    const anchoZona = (z.w / 100) * W;
    const pxOriginal = (z.tamano / 100) * W;
    let px = pxOriginal;
    const pxMin = ((z.min ?? z.tamano * 0.6) / 100) * W;

    const ponerFont = () => { ctx.font = peso + ' ' + Math.round(px) + 'px "' + ft + '"'; };
    ponerFont();
    let wTxt = ctx.measureText(txt).width;
    let lineas: string[] = [txt];

    while (wTxt > anchoZona && px > pxMin) {
      px -= 1;
      ponerFont();
      wTxt = ctx.measureText(txt).width;
    }
    if (wTxt > anchoZona) {
      const palabras = txt.split(/\s+/);
      let mejor: string[] = [txt];
      let mejorMax = wTxt;
      for (let i = 1; i < palabras.length; i++) {
        const a = palabras.slice(0, i).join(' ');
        const b = palabras.slice(i).join(' ');
        ponerFont();
        const wm = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
        if (wm < mejorMax) { mejorMax = wm; mejor = [a, b]; }
      }
      lineas = mejor;
      wTxt = mejorMax;
    }

    const altoLinea = px * 1.05;
    const altoTxt = altoLinea * lineas.length;
    let caja = { x: 0, y: 0, w: wTxt, h: altoTxt };

    if (z.angulo) {
      const g = (z.angulo * Math.PI) / 180;
      const cu = Math.cos(g);
      const su = Math.sin(g);
      const ax = marco.x - (mz.grosor / 100) * W + ((z.dx ?? 0) / 100) * W;
      const ay = marco.y + marco.h + ((z.dy ?? 0) / 100) * H;
      const sx = ax - wTxt * cu;
      const sy = ay - wTxt * su;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(g);
      ponerFont();
      ctx.fillStyle = color;
      ctx.textBaseline = 'alphabetic';

      if (z.curva) {
        const signo = z.curva >= 0 ? 1 : -1;
        const total = (Math.abs(z.curva) * Math.PI) / 180;
        for (let li = 0; li < lineas.length; li++) {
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
        for (let i = 0; i < lineas.length; i++) ctx.fillText(lineas[i], 0, i * altoLinea);
      }
      ctx.restore();
      caja = { x: sx, y: Math.min(sy, sy + wTxt * su) - px * 0.2, w: wTxt * cu + px * Math.abs(su) + 4, h: wTxt * su + altoTxt + px * 0.2 };
    } else {
      const x0 = ((z.x ?? 0) / 100) * W;
      const y0 = ((z.y ?? 0) / 100) * H;
      let x = x0;
      if (z.alineacion === 'centro') x = x0 + (anchoZona - wTxt) / 2;
      else if (z.alineacion === 'der') x = x0 + anchoZona - wTxt;
      ponerFont();
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < lineas.length; i++) ctx.fillText(lineas[i], x, y0 + px * 0.85 + i * altoLinea);
      caja = { x, y: y0, w: wTxt, h: altoTxt };
    }

    const lt = luminancia(color);
    const contraste = razon(lt, lumFondo(caja.x, caja.y, caja.w, caja.h));
    if (contraste < 4.5) fallos.push('contraste ' + id + ': ' + contraste.toFixed(2));

    medidas.push({ id, rol: z.rol, px: Math.round(px), px_original: Math.round(pxOriginal), lineas: lineas.length, caja, contraste: Math.round(contraste * 100) / 100 });
    cajas.push({ id, ...caja });
  }

  let logo = { x: 0, y: 0, w: 0, h: 0, presente: false };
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
      const y = by + (bh - h) / 2;
      ctx.drawImage(lg, x, y, w, h);
      logo = { x, y, w, h, presente: true };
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
      lienzo: { ancho: W, alto: H },
      textos: medidas,
      marco: { x: Math.round(marco.x), y: Math.round(marco.y), w: Math.round(marco.w), h: Math.round(marco.h) },
      logo,
      fallos,
      ok: fallos.length === 0,
    },
  };
}
