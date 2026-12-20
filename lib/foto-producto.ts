// Foto del producto: recorte a la caja detectada, estiramiento de luz y nitidez (máscara de enfoque).
import { createCanvas, loadImage } from '@napi-rs/canvas';

export type Caja = [number, number, number, number];

export async function recortarYMejorar(dataUrl: string, caja: Caja | null): Promise<string> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    let rx = 0, ry = 0, rw = img.width, rh = img.height;
    if (caja) {
      const m = 8; // porcentaje de holgura alrededor de la caja
      const x0 = Math.max(0, (caja[0] - (caja[2] * m) / 100) / 100);
      const y0 = Math.max(0, (caja[1] - (caja[3] * m) / 100) / 100);
      const x1 = Math.min(1, (caja[0] + caja[2] + (caja[2] * m) / 100) / 100);
      const y1 = Math.min(1, (caja[1] + caja[3] + (caja[3] * m) / 100) / 100);
      rx = Math.round(x0 * img.width);
      ry = Math.round(y0 * img.height);
      rw = Math.max(8, Math.round((x1 - x0) * img.width));
      rh = Math.max(8, Math.round((y1 - y0) * img.height));
    }
    const lado = Math.max(rw, rh);
    const k = lado > 1024 ? 1024 / lado : 1;
    const w = Math.max(1, Math.round(rw * k));
    const h = Math.max(1, Math.round(rh * k));
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, rx, ry, rw, rh, 0, 0, w, h);
    mejorar(ctx, w, h);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 92).toString('base64');
  } catch {
    return dataUrl;
  }
}

function mejorar(ctx: any, w: number, h: number): void {
  let img: any;
  try { img = ctx.getImageData(0, 0, w, h); } catch { return; }
  const d = img.data as Uint8ClampedArray;
  const n = w * h;
  // 1) luz: estirar entre los percentiles 2 y 98 de la luminancia
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const l = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    hist[l]++;
  }
  let acc = 0, low = 0, high = 255;
  const p2 = n * 0.02, p98 = n * 0.98;
  for (let l = 0; l < 256; l++) {
    acc += hist[l];
    if (!low && acc >= p2) low = l;
    if (acc >= p98) { high = l; break; }
  }
  const rango = Math.max(24, high - low);
  const est = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    for (let ch = 0; ch < 3; ch++) {
      let v = ((d[i * 4 + ch] - low) * 255) / rango;
      if (v < 0) v = 0;
      if (v > 255) v = 255;
      est[i * 3 + ch] = v;
    }
  }
  // 2) nitidez: máscara de enfoque 3x3
  const k = 0.7;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      for (let ch = 0; ch < 3; ch++) {
        let suma = 0, cuenta = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            suma += est[(yy * w + xx) * 3 + ch];
            cuenta++;
          }
        }
        const suave = suma / Math.max(1, cuenta);
        let o = est[i * 3 + ch] + k * (est[i * 3 + ch] - suave);
        if (o < 0) o = 0;
        if (o > 255) o = 255;
        d[i * 4 + ch] = o;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}


// La caja del producto en coordenadas de la foto ya recortada (mismo margen de 8% que recortarYMejorar).
export function cajaEnRecorte(caja: Caja | null): Caja | null {
  if (!caja) return null;
  const m = 8;
  const x0 = Math.max(0, caja[0] - (caja[2] * m) / 100);
  const y0 = Math.max(0, caja[1] - (caja[3] * m) / 100);
  const x1 = Math.min(100, caja[0] + caja[2] + (caja[2] * m) / 100);
  const y1 = Math.min(100, caja[1] + caja[3] + (caja[3] * m) / 100);
  const rw = Math.max(0.001, x1 - x0);
  const rh = Math.max(0.001, y1 - y0);
  return [
    ((caja[0] - x0) / rw) * 100,
    ((caja[1] - y0) / rh) * 100,
    (caja[2] / rw) * 100,
    (caja[3] / rh) * 100,
  ];
}

// Recorte por contorno: quita el fondo de la foto del producto (crecimiento de region desde los
// bordes hacia adentro). Devuelve PNG con transparencia. Si el resultado es improbable (no
// encuentra producto o se come toda la foto), devuelve la foto original y ok:false.
export type ResultadoContorno = { foto: string; ok: boolean; cobertura: number; caja?: Caja; motivo?: string };

