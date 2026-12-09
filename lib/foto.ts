import { createCanvas, loadImage } from '@napi-rs/canvas';

// Mide la foto y devuelve zonas candidatas ordenadas por limpieza (menos detalle).
// El diseño elige entre las más limpias: así el texto nunca cae sobre una cara.

export type Zona = {
  nombre: string;
  detalle: number;
  luz: number;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Medidas = { zonas: Zona[] };

const CANDIDATOS: { nombre: string; x: number; y: number; w: number; h: number }[] = [
  { nombre: 'arriba', x: 0, y: 0, w: 1, h: 0.3 },
  { nombre: 'abajo', x: 0, y: 0.7, w: 1, h: 0.3 },
  { nombre: 'izquierda', x: 0, y: 0, w: 0.4, h: 1 },
  { nombre: 'derecha', x: 0.6, y: 0, w: 0.4, h: 1 },
  { nombre: 'arriba_izq', x: 0, y: 0, w: 0.55, h: 0.45 },
  { nombre: 'arriba_der', x: 0.45, y: 0, w: 0.55, h: 0.45 },
  { nombre: 'abajo_izq', x: 0, y: 0.55, w: 0.55, h: 0.45 },
  { nombre: 'abajo_der', x: 0.45, y: 0.55, w: 0.55, h: 0.45 },
  { nombre: 'centro', x: 0.2, y: 0.3, w: 0.6, h: 0.4 },
];

function gris(d: Uint8ClampedArray, i: number): number {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

export async function medirFoto(dataUrl: string): Promise<Medidas | null> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const lado = 256;
    const c = createCanvas(lado, lado);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, lado, lado);
    const data = ctx.getImageData(0, 0, lado, lado).data;

    // mapa de detalle y luminancia
    const det = new Float32Array(lado * lado);
    const lum = new Float32Array(lado * lado);
    for (let y = 1; y < lado - 1; y++) {
      for (let x = 1; x < lado - 1; x++) {
        const i = (y * lado + x) * 4;
        const gx = Math.abs(gris(data, i + 4) - gris(data, i - 4));
        const gy = Math.abs(gris(data, i + lado * 4) - gris(data, i - lado * 4));
        det[y * lado + x] = (gx + gy) / 510;
        lum[y * lado + x] = gris(data, i) / 255;
      }
    }

    const zonas: Zona[] = CANDIDATOS.map((z) => {
      const x0 = Math.floor(z.x * lado);
      const y0 = Math.floor(z.y * lado);
      const x1 = Math.min(lado, Math.ceil((z.x + z.w) * lado));
      const y1 = Math.min(lado, Math.ceil((z.y + z.h) * lado));
      let sD = 0;
      let sL = 0;
      let n = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          sD += det[y * lado + x];
          sL += lum[y * lado + x];
          n += 1;
        }
      }
      return {
        nombre: z.nombre,
        detalle: n ? Math.round((sD / n) * 1000) / 1000 : 1,
        luz: n ? Math.round((sL / n) * 1000) / 1000 : 0.5,
        x: z.x,
        y: z.y,
        w: z.w,
        h: z.h,
      };
    });

    zonas.sort((a, b) => a.detalle - b.detalle);
    return { zonas };
  } catch {
    return null;
  }
}