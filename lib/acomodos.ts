import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Layout, ZonaCaja } from './layout';

export type Acomodo = { id: string; nombre: string; seguridad: boolean; layout: Layout };
export type CeldaMapa = { x: number; y: number; w: number; h: number; detalle: number; contraste: number; silencio: number };
export type MapaZonas = {
  cols: number;
  rows: number;
  celdas: CeldaMapa[];
  cajaAprox: [number, number, number, number] | null;
  cajaOrigen: 'mapa_detalle';
};

function clonar(L: Layout): Layout {
  return JSON.parse(JSON.stringify(L)) as Layout;
}

function acotar(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function ponerTexto(L: Layout, id: string, patch: Record<string, any>): void {
  const z: any = (L.zonas.textos as any)[id];
  if (!z) return;
  for (const k of Object.keys(patch)) {
    if (patch[k] === undefined) delete z[k];
    else z[k] = patch[k];
  }
}

function textosSeguros(L: Layout): void {
  for (const id of Object.keys(L.zonas.textos)) {
    const z: any = (L.zonas.textos as any)[id];
    z.color = 'claro';
    delete z.colores_linea;
    delete z.color_fijo;
  }
}

// 4 o 5 acomodos por layout, incluida la variante de seguridad. Se construyen sobre copias:
// las especificaciones base de los layouts no se modifican.
export function acomodosDe(L: Layout): Acomodo[] {
  const ops: Acomodo[] = [];
  const add = (id: string, nombre: string, layout: Layout, seguridad = false) => {
    ops.push({ id, nombre, seguridad, layout });
  };

  add('base', 'Base del layout', clonar(L));

  if (L.id === 'expectativa') {
    let v = clonar(L);
    v.zonas.logo = { ...v.zonas.logo, x: 72, y: 4.5 };
    add('logo_superior_derecha', 'Logo arriba a la derecha', v);

    v = clonar(L);
    ponerTexto(v, 'descripcion', { ancla: 'abajo_derecha', angulo: -30, curva: 16, dx: 2, dy: -5 });
    add('descripcion_derecha', 'Descripción a la derecha', v);

    v = clonar(L);
    ponerTexto(v, 'frase_inicial', { x: 10, y: 64, w: 60 });
    ponerTexto(v, 'remate', { x: 22.5, y: 74.5, w: 55 });
    ponerTexto(v, 'descripcion', {
      x: 10,
      y: 4,
      w: 35,
      h: 9,
      alineacion: 'izq',
      ancla: undefined,
      angulo: undefined,
      curva: undefined,
      dx: undefined,
      dy: undefined,
    });
    v.zonas.logo = { ...v.zonas.logo, x: 72, y: 4.5 };
    add('texto_inferior', 'Texto abajo y descripción arriba', v);

    v = clonar(L);
    textosSeguros(v);
    ponerTexto(v, 'remate', { y: 15.8 });
    ponerTexto(v, 'descripcion', {
      x: 8,
      y: 27.4,
      w: 55,
      h: 6,
      tamano: 2.4,
      alineacion: 'izq',
      ancla: undefined,
      angulo: undefined,
      curva: undefined,
      dx: undefined,
      dy: undefined,
    });
    v.zonas.logo = { ...v.zonas.logo, x: 39.4, y: 84, w: 24, h: 11 };
    v.seguridad = { franjas: [{ y0: 0, y1: 42 }, { y0: 80, y1: 100 }] };
    add('seguridad', 'Seguridad con franja de marca', v, true);
  } else if (L.id === 'celebracion_02') {
    let v = clonar(L);
    v.zonas.logo = { ...v.zonas.logo, x: 57.3 };
    ponerTexto(v, 'frase_gancho', { x: 16.7 });
    add('espejo_logo_titular', 'Logo a la derecha y titular a la izquierda', v);

    v = clonar(L);
    ponerTexto(v, 'descripcion', { ancla: 'abajo_izquierda', angulo: 30, dx: 15, dy: -10.5 });
    add('descripcion_izquierda', 'Descripción abajo a la izquierda', v);

    v = clonar(L);
    ponerTexto(v, 'descripcion', {
      x: 8,
      y: 80,
      w: 45,
      h: 8,
      alineacion: 'izq',
      ancla: undefined,
      angulo: undefined,
      curva: undefined,
      dx: undefined,
      dy: undefined,
    });
    add('descripcion_inferior', 'Descripción en franja inferior', v);

    v = clonar(L);
    textosSeguros(v);
    ponerTexto(v, 'descripcion', {
      x: 8,
      y: 81,
      w: 45,
      h: 8,
      alineacion: 'izq',
      ancla: undefined,
      angulo: undefined,
      curva: undefined,
      dx: undefined,
      dy: undefined,
    });
    v.seguridad = { franjas: [{ y0: 0, y1: 42 }, { y0: 78, y1: 100 }] };
    add('seguridad', 'Seguridad con franja de marca', v, true);
  } else if (L.id === 'aroma_03') {
    let v = clonar(L);
    ponerTexto(v, 'descripcion', { x: 62.6 });
    v.zonas.logo = { ...v.zonas.logo, x: 4.3 };
    add('espejo_descripcion_logo', 'Descripción a la derecha y logo a la izquierda', v);

    v = clonar(L);
    ponerTexto(v, 'descripcion', { x: 62.6 });
    add('descripcion_derecha', 'Descripción a la derecha', v);

    v = clonar(L);
    ponerTexto(v, 'descripcion', { x: 12.5, y: 24, w: 30, h: 7 });
    add('descripcion_superior', 'Descripción en banda superior', v);

    v = clonar(L);
    textosSeguros(v);
    v.seguridad = { franjas: [{ y0: 0, y1: 30 }, { y0: 78, y1: 100 }] };
    add('seguridad', 'Seguridad con franja de marca', v, true);
  } else {
    let v = clonar(L);
    v.zonas.logo = { ...v.zonas.logo, x: acotar(100 - v.zonas.logo.x - v.zonas.logo.w, 4, 96 - v.zonas.logo.w) };
    add('logo_espejo', 'Logo al lado opuesto', v);

    v = clonar(L);
    const d: any = (v.zonas.textos as any).descripcion;
    if (d) {
      if (d.ancla) {
        d.ancla = d.ancla === 'abajo_derecha' ? 'abajo_izquierda' : 'abajo_derecha';
        d.angulo = -(Number(d.angulo) || 0);
        d.dx = -(Number(d.dx) || 0);
      } else {
        d.x = acotar(100 - Number(d.x || 0) - Number(d.w || 20), 4, 96 - Number(d.w || 20));
      }
    }
    add('descripcion_espejo', 'Descripción al lado opuesto', v);

    v = clonar(L);
    textosSeguros(v);
    v.seguridad = { franjas: [{ y0: 0, y1: 42 }, { y0: 78, y1: 100 }] };
    add('seguridad', 'Seguridad con franja de marca', v, true);
  }

  return ops;
}

function rgbLineal(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function razon(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export async function mapaDeImagen(dataUrl: string, aspectW?: number, aspectH?: number): Promise<MapaZonas> {
  const vacio: MapaZonas = { cols: 0, rows: 0, celdas: [], cajaAprox: null, cajaOrigen: 'mapa_detalle' };
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const mw = 120;
    const relAspecto = aspectW && aspectH && aspectW > 0 && aspectH > 0 ? aspectW / aspectH : img.width / img.height;
    const mh = Math.max(48, Math.round(mw / relAspecto));
    const c = createCanvas(mw, mh);
    const ctx = c.getContext('2d') as any;
    if (!ctx) return vacio;
    const ks = Math.max(mw / img.width, mh / img.height);
    const dw = img.width * ks;
    const dh = img.height * ks;
    ctx.drawImage(img, (mw - dw) / 2, (mh - dh) / 2, dw, dh);
    const data = ctx.getImageData(0, 0, mw, mh).data as Uint8ClampedArray;
    const n = mw * mh;
    const gray = new Float32Array(n);
    const rel = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      gray[p] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      rel[p] = 0.2126 * rgbLineal(r) + 0.7152 * rgbLineal(g) + 0.0722 * rgbLineal(b);
    }
    const grad = new Float32Array(n);
    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const xm = Math.max(0, x - 1), xp = Math.min(mw - 1, x + 1);
        const ym = Math.max(0, y - 1), yp = Math.min(mh - 1, y + 1);
        grad[y * mw + x] =
          (Math.abs(gray[y * mw + xp] - gray[y * mw + xm]) +
            Math.abs(gray[yp * mw + x] - gray[ym * mw + x])) / 2;
      }
    }
    const cols = 12;
    const rows = Math.max(6, Math.round((cols * mh) / mw));
    const celdas: CeldaMapa[] = [];
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const x0 = Math.floor((gx * mw) / cols);
        const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * mw) / cols));
        const y0 = Math.floor((gy * mh) / rows);
        const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * mh) / rows));
        const lums: number[] = [];
        let sg = 0;
        let sg2 = 0;
        let sgrad = 0;
        let cnt = 0;
        for (let y = y0; y < Math.min(mh, y1); y++) {
          for (let x = x0; x < Math.min(mw, x1); x++) {
            const p = y * mw + x;
            const gr = gray[p];
            sg += gr;
            sg2 += gr * gr;
            sgrad += grad[p];
            lums.push(rel[p]);
            cnt++;
          }
        }
        if (!cnt) continue;
        const media = sg / cnt;
        const varianza = Math.max(0, sg2 / cnt - media * media);
        const std = Math.sqrt(varianza);
        const gradMedio = sgrad / cnt;
        const detalle = acotar(std * 4.5 + gradMedio * 5.5, 0, 1);
        lums.sort((a, b) => a - b);
        const p10 = lums[Math.floor(lums.length * 0.1)] ?? 0;
        const p90 = lums[Math.min(lums.length - 1, Math.floor(lums.length * 0.9))] ?? 0;
        const cClaro = razon(1, p90);
        const cOscuro = razon(0.006, p10);
        const contraste = Math.max(cClaro, cOscuro);
        const silencio = acotar((1 - detalle) * 0.7 + Math.min(1, contraste / 4.5) * 0.3, 0, 1);
        celdas.push({
          x: (gx * 100) / cols,
          y: (gy * 100) / rows,
          w: 100 / cols,
          h: 100 / rows,
          detalle: Math.round(detalle * 1000) / 1000,
          contraste: Math.round(contraste * 100) / 100,
          silencio: Math.round(silencio * 1000) / 1000,
        });
      }
    }

    // Caja aproximada del producto: nucleo denso del mapa de detalle. Se busca la zona con
    // mas detalle local (con leve preferencia central), se toman las celdas de detalle alto
    // cercanas a ese nucleo y se recorta la cola de masa. Es solo una referencia gruesa para
    // evitar choques; no es contorno ni se resta contra otra imagen.
    const orden = celdas.map((cc) => cc.detalle).sort((a, b) => a - b);
    const q80 = orden[Math.floor(orden.length * 0.8)] ?? 0.35;
    const umbral = Math.max(0.35, q80);
    let peak = -1;
    let peakScore = -1;
    for (let p = 0; p < celdas.length; p++) {
      const x = p % cols;
      const y = (p / cols) | 0;
      let suma = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) suma += celdas[ny * cols + nx].detalle;
        }
      }
      const cx = (x + 0.5) / cols - 0.5;
      const cy = (y + 0.5) / rows - 0.5;
      const centro = 1 - 0.3 * Math.min(1, Math.sqrt(cx * cx + cy * cy) / 0.707);
      const score = suma * centro;
      if (score > peakScore) {
        peakScore = score;
        peak = p;
      }
    }
    let cajaAprox: [number, number, number, number] | null = null;
    if (peak >= 0) {
      const px = peak % cols;
      const py = (peak / cols) | 0;
      const radio = 4;
      let elegidas: number[] = [];
      for (let y = Math.max(0, py - radio); y <= Math.min(rows - 1, py + radio); y++) {
        for (let x = Math.max(0, px - radio); x <= Math.min(cols - 1, px + radio); x++) {
          const p = y * cols + x;
          if (celdas[p].detalle >= umbral) elegidas.push(p);
        }
      }
      if (!elegidas.length) {
        for (let y = Math.max(0, py - 2); y <= Math.min(rows - 1, py + 2); y++) {
          for (let x = Math.max(0, px - 2); x <= Math.min(cols - 1, px + 2); x++) {
            elegidas.push(y * cols + x);
          }
        }
      }
      const xb = new Array(cols).fill(0);
      const yb = new Array(rows).fill(0);
      let total = 0;
      for (const p of elegidas) {
        const w = Math.max(0.001, celdas[p].detalle);
        xb[p % cols] += w;
        yb[(p / cols) | 0] += w;
        total += w;
      }
      const rango = (buckets: number[], corte: number): [number, number] => {
        let acc = 0;
        let lo = 0;
        for (let i = 0; i < buckets.length; i++) {
          acc += buckets[i];
          if (acc >= total * corte) { lo = i; break; }
        }
        acc = 0;
        let hi = buckets.length - 1;
        for (let i = buckets.length - 1; i >= 0; i--) {
          acc += buckets[i];
          if (acc >= total * corte) { hi = i; break; }
        }
        return [Math.min(lo, hi), Math.max(lo, hi)];
      };
      const [x0, x1] = rango(xb, 0.08);
      const [y0, y1] = rango(yb, 0.08);
      cajaAprox = [
        Math.round(((x0 * 100) / cols) * 10) / 10,
        Math.round(((y0 * 100) / rows) * 10) / 10,
        Math.round((((x1 - x0 + 1) * 100) / cols) * 10) / 10,
        Math.round((((y1 - y0 + 1) * 100) / rows) * 10) / 10,
      ];
    }
    return { cols, rows, celdas, cajaAprox, cajaOrigen: 'mapa_detalle' };
  } catch {
    return vacio;
  }
}

