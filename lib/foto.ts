import { createCanvas, loadImage } from '@napi-rs/canvas';

// Mide la foto: cuánto detalle hay en cada zona (para no poner texto encima)
// y qué tan clara es cada zona (para elegir el color del texto).
export type Medidas = {
  zonas: { arriba: number; abajo: number; izquierda: number; derecha: number; centro: number };
  luz: { arriba: number; abajo: number; izquierda: number; derecha: number; centro: number };
};

type Acc = { s: number; n: number };

function gris(data: Uint8ClampedArray, i: number): number {
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
}

export async function medirFoto(dataUrl: string): Promise<Medidas | null> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const lado = 256;
    const c = createCanvas(lado, lado);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, lado, lado);
    const d = ctx.getImageData(0, 0, lado, lado);
    const data = d.data;

    const zonas: Record<string, Acc> = { arriba: { s: 0, n: 0 }, abajo: { s: 0, n: 0 }, izquierda: { s: 0, n: 0 }, derecha: { s: 0, n: 0 }, centro: { s: 0, n: 0 } };
    const luz: Record<string, Acc> = { arriba: { s: 0, n: 0 }, abajo: { s: 0, n: 0 }, izquierda: { s: 0, n: 0 }, derecha: { s: 0, n: 0 }, centro: { s: 0, n: 0 } };

    for (let y = 1; y < lado - 1; y += 2) {
      for (let x = 1; x < lado - 1; x += 2) {
        const i = (y * lado + x) * 4;
        const gx = Math.abs(gris(data, i + 4) - gris(data, i - 4));
        const gy = Math.abs(gris(data, i + lado * 4) - gris(data, i - lado * 4));
        const e = (gx + gy) / 510;
        const l = gris(data, i) / 255;
        const marcar = (obj: Record<string, Acc>, k: string) => {
          obj[k].s += obj === zonas ? e : l;
          obj[k].n += 1;
        };
        if (y < lado * 0.25) { marcar(zonas, 'arriba'); marcar(luz, 'arriba'); }
        if (y > lado * 0.75) { marcar(zonas, 'abajo'); marcar(luz, 'abajo'); }
        if (x < lado * 0.25) { marcar(zonas, 'izquierda'); marcar(luz, 'izquierda'); }
        if (x > lado * 0.75) { marcar(zonas, 'derecha'); marcar(luz, 'derecha'); }
        if (x > lado * 0.25 && x < lado * 0.75 && y > lado * 0.25 && y < lado * 0.75) {
          marcar(zonas, 'centro');
          marcar(luz, 'centro');
        }
      }
    }

    const prom = (obj: Record<string, Acc>) => {
      const out: Record<string, number> = {};
      for (const k of Object.keys(obj)) out[k] = obj[k].n ? Math.round((obj[k].s / obj[k].n) * 1000) / 1000 : 0;
      return out;
    };

    const z = prom(zonas);
    const l = prom(luz);
    return {
      zonas: { arriba: z.arriba, abajo: z.abajo, izquierda: z.izquierda, derecha: z.derecha, centro: z.centro },
      luz: { arriba: l.arriba, abajo: l.abajo, izquierda: l.izquierda, derecha: l.derecha, centro: l.centro },
    };
  } catch {
    return null;
  }
}