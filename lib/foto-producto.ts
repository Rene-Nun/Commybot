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