export async function recortarContorno(dataUrl: string): Promise<ResultadoContorno> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const lado = Math.max(img.width, img.height);
    const k = lado > 420 ? 420 / lado : 1;
    const w = Math.max(12, Math.round(img.width * k));
    const h = Math.max(12, Math.round(img.height * k));
    const chico = createCanvas(w, h);
    const cctx = chico.getContext('2d') as any;
    cctx.drawImage(img, 0, 0, w, h);
    const id = cctx.getImageData(0, 0, w, h);
    const d = id.data as Uint8ClampedArray;
    const n = w * h;

    // Prototipos del fondo: los colores dominantes del anillo del borde (la mesa, el mantel, la
    // pared). Se juntan los grupos que cubren el 70% de ese anillo.
    const borde = Math.max(3, Math.round(Math.min(w, h) * 0.025));
    const bins = new Map<number, { r: number; g: number; b: number; c: number }>();
    let total = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x >= borde && x < w - borde && y >= borde && y < h - borde) continue;
        const i4 = (y * w + x) * 4;
        const r = d[i4], g = d[i4 + 1], b = d[i4 + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const e = bins.get(key);
        if (e) { e.r += r; e.g += g; e.b += b; e.c += 1; } else { bins.set(key, { r, g, b, c: 1 }); }
        total++;
      }
    }
    const grupos = Array.from(bins.values()).sort((a, b2) => b2.c - a.c);
    // Cada prototipo guarda su luminancia y su croma (r-L, g-L, b-L): la luz de una mesa cambia el
    // brillo del fondo pero conserva el croma, asi el crecimiento aguanta el degradado de luz sin
    // comerse el producto, que tiene otro croma.
    const protos: { L: number; cr: number; cg: number; cb: number }[] = [];
    let acum = 0;
    for (const g of grupos) {
      const r = g.r / g.c;
      const g2 = g.g / g.c;
      const b = g.b / g.c;
      const L = 0.2126 * r + 0.7152 * g2 + 0.0722 * b;
      protos.push({ L, cr: r - L, cg: g2 - L, cb: b - L });
      acum += g.c;
      if (acum >= total * 0.7 || protos.length >= 6) break;
    }
    const TOL_L = 54;
    const TOL_C = 22;
    const esFondo = (i4: number): boolean => {
      const r = d[i4], g = d[i4 + 1], b = d[i4 + 2];
      const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const cr = r - L, cg = g - L, cb = b - L;
      for (const p of protos) {
        if (Math.abs(L - p.L) > TOL_L) continue;
        if (Math.abs(cr - p.cr) > TOL_C) continue;
        if (Math.abs(cg - p.cg) > TOL_C) continue;
        if (Math.abs(cb - p.cb) > TOL_C) continue;
        return true;
      }
      return false;
    };

    // Crecimiento desde el borde usando esos prototipos, sin arrastre por tonos vecinos: un
    // borde suave ya no deja que el fondo se coma el plato ni la comida.
    const fondo = new Uint8Array(n);
    const cola: number[] = [];
    const empujar = (p: number) => { if (!fondo[p]) { fondo[p] = 1; cola.push(p); } };
    for (let x = 0; x < w; x++) { empujar(x); empujar((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { empujar(y * w); empujar(y * w + w - 1); }
    let cabeza = 0;
    while (cabeza < cola.length) {
      const p = cola[cabeza++];
      const x = p % w;
      const y = (p / w) | 0;
      const vecinos = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of vecinos) {
        if (q < 0 || fondo[q]) continue;
        if (esFondo(q * 4)) empujar(q);
      }
    }

    const componenteMayor = (unos: Uint8Array): number[] => {
      const visto = new Uint8Array(n);
      let mayor: number[] = [];
      for (let p = 0; p < n; p++) {
        if (!unos[p] || visto[p]) continue;
        const comp: number[] = [p];
        const c2: number[] = [p];
        visto[p] = 1;
        let h2 = 0;
        while (h2 < c2.length) {
          const q = c2[h2++];
          const x = q % w;
          const y = (q / w) | 0;
          const vs = [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1];
          for (const t of vs) {
            if (t < 0 || !unos[t] || visto[t]) continue;
            visto[t] = 1;
            comp.push(t);
            c2.push(t);
          }
        }
        if (comp.length > mayor.length) mayor = comp;
      }
      return mayor;
    };

    const unos = new Uint8Array(n);
    for (let p = 0; p < n; p++) if (!fondo[p]) unos[p] = 1;
    let mejor = componenteMayor(unos);
    if (!mejor.length) return { foto: dataUrl, ok: false, cobertura: 0, motivo: 'contorno_vacio' };

    // Cierre de la mascara (dilatar y erosionar 1 px) para suavizar dientes y huecos pequenos.
    const m = new Uint8Array(n);
    for (const p of mejor) m[p] = 1;
    const dil = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!m[p]) continue;
        dil[p] = 1;
        if (x > 0) dil[p - 1] = 1;
        if (x < w - 1) dil[p + 1] = 1;
        if (y > 0) dil[p - w] = 1;
        if (y < h - 1) dil[p + w] = 1;
      }
    }
    const cerr = new Uint8Array(n);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!dil[p]) continue;
        if (x > 0 && !dil[p - 1]) continue;
        if (x < w - 1 && !dil[p + 1]) continue;
        if (y > 0 && !dil[p - w]) continue;
        if (y < h - 1 && !dil[p + w]) continue;
        cerr[p] = 1;
      }
    }
    const mejor2 = componenteMayor(cerr);
    if (mejor2.length) mejor = mejor2;

    const cobertura = mejor.length / n;
    if (cobertura < 0.04 || cobertura > 0.96) {
      return { foto: dataUrl, ok: false, cobertura: Math.round(cobertura * 1000) / 1000, motivo: 'contorno_improbable' };
    }
    let minx = w, miny = h, maxx = -1, maxy = -1;
    for (const p of mejor) {
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
    const caja: Caja = [
      Math.round((minx / w) * 1000) / 10,
      Math.round((miny / h) * 1000) / 10,
      Math.round(((maxx - minx + 1) / w) * 1000) / 10,
      Math.round(((maxy - miny + 1) / h) * 1000) / 10,
    ];

    const mascara = createCanvas(w, h);
    const mctx = mascara.getContext('2d') as any;
    const mid = mctx.createImageData(w, h);
    for (const p of mejor) mid.data[p * 4 + 3] = 255;
    mctx.putImageData(mid, 0, 0);

    const salida = createCanvas(img.width, img.height);
    const sctx = salida.getContext('2d') as any;
    sctx.drawImage(img, 0, 0, img.width, img.height);
    sctx.globalCompositeOperation = 'destination-in';
    sctx.imageSmoothingEnabled = true;
    sctx.drawImage(mascara, 0, 0, w, h, 0, 0, img.width, img.height);
    return { foto: 'data:image/png;base64,' + salida.toBuffer('image/png').toString('base64'), ok: true, cobertura: Math.round(cobertura * 1000) / 1000, caja };
  } catch (e) {
    return { foto: dataUrl, ok: false, cobertura: 0, motivo: e instanceof Error ? e.message.slice(0, 120) : 'error' };
  }
}

