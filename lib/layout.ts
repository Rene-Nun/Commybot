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
  color?: string;
  angulo?: number;
  curva?: number;
  dx?: number;
  dy?: number;
  ancla?: 'abajo_izquierda' | 'abajo_derecha';
  max_lineas?: number;
  max_caracteres?: number;
  opcional?: boolean;
  pide?: string;
};

export type Variante = { id: string; nombre?: string; cambios: Record<string, any> };

export type Layout = {
  id: string;
  variantes?: Variante[];
  ejemplos?: Record<string, string>;
  nombre: string;
  lienzo: { ancho: number; alto: number };
  margen: number;
  acento?: string;
  cuando?: string;
  requiere?: string[];
  contrato_foto?: { zonas_libres: ZonaCaja[]; nota?: string };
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
  requiere: ['producto'],
  zonas: {
    textos: {
      frase_inicial: { x: 10, y: 5.5, w: 60, rol: 'secundaria', tamano: 6, min: 3.5, alineacion: 'izq', peso: 600, color: '#FFFFFF', pide: 'La expectativa, en primera persona y breve; deja la idea abierta.' },
      remate: { x: 22.5, y: 20, w: 55, rol: 'dominante', tamano: 6.8, min: 4, alineacion: 'centro', peso: 600, color: '#FFFFFF', pide: 'La respuesta corta y concreta a esa expectativa; la palabra más fuerte al final.' },
      descripcion: { ancla: 'abajo_izquierda', angulo: 30, curva: -16, dx: -2, dy: -5, w: 17, rol: 'apoyo', tamano: 2.9, min: 2, alineacion: 'izq', peso: 500, color: '#FFFFFF', pide: 'Nombre del platillo o producto y porción o medida si la hay.' },
    },
    producto: { x: 31.5, y: 30, w: 40, h: 43 },
    marco: { margen: 1.6, grosor: 0.7, radio: 4, color: '#FFFFFF' },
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
  acento: '#E8B33A',
  cuando: 'Cuando la promoción es de temporada o celebración y el mensaje es emocional.',
  requiere: ['producto'],
  zonas: {
    textos: {
      frase_gancho: { x: 46.7, y: 5.2, w: 36.6, h: 20.4, rol: 'dominante', tamano: 8, min: 4, alineacion: 'centro', peso: 700, familia: 'playfair-display', color: '#FFFFFF', max_lineas: 3, max_caracteres: 36, pide: 'Frase de temporada o celebración que invite a compartir; puede ocupar hasta 3 líneas.' },
      subtitulo: { x: 12.3, y: 29.7, w: 74, h: 4.9, rol: 'secundaria', tamano: 4.6, min: 3, alineacion: 'centro', peso: 700, familia: 'playfair-display', color: 'acento', max_lineas: 1, max_caracteres: 40, pide: 'Invitación corta que nombre la marca o el lugar.' },
      descripcion: { ancla: 'abajo_derecha', angulo: -30, curva: -16, dx: 2, dy: -10.5, w: 30, rol: 'apoyo', tamano: 2.3, min: 2, alineacion: 'izq', peso: 500, familia: 'inter', color: '#FFFFFF', max_caracteres: 30, max_lineas: 1, pide: 'Nombre del producto y porción, peso o medida.' },
      legales: { x: 13, y: 91.5, w: 74, h: 4.7, rol: 'apoyo', tamano: 1.6, min: 1.3, alineacion: 'centro', peso: 400, familia: 'inter', color: '#FFFFFF', max_lineas: 2, opcional: true, pide: 'Vigencia y condiciones de la promoción; vacío si no hay datos.' },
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

export const LAYOUTS: Record<string, Layout> = {
  expectativa: EXPECTATIVA,
  celebracion_02: CELEBRACION_02,
};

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
};

export type Reporte = {
  layout: string;
  variante: string | null;
  lienzo: { ancho: number; alto: number };
  textos: Medida[];
  marco: { x: number; y: number; w: number; h: number } | null;
  logo: { x: number; y: number; w: number; h: number; presente: boolean };
  fallos: string[];
  ok: boolean;
};

export async function renderLayout(input: {
  layout: Layout;
  foto: string;
  logo?: string;
  textos: Record<string, string>;
  acento?: string;
  variante?: string;
}): Promise<{ png: Buffer; reporte: Reporte }> {
  const { layout: L, aplicada } = aplicarVariante(input.layout, input.variante);
  const W = L.lienzo.ancho;
  const H = L.lienzo.alto;
  const acento = input.acento || L.acento || '#E11D48';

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
  let marco: { x: number; y: number; w: number; h: number } | null = null;
  if (mz) {
    marco = {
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
  }

  const refBox = marco || {
    x: (zP.x / 100) * W,
    y: (zP.y / 100) * H,
    w: (zP.w / 100) * W,
    h: (zP.h / 100) * H,
  };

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

    const slug = z.familia || 'inter';
    const fm = await cargarFamilia(slug);
    const peso = z.peso || (z.rol === 'dominante' ? 900 : z.rol === 'secundaria' ? 600 : 500);
    const ft = familia(fm, peso);
    if (ft === 'sans-serif') fallos.push('fuente no disponible: ' + slug);
    const color = z.color === 'acento' ? acento : (z.color || '#FFFFFF');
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

    ponerFont();
    let wTxt = ctx.measureText(txt).width;
    let lineas: string[] = [txt];
    if (wTxt > anchoZona) {
      let hecho = false;
      for (;;) {
        const w1 = ctx.measureText(txt).width;
        if (w1 <= anchoZona) { lineas = [txt]; wTxt = w1; hecho = true; break; }
        if (maxL > 1 && palabras.length > 1) {
          const c = mejorCorte(ctx, palabras, Math.min(maxL, palabras.length));
          const wc = medir(c);
          if (wc <= anchoZona) { lineas = c; wTxt = wc; hecho = true; break; }
        }
        if (px <= pxMin) break;
        px -= 1;
        ponerFont();
      }
      if (!hecho) {
        ponerFont();
        if (maxL > 1 && palabras.length > 1) {
          lineas = mejorCorte(ctx, palabras, Math.min(maxL, palabras.length));
          wTxt = medir(lineas);
        } else {
          wTxt = ctx.measureText(txt).width;
        }
      }
    }

    const altoLinea = px * 1.05;
    const altoTxt = altoLinea * lineas.length;
    if (z.h && altoTxt > (z.h / 100) * H + 2) fallos.push('no cabe en alto: ' + id);
    let caja = { x: 0, y: 0, w: wTxt, h: altoTxt };

    if (z.angulo) {
      const g = (z.angulo * Math.PI) / 180;
      const cu = Math.cos(g);
      const su = Math.sin(g);
      const borde = mz ? (mz.grosor / 100) * W : 0;
      const dxp = ((z.dx ?? 0) / 100) * W;
      const dyp = ((z.dy ?? 0) / 100) * H;
      const ax = z.ancla === 'abajo_derecha' ? refBox.x + refBox.w + dxp : refBox.x - borde + dxp;
      const ay = refBox.y + refBox.h + dyp;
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
      const x0 = ((z.x ?? 0) / 100) * W;
      const y0 = ((z.y ?? 0) / 100) * H;
      let x = x0;
      if (z.alineacion === 'centro') x = x0 + (anchoZona - wTxt) / 2;
      else if (z.alineacion === 'der') x = x0 + anchoZona - wTxt;
      ponerFont();
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < lineas.length; i++) {
        const wl = ctx.measureText(lineas[i]).width;
        let xl = x0;
        if (z.alineacion === 'centro') xl = x0 + (anchoZona - wl) / 2;
        else if (z.alineacion === 'der') xl = x0 + anchoZona - wl;
        ctx.fillText(lineas[i], xl, y0 + px * 0.85 + i * altoLinea);
      }
      caja = { x, y: y0, w: wTxt, h: altoTxt };
    }

    const lt = luminancia(color);
    const contraste = razon(lt, lumFondo(caja.x, caja.y, caja.w, caja.h));
    if (contraste < 4.5) fallos.push('contraste ' + id + ': ' + contraste.toFixed(2));

    medidas.push({ id, rol: z.rol, px: Math.round(px), px_original: Math.round(pxOriginal), lineas: lineas.length, familia: slug, caja, contraste: Math.round(contraste * 100) / 100 });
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
      variante: aplicada,
      lienzo: { ancho: W, alto: H },
      textos: medidas,
      marco: marco ? { x: Math.round(marco.x), y: Math.round(marco.y), w: Math.round(marco.w), h: Math.round(marco.h) } : null,
      logo,
      fallos,
      ok: fallos.length === 0,
    },
  };
}