export function evaluarAcomodo(
  mapa: MapaZonas,
  zonas: ZonaCaja[],
  seguridad: boolean
): { puntaje: number; colision: number; detalle: number; silencio: number } {
  if (!zonas.length || !mapa.celdas.length) return { puntaje: seguridad ? 60 : 50, colision: 0, detalle: 0.5, silencio: 0.5 };
  let peso = 0;
  let colP = 0;
  let detP = 0;
  let silP = 0;
  const caja = mapa.cajaAprox;
  for (const z of zonas) {
    const w = Math.max(0.1, z.w);
    const h = Math.max(0.1, z.h);
    const area = w * h;
    if (area <= 0) continue;
    peso += area;
    if (caja) {
      const ox = Math.max(0, Math.min(z.x + w, caja[0] + caja[2]) - Math.max(z.x, caja[0]));
      const oy = Math.max(0, Math.min(z.y + h, caja[1] + caja[3]) - Math.max(z.y, caja[1]));
      colP += ox * oy;
    }
    let wc = 0;
    let dc = 0;
    let sc = 0;
    for (const cel of mapa.celdas) {
      const ox = Math.max(0, Math.min(z.x + w, cel.x + cel.w) - Math.max(z.x, cel.x));
      const oy = Math.max(0, Math.min(z.y + h, cel.y + cel.h) - Math.max(z.y, cel.y));
      const oa = ox * oy;
      if (oa > 0) {
        wc += oa;
        dc += oa * cel.detalle;
        sc += oa * cel.silencio;
      }
    }
    if (wc > 0) {
      detP += area * (dc / wc);
      silP += area * (sc / wc);
    }
  }
  if (!peso) return { puntaje: 0, colision: 0, detalle: 1, silencio: 0 };
  const colision = colP / peso;
  const detalle = detP / peso;
  const silencio = silP / peso;
  const puntaje = 100 - 70 * colision - 55 * detalle - 15 * (1 - silencio);
  return {
    puntaje: Math.round(puntaje * 100) / 100,
    colision: Math.round(colision * 1000) / 1000,
    detalle: Math.round(detalle * 1000) / 1000,
    silencio: Math.round(silencio * 1000) / 1000,
  };
}

