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
  H = 1280,
  ajuste?: { escala?: number; offX?: number; offY?: number }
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
    // El recorte del contorno conserva el lienzo completo con transparencia alrededor: se mide
    // la silueta visible para escalar el producto real y no el lienzo vacio.
    const sil = await siluetaAlpha(imgProd);
    const src = sil || { x: 0, y: 0, w: imgProd.width, h: imgProd.height };
    // El modelo suele agrandar el producto: la guia lo coloca por debajo del tamano de la
    // zona (55%) y el segundo intento corrige escala y centro con la caja medida en el primero.
    const escala = ajuste && typeof ajuste.escala === 'number' ? Math.max(0.15, Math.min(1, ajuste.escala)) : 0.55;
    const kp = Math.min(zw / src.w, zh / src.h) * escala;
    const pw = Math.max(1, src.w * kp);
    const ph = Math.max(1, src.h * kp);
    const offXPx = ((ajuste && ajuste.offX ? ajuste.offX : 0) / 100) * W;
    const offYPx = ((ajuste && ajuste.offY ? ajuste.offY : 0) / 100) * H;
    let px = zx + (zw - pw) / 2 + offXPx;
    let py = zy + (zh - ph) / 2 + offYPx;
    px = Math.min(zx + Math.max(0, zw - pw), Math.max(zx, px));
    py = Math.min(zy + Math.max(0, zh - ph), Math.max(zy, py));

    // El producto pegado con borde suave para que la guia se lea como una sola toma.
    const capa = createCanvas(W, H);
    const lctx = capa.getContext('2d') as any;
    lctx.drawImage(imgProd, src.x, src.y, src.w, src.h, px, py, pw, ph);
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

// Caja de la parte visible (opaca) de una imagen con transparencia. Devuelve null si la imagen
// es opaca de lado a lado.
async function siluetaAlpha(img: any): Promise<{ x: number; y: number; w: number; h: number } | null> {
  try {
    const lado = Math.max(img.width, img.height);
    const k = lado > 256 ? 256 / lado : 1;
    const w = Math.max(2, Math.round(img.width * k));
    const h = Math.max(2, Math.round(img.height * k));
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d') as any;
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
    let minx = w, miny = h, maxx = -1, maxy = -1, cuenta = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 24) {
          cuenta++;
          if (x < minx) minx = x;
          if (x > maxx) maxx = x;
          if (y < miny) miny = y;
          if (y > maxy) maxy = y;
        }
      }
    }
    if (cuenta < w * h * 0.02 || cuenta > w * h * 0.995) return null;
    const sx = img.width / w;
    const sy = img.height / h;
    return { x: minx * sx, y: miny * sy, w: (maxx - minx + 1) * sx, h: (maxy - miny + 1) * sy };
  } catch {
    return null;
  }
}

// Mide el producto de una recreacion sin preguntarle a la vision: lo localiza por diferencia
// contra la escena vacia de la que salio (el producto es lo unico que cambio ahi) y con esa
// silueta revisa que quede entero dentro del cuadro y que no invada las zonas reservadas para
// los textos y el logo (porcentajes del lienzo).
export type MedidaProducto = {
  ok: boolean;
  caja: Caja | null;
  cobertura: number;
  completo: boolean;
  libre: boolean;
  invadidas: number[];
  motivo: string;
  ms: number;
  overlay?: string;
};