// Reduce y recomprime una imagen a JPEG para transportarla entre fases sin pasar el limite del cuerpo.
export async function comprimirJpeg(dataUrl: string, maxLado: number, calidad: number): Promise<string> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const k = Math.min(1, maxLado / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * k));
    const h = Math.max(1, Math.round(img.height * k));
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', calidad).toString('base64');
  } catch {
    return dataUrl;
  }
}

// Guia de composicion para el modelo de imagen: la escena de fondo con el recorte del producto
// ya colocado dentro de la zona del layout, al tamano que debe ocupar. El modelo la recibe como
// tercera imagen para conservar ese lugar y esa escala al recrear el producto.
export async function componerGuia(
  escena: string,
  producto: string,
  zona: { x: number; y: number; w: number; h: number },
  W = 1024,
  H = 1280
): Promise<string> {
  try {
    const bEsc = escena.includes(';base64,') ? escena.split(';base64,')[1] : escena;
    const bProd = producto.includes(';base64,') ? producto.split(';base64,')[1] : producto;
    const imgEsc = await loadImage(Buffer.from(bEsc, 'base64'));
    const imgProd = await loadImage(Buffer.from(bProd, 'base64'));
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d') as any;
    if (!ctx) return escena;
    const k = Math.max(W / imgEsc.width, H / imgEsc.height);
    const dw = imgEsc.width * k;
    const dh = imgEsc.height * k;
    ctx.drawImage(imgEsc, (W - dw) / 2, (H - dh) / 2, dw, dh);

    const zx = (zona.x / 100) * W;
    const zy = (zona.y / 100) * H;
    const zw = (zona.w / 100) * W;
    const zh = (zona.h / 100) * H;
    // 70% de la zona: el modelo suele agrandar el producto; con colchon queda dentro del
    // contrato y luego el motor reencuadra la toma al tamaño de la zona.
    const kp = Math.min(zw / imgProd.width, zh / imgProd.height) * 0.7;
    const pw = Math.max(1, imgProd.width * kp);
    const ph = Math.max(1, imgProd.height * kp);
    const px = zx + (zw - pw) / 2;
    const py = zy + (zh - ph) / 2;

    // El producto pegado con borde suave para que la guia se lea como una sola toma.
    const capa = createCanvas(W, H);
    const lctx = capa.getContext('2d') as any;
    lctx.drawImage(imgProd, px, py, pw, ph);
    const smw = 24;
    const smh = Math.max(1, Math.round((smw * H) / W));
    const mask = createCanvas(smw, smh);
    const mctx = mask.getContext('2d') as any;
    mctx.fillStyle = '#000';
    mctx.fillRect(0, 0, smw, smh);
    mctx.fillStyle = '#fff';
    const b = 1.2;
    mctx.fillRect(((px / W) * smw) + b, ((py / H) * smh) + b, Math.max(1, (pw / W) * smw - 2 * b), Math.max(1, (ph / H) * smh - 2 * b));
    lctx.globalCompositeOperation = 'destination-in';
    lctx.imageSmoothingEnabled = true;
    lctx.drawImage(mask, 0, 0, W, H);
    lctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(capa, 0, 0);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 88).toString('base64');
  } catch {
    return escena;
  }
}

// Reencuadra una imagen generada para que el producto medido por la vision (cajaPct) quede
// centrado y dentro de la zona del layout (zonaPct). Solo acerca (zoom >= 1): recorta y escala
// la toma; nunca inventa pixeles fuera de la imagen.
export async function encuadrarProducto(
  dataUrl: string,
  cajaPct: [number, number, number, number],
  zonaPct: { x: number; y: number; w: number; h: number },
  llenado = 0.94,
  zoomMax = 1.35
): Promise<{ foto: string; zoom: number } | null> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const W = img.width;
    const H = img.height;
    const bw = Math.max(1, (cajaPct[2] / 100) * W);
    const bh = Math.max(1, (cajaPct[3] / 100) * H);
    const bcx = (cajaPct[0] / 100) * W + bw / 2;
    const bcy = (cajaPct[1] / 100) * H + bh / 2;
    const zx = (zonaPct.x / 100) * W;
    const zy = (zonaPct.y / 100) * H;
    const zw = (zonaPct.w / 100) * W;
    const zh = (zonaPct.h / 100) * H;
    const tcx0 = zx + zw / 2;
    const tcy0 = zy + zh / 2;
    let s = Math.min((zw * llenado) / bw, (zh * llenado) / bh, zoomMax);
    if (!(s >= 1.04)) return null;
    let tcx = tcx0;
    let tcy = tcy0;
    let ok = false;
    for (let paso = 0; paso < 10 && s >= 1.04; paso++) {
      // El encuadre debe caber en la imagen original y el producto dentro de la zona.
      const x0 = Math.max(zx + (bw * s) / 2, W - s * (W - bcx));
      const x1 = Math.min(zx + zw - (bw * s) / 2, s * bcx);
      const y0 = Math.max(zy + (bh * s) / 2, H - s * (H - bcy));
      const y1 = Math.min(zy + zh - (bh * s) / 2, s * bcy);
      if (x0 <= x1 && y0 <= y1) {
        tcx = Math.max(x0, Math.min(x1, tcx0));
        tcy = Math.max(y0, Math.min(y1, tcy0));
        ok = true;
        break;
      }
      s *= 0.93;
    }
    if (!ok) return null;
    const sw = W / s;
    const sh = H / s;
    const sx = Math.max(0, Math.min(W - sw, bcx - tcx / s));
    const sy = Math.max(0, Math.min(H - sh, bcy - tcy / s));
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d') as any;
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    return { foto: 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 92).toString('base64'), zoom: Math.round(s * 100) / 100 };
  } catch {
    return null;
  }
}