export async function overlayMapa(foto: string, mapa: MapaZonas, zonas: ZonaCaja[] = [], aspectW?: number, aspectH?: number): Promise<string> {
  try {
    const b64 = foto.includes(';base64,') ? foto.split(';base64,')[1] : foto;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const relAspecto = aspectW && aspectH && aspectW > 0 && aspectH > 0 ? aspectW / aspectH : img.width / img.height;
    const W = 720;
    const H = Math.max(1, Math.round(W / relAspecto));
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d') as any;
    if (!ctx) return foto;
    const ks = Math.max(W / img.width, H / img.height);
    const dw = img.width * ks;
    const dh = img.height * ks;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    for (const cel of mapa.celdas) {
      const x = (cel.x / 100) * W;
      const y = (cel.y / 100) * H;
      const w = (cel.w / 100) * W;
      const h = (cel.h / 100) * H;
      if (cel.detalle > 0.5) {
        ctx.fillStyle = 'rgba(255,60,50,' + (0.12 + 0.28 * cel.detalle).toFixed(3) + ')';
      } else {
        ctx.fillStyle = 'rgba(40,200,120,' + (0.05 + 0.18 * cel.silencio).toFixed(3) + ')';
      }
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    }
    if (mapa.cajaAprox) {
      const b = mapa.cajaAprox;
      const x = (b[0] / 100) * W, y = (b[1] / 100) * H, w = (b[2] / 100) * W, h = (b[3] / 100) * H;
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#00E5FF';
      ctx.strokeRect(x, y, w, h);
    }
    for (const z of zonas) {
      const x = (z.x / 100) * W, y = (z.y / 100) * H, w = (z.w / 100) * W, h = (z.h / 100) * H;
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFE000';
      ctx.strokeRect(x, y, w, h);
    }
    const texto = 'verde: zona tranquila   rojo: detalle alto   cian: caja producto   amarillo: textos/logo';
    ctx.font = '600 14px sans-serif';
    ctx.textBaseline = 'bottom';
    const tw = ctx.measureText(texto).width;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(8, H - 32, Math.min(W - 16, tw + 16), 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(texto, 16, H - 14);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 82).toString('base64');
  } catch {
    return foto;
  }
}
