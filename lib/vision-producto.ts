// Vision del producto: análisis de la foto del dueño (ángulo, calidad, caja, descripción)
// y verificación de fidelidad de una recreación contra la original.
import { createCanvas, loadImage } from '@napi-rs/canvas';

const CHAT_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODELS = ['qwen3-vl-plus', 'qwen-vl-max'];
const MAX_LADO = 1024;

export type Uso = { prompt_tokens: number; completion_tokens: number };

export type AnalisisFoto = {
  ok: boolean;
  angulo: string;
  calidad: string;
  completo: boolean;
  caja: [number, number, number, number] | null;
  piezas: number | null;
  descripcion: string;
  uso: Uso;
  ms: number;
};

export type VerificacionFidelidad = {
  ok: boolean;
  fiel: boolean;
  faltas: string[];
  notas: string;
  uso: Uso;
  ms: number;
};

export async function reducirFoto(dataUrl: string): Promise<string> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return '';
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const lado = Math.max(img.width, img.height);
    if (lado <= MAX_LADO) return dataUrl;
    const escala = MAX_LADO / lado;
    const c = createCanvas(Math.round(img.width * escala), Math.round(img.height * escala));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 90).toString('base64');
  } catch {
    return dataUrl;
  }
}

async function preguntar(key: string, contenido: unknown[], maxTokens: number): Promise<{ obj: Record<string, unknown> | null; uso: Uso; ms: number }> {
  const t0 = Date.now();
  for (const model of MODELS) {
    try {
      const res = await fetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: contenido }],
          temperature: 0.1,
          max_tokens: maxTokens,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content;
      const t = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p: { text?: string }) => p?.text || '').join(' ') : '';
      const m = t.match(/\{[\s\S]*\}/);
      if (!m) continue;
      const obj = JSON.parse(m[0]) as Record<string, unknown>;
      const uso: Uso = {
        prompt_tokens: Number(data?.usage?.prompt_tokens || 0),
        completion_tokens: Number(data?.usage?.completion_tokens || 0),
      };
      return { obj, uso, ms: Date.now() - t0 };
    } catch {
      // siguiente modelo
    }
  }
  return { obj: null, uso: { prompt_tokens: 0, completion_tokens: 0 }, ms: Date.now() - t0 };
}

const ANGULOS = ['nivel', 'picado_suave', 'picado_alto', 'contrapicado'];
const CALIDADES = ['buena', 'regular', 'mala'];

export async function analizarFotoProducto(o: { key: string; foto: string; anguloRequerido: string }): Promise<AnalisisFoto> {
  const foto = await reducirFoto(o.foto);
  const texto = [
    'Analizas la foto de un producto que un dueño de negocio tomó con su celular.',
    'Devuelve SOLO JSON con esta forma:',
    '{"angulo":"nivel|picado_suave|picado_alto|contrapicado|otro","calidad":"buena|regular|mala","completo":true,"caja":[x,y,w,h],"piezas":1,"descripcion":"..."}',
    'angulo es la inclinación de la cámara respecto al producto: nivel es cámara a la altura del producto de frente (0 a 15 grados); picado_suave es cámara por encima del producto (30 a 45 grados hacia abajo, como un plato fotografiado desde tu asiento); picado_alto es cámara muy por encima (60 a 90 grados hacia abajo); contrapicado es desde abajo; otro si no se puede saber.',
    'calidad: buena si está nítida y bien iluminada; regular si es aceptable; mala si está borrosa, oscura, movida o con mucho ruido.',
    'completo: true si el producto entero se ve dentro del cuadro sin cortes ni partes tapadas; false si está cortado o tapado.',
    'caja: rectángulo que encierra al producto, como [x, y, ancho, alto] en porcentaje del ancho y alto de la foto (0 a 100); null si no se ve producto.',
    'descripcion: qué es el producto y sus elementos visibles (ingredientes o componentes, cuántas piezas, colores, forma); si tiene empaque, escribe el texto legible de la etiqueta; máximo 60 palabras.',
    'piezas: número de piezas o porciones que se cuentan del producto, o null si no aplica.',
  ].join('\n');

  const r = await preguntar(o.key, [
    { type: 'image_url', image_url: { url: foto } },
    { type: 'text', text: texto },
  ], 400);

  const obj = r.obj || {};
  const ang = typeof obj.angulo === 'string' ? obj.angulo.trim() : '';
  const angulo = ANGULOS.includes(ang) ? ang : 'otro';
  const cal = typeof obj.calidad === 'string' ? obj.calidad.trim() : '';
  const calidad = CALIDADES.includes(cal) ? cal : 'mala';
  const completo = obj.completo === true || obj.completo === 'true' || obj.completo === 'sí' || obj.completo === 'si';
  let caja: [number, number, number, number] | null = null;
  if (Array.isArray(obj.caja) && obj.caja.length === 4) {
    const nums = obj.caja.map((v) => Number(v));
    if (nums.every((v) => Number.isFinite(v))) {
      const x = Math.max(0, Math.min(100, nums[0]));
      const y = Math.max(0, Math.min(100, nums[1]));
      const w = Math.max(0, Math.min(100 - x, nums[2]));
      const h = Math.max(0, Math.min(100 - y, nums[3]));
      if (w > 2 && h > 2) caja = [x, y, w, h];
    }
  }
  return {
    ok: !!r.obj,
    angulo,
    calidad,
    completo,
    caja,
    piezas: typeof obj.piezas === 'number' && Number.isFinite(obj.piezas) ? obj.piezas : null,
    descripcion: typeof obj.descripcion === 'string' ? obj.descripcion.replace(/\s+/g, ' ').trim().slice(0, 500) : '',
    uso: r.uso,
    ms: r.ms,
  };
}

export async function verificarFidelidad(o: { key: string; original: string; generada: string }): Promise<VerificacionFidelidad> {
  const orig = await reducirFoto(o.original);
  const gen = await reducirFoto(o.generada);
  const texto = [
    'Comparas dos imágenes de un producto. La primera es la foto original que envió el dueño desde su celular. La segunda es una escena generada por IA donde el producto fue recreado.',
    'Revisa si el producto recreado conserva: (1) los mismos ingredientes o componentes, (2) la misma cantidad de piezas, (3) los mismos colores, (4) el mismo texto de empaque o etiqueta si lo hay.',
    'Ignora el fondo, la luz, el ángulo de cámara y la composición.',
    'Devuelve SOLO JSON: {"fiel":true,"faltas":["..."],"notas":"..."}',
    'fiel es true solo si no hay diferencias notables en esos cuatro puntos. faltas lista cada diferencia concreta; vacío si es fiel.',
  ].join('\n');
  const r = await preguntar(o.key, [
    { type: 'image_url', image_url: { url: orig } },
    { type: 'image_url', image_url: { url: gen } },
    { type: 'text', text: texto },
  ], 300);
  const obj = r.obj || {};
  const fiel = obj.fiel === true || obj.fiel === 'true';
  const faltas = Array.isArray(obj.faltas) ? obj.faltas.filter((x): x is string => typeof x === 'string' && !!x.trim()).slice(0, 6) : [];
  return {
    ok: !!r.obj,
    fiel: !!r.obj && fiel,
    faltas,
    notas: typeof obj.notas === 'string' ? obj.notas.replace(/\s+/g, ' ').trim().slice(0, 300) : '',
    uso: r.uso,
    ms: r.ms,
  };
}