export async function medirProducto(
  candidata: string,
  escenaVacia: string,
  zonas: { x: number; y: number; w: number; h: number }[] = [],
  zonaProducto?: { x: number; y: number; w: number; h: number }
): Promise<MedidaProducto> {
  const t0 = Date.now();
  const fallo = (motivo = ''): MedidaProducto => ({ ok: false, caja: null, cobertura: 0, completo: false, libre: true, invadidas: [], motivo, ms: Date.now() - t0 });
  try {
    const bA = candidata.includes(';base64,') ? candidata.split(';base64,')[1] : candidata;
    const bB = escenaVacia.includes(';base64,') ? escenaVacia.split(';base64,')[1] : escenaVacia;
    const imgA = await loadImage(Buffer.from(bA, 'base64'));
    const imgB = await loadImage(Buffer.from(bB, 'base64'));
    const W = imgA.width;
    const H = imgA.height;
    const w = 192;
    const h = Math.max(32, Math.round((w * H) / W));
    const n = w * h;
    const pix = (img: any): Uint8ClampedArray => {
      const c = createCanvas(w, h);
      const ctx = c.getContext('2d') as any;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data as Uint8ClampedArray;
    };
    const a = pix(imgA);
    const b = pix(imgB);
    const vals: number[] = [];
    for (let p = 0; p < n; p++) {
      const i = p * 4;
      vals.push(Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]));
    }
    const ord = vals.slice().sort((x, y) => x - y);
    const T = Math.max(70, Math.min(220, ord[n >> 1] * 2.2 + 30));
    const raw = new Uint8Array(n);
    let cu = 0;
    for (let p = 0; p < n; p++) {
      if (vals[p] > T) {
        raw[p] = 1;
        cu++;
      }
    }
    if (cu < n * 0.008 || cu > n * 0.75) return fallo('la recreación no se puede comparar con la escena vacía');

    // La escena regenerada cambia el fondo en zonas amplias (vetas de la mesa, sombras). Antes
    // de buscar el producto se descartan los pixeles aislados o en linea fina: solo quedan los
    // que tienen al menos dos vecinos en su contorno de 3x3.
    const limpio = new Uint8Array(n);
    let cl = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (!raw[p]) continue;
        let nb = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            if (raw[yy * w + xx]) nb++;
          }
        }
        if (nb >= 2) {
          limpio[p] = 1;
          cl++;
        }
      }
    }
    const base = cl >= n * 0.008 ? limpio : raw;

    // Componentes 4-conexos. Si se conoce la zona del producto, se elige el componente con mas
    // pixeles dentro de esa zona y no solo el mas grande: un cambio amplio del fondo en otra
    // parte del cuadro ya no se lleva la caja del producto.
    const vis = new Uint8Array(n);
    const zx0 = zonaProducto ? (zonaProducto.x / 100) * w : 0;
    const zy0 = zonaProducto ? (zonaProducto.y / 100) * h : 0;
    const zx1 = zonaProducto ? ((zonaProducto.x + zonaProducto.w) / 100) * w : w;
    const zy1 = zonaProducto ? ((zonaProducto.y + zonaProducto.h) / 100) * h : h;
    let best: number[] = [];
    let bestScore = -1;
    for (let p = 0; p < n; p++) {
      if (!base[p] || vis[p]) continue;
      const comp: number[] = [p];
      const q: number[] = [p];
      vis[p] = 1;
      for (let k = 0; k < q.length; k++) {
        const c = q[k];
        const x = c % w;
        const y = (c / w) | 0;
        for (const t of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, y > 0 ? c - w : -1, y < h - 1 ? c + w : -1]) {
          if (t >= 0 && base[t] && !vis[t]) {
            vis[t] = 1;
            comp.push(t);
            q.push(t);
          }
        }
      }
      if (comp.length < n * 0.002) continue;
      let dentroZona = 0;
      if (zonaProducto) {
        for (const c of comp) {
          const x = c % w;
          const y = (c / w) | 0;
          if (x >= zx0 && x <= zx1 && y >= zy0 && y <= zy1) dentroZona++;
        }
      }
      const score = (zonaProducto ? dentroZona * (n + 1) : 0) + comp.length;
      if (score > bestScore) {
        bestScore = score;
        best = comp;
      }
    }
    if (best.length < n * 0.008) return fallo('no se encontró el producto en la recreación');
    const mask = new Uint8Array(n);
    let minx = w;
    let miny = h;
    let maxx = -1;
    let maxy = -1;
    for (const p of best) {
      mask[p] = 1;
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
    }
    const area = best.length;
    const x0 = (minx / w) * 100;
    const y0 = (miny / h) * 100;
    const x1 = ((maxx + 1) / w) * 100;
    const y1 = ((maxy + 1) / h) * 100;
    const caja: Caja = [Math.round(x0 * 10) / 10, Math.round(y0 * 10) / 10, Math.round((x1 - x0) * 10) / 10, Math.round((y1 - y0) * 10) / 10];

    // El borde no se decide por el minimo/maximo de la caja: un pixel suelto del fondo en el
    // borde ya no invalida la recreacion. Se pide que una parte apreciable del producto (0.6%)
    // caiga en la franja exterior del cuadro.
    const bordeX = Math.max(1, Math.round(w * 0.015));
    const bordeY = Math.max(1, Math.round(h * 0.015));
    let enL = 0;
    let enR = 0;
    let enT = 0;
    let enB = 0;
    for (const p of best) {
      const x = p % w;
      const y = (p / w) | 0;
      if (x < bordeX) enL++;
      if (x >= w - bordeX) enR++;
      if (y < bordeY) enT++;
      if (y >= h - bordeY) enB++;
    }
    const completo = Math.max(enL, enR, enT, enB) / area <= 0.006;

    const invadidas: number[] = [];
    zonas.forEach((z, k) => {
      const zx0 = Math.max(0, Math.floor((z.x / 100) * w));
      const zy0 = Math.max(0, Math.floor((z.y / 100) * h));
      const zx1 = Math.min(w - 1, Math.ceil(((z.x + z.w) / 100) * w) - 1);
      const zy1 = Math.min(h - 1, Math.ceil(((z.y + z.h) / 100) * h) - 1);
      let dentro = 0;
      for (let y = zy0; y <= zy1; y++) {
        for (let x = zx0; x <= zx1; x++) if (mask[y * w + x]) dentro++;
      }
      if (dentro / area > 0.01) invadidas.push(k);
    });
    const libre = invadidas.length === 0;
    const motivo = !completo ? 'el producto toca el borde del cuadro' : !libre ? 'el producto invade la zona de texto o logo' : '';
    let overlay: string | undefined;
    if (!completo || !libre) {
      try {
        const diag = createCanvas(W, H);
        const dctx = diag.getContext('2d') as any;
        dctx.drawImage(imgA, 0, 0, W, H);
        const mc = createCanvas(w, h);
        const mctx = mc.getContext('2d') as any;
        const mid = mctx.createImageData(w, h);
        for (let p = 0; p < n; p++) {
          if (!mask[p]) continue;
          const i = p * 4;
          mid.data[i] = 255;
          mid.data[i + 1] = 0;
          mid.data[i + 2] = 0;
          mid.data[i + 3] = 120;
        }
        mctx.putImageData(mid, 0, 0);
        dctx.imageSmoothingEnabled = false;
        dctx.drawImage(mc, 0, 0, w, h, 0, 0, W, H);
        const bx = (x0 / 100) * W;
        const by = (y0 / 100) * H;
        const bw = ((x1 - x0) / 100) * W;
        const bh = ((y1 - y0) / 100) * H;
        const lw = Math.max(2, Math.round(W * 0.003));
        dctx.lineWidth = lw * 2;
        dctx.strokeStyle = '#000000';
        dctx.strokeRect(bx, by, bw, bh);
        dctx.lineWidth = lw;
        dctx.strokeStyle = '#00E5FF';
        dctx.strokeRect(bx, by, bw, bh);
        overlay = 'data:image/png;base64,' + diag.toBuffer('image/png').toString('base64');
      } catch {
        overlay = undefined;
      }
    }
    return { ok: true, caja, cobertura: Math.round((area / n) * 1000) / 1000, completo, libre, invadidas, motivo, ms: Date.now() - t0, ...(overlay ? { overlay } : {}) };
  } catch {
    return fallo();
  }
}
