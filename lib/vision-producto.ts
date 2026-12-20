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

export async function verificarFidelidad(o: { key: string; original: string; generada: string; completa?: boolean }): Promise<VerificacionFidelidad> {
  const orig = await reducirFoto(o.original);
  const gen = await reducirFoto(o.generada);
  const lineas = [
    'Comparas dos imágenes de un producto. La primera es la foto original que envió el dueño desde su celular. La segunda es una escena generada por IA donde el producto fue recreado.',
    'Revisa si el producto recreado conserva: (1) los mismos ingredientes o componentes, (2) la misma cantidad de piezas, (3) los mismos colores, (4) el mismo texto de empaque o etiqueta si lo hay.',
    'Ignora el fondo, la luz, el ángulo de cámara y la composición.',
  ];
  if (o.completa === false) {
    lineas.push('La foto original está cortada o tapada: si la recreación muestra partes del producto que en la original no se ven, es una falta.');
  }
  lineas.push('Devuelve SOLO JSON: {"fiel":true,"faltas":["..."],"notas":"..."}');
  lineas.push('fiel es true solo si no hay diferencias notables en esos cuatro puntos. faltas lista cada diferencia concreta; vacío si es fiel.');
  const texto = lineas.join('\n');
  const r = await preguntar(o.key, [
    { type: 'image_url', image_url: { url: orig } },
    { type: 'image_url', image_url: { url: gen } },
    { type: 'text', text: texto },
  ], 600);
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


export type ValidacionEscena = {
  ok: boolean;
  lienzo: boolean;
  zona_producto: boolean;
  zonas_texto: boolean;
  ajenos: boolean;
  escala: boolean;
  motivo: string;
  uso: Uso;
  ms: number;
};

// Compuerta de validacion de una escena generada contra el contrato del layout.
// vacia=true: la escena es solo ambiente y la zona del producto debe estar despejada.
// vacia=false: la escena es la recreacion y el producto debe estar en su zona.
export async function validarEscena(o: {
  key: string;
  foto: string;
  zonaProducto: { x: number; y: number; w: number; h: number };
  zonasLibres: { x: number; y: number; w: number; h: number }[];
  vacia: boolean;
  producto?: string;
  ambiente?: string;
}): Promise<ValidacionEscena> {
  const foto = await reducirFoto(o.foto);
  const zp = o.zonaProducto;
  const lineas: string[] = [];
  lineas.push('Revisas la foto de fondo de un anuncio contra el contrato de su layout. Eres estricto y literal.');
  lineas.push(
    'Zona del producto: del ' + zp.x + ' al ' + (zp.x + zp.w) + ' por ciento del ancho y del ' + zp.y + ' al ' + (zp.y + zp.h) + ' por ciento del alto. ' +
      (o.vacia
        ? 'Ahí debe verse una superficie despejada, sin objetos, sin comida y sin platos.'
        : 'Ahí debe verse el producto' + (o.producto ? ': ' + o.producto : ' del anuncio') + ', completo y colocado en esa zona (no gigante por todo el cuadro).')
  );
  for (const z of o.zonasLibres) {
    lineas.push(
      'Zona de texto: del ' + z.x + ' al ' + (z.x + z.w) + ' por ciento del ancho y del ' + z.y + ' al ' + (z.y + z.h) + ' por ciento del alto. Su fondo debe ser tranquilo y liso, sin objetos, comida ni letras.'
    );
  }
  if (o.ambiente) {
    lineas.push('Ambiente que pidió el anuncio: ' + o.ambiente + '. Los objetos y alimentos que pertenecen a ese ambiente no son ajenos.');
  }
  lineas.push('Devuelve SOLO JSON con esta forma:');
  lineas.push('{"lienzo":true|false,"zona_producto":true|false,"zonas_texto":true|false,"ajenos":true|false,"escala":true|false,"motivo":"..."}');
  lineas.push('lienzo: true si la foto llena todo el cuadro como una sola toma continua; false si hay franjas, bloques lisos de relleno, mitades vacías o recortes pegados.');
  lineas.push('zona_producto: true si esa zona cumple lo que se pide arriba; con producto, false si el producto se sale de la zona, se ve gigante ocupando casi todo el cuadro o no aparece ahí.');
  lineas.push('zonas_texto: true si las zonas de texto tienen fondo tranquilo y liso.');
  lineas.push('ajenos: true si hay comida, platos o productos que no son del anuncio ni del ambiente pedido (por ejemplo otro platillo en primer plano).');
  lineas.push('escala: true si la escena está tomada a la distancia de una foto de celular a un producto servido, de modo que un producto real ocuparía la zona del producto y los objetos del ambiente (servilleta, vaso, maceta, silla, vetas de la mesa) guardan esa proporción; false si la mesa o los objetos se ven gigantes o diminutos respecto de esa zona.');
  lineas.push('motivo: una frase corta con lo que falló; vacío si todo está bien.');
  const r = await preguntar(o.key, [{ type: 'image_url', image_url: { url: foto } }, { type: 'text', text: lineas.join('\n') }], 220);
  const obj = r.obj || {};
  const si = (x: unknown) => x === true || x === 'true';
  return {
    ok: !!r.obj,
    lienzo: si(obj.lienzo),
    zona_producto: si(obj.zona_producto),
    zonas_texto: si(obj.zonas_texto),
    ajenos: si(obj.ajenos),
    escala: si(obj.escala),
    motivo: typeof obj.motivo === 'string' ? obj.motivo.replace(/\s+/g, ' ').trim().slice(0, 240) : '',
    uso: r.uso,
    ms: r.ms,
  };
}


// Pone la caja marcada en rojo sobre la foto para que la vision la vea.
async function marcarCaja(dataUrl: string, caja: [number, number, number, number]): Promise<string> {
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const k = Math.min(1, MAX_LADO / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * k));
    const h = Math.max(1, Math.round(img.height * k));
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.strokeStyle = '#FF0000';
    ctx.lineWidth = Math.max(4, Math.round(w * 0.012));
    ctx.strokeRect((caja[0] / 100) * w, (caja[1] / 100) * h, (caja[2] / 100) * w, (caja[3] / 100) * h);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 90).toString('base64');
  } catch {
    return dataUrl;
  }
}

// Revisa una caja de producto que toca el borde del cuadro (aunque el analisis diga completo) y
// devuelve la caja corregida que encierre todo el producto. La caja se dibuja en rojo sobre la foto.
export async function reboxProducto(o: {
  key: string;
  foto: string;
  caja: [number, number, number, number];
}): Promise<{ ok: boolean; completa: boolean; caja: [number, number, number, number] | null; uso: Uso; ms: number }> {
  const marcada = await marcarCaja(await reducirFoto(o.foto), o.caja);
  const c = o.caja;
  const texto = [
    'La foto tiene un rectángulo rojo marcado.',
    'Ese rectángulo es la caja [x, y, ancho, alto] = [' + c.map((n) => Math.round(n)).join(', ') + '] en porcentaje del ancho y alto de la foto.',
    'Devuelve SOLO JSON con esta forma:',
    '{"completa":true|false,"caja":[x,y,w,h]}',
    'completa: true si el rectángulo rojo encierra todo el producto (con su plato, guarnición o acompañamiento visibles); false si alguna parte del producto queda fuera del rectángulo.',
    'caja: el rectángulo corregido que encierra TODO el producto, como [x, y, ancho, alto] en porcentaje del ancho y alto de la foto (0 a 100).',
  ].join('\n');
  const r = await preguntar(o.key, [{ type: 'image_url', image_url: { url: marcada } }, { type: 'text', text: texto }], 160);
  const obj = r.obj || {};
  const arr = Array.isArray(obj.caja) && obj.caja.length === 4 ? (obj.caja as unknown[]).map((n) => Number(n)) : null;
  let caja: [number, number, number, number] | null = null;
  if (arr && arr.every((n) => Number.isFinite(n))) {
    const x = Math.max(0, Math.min(100, arr[0]));
    const y = Math.max(0, Math.min(100, arr[1]));
    const w = Math.max(1, Math.min(100 - x, arr[2]));
    const h = Math.max(1, Math.min(100 - y, arr[3]));
    caja = [x, y, w, h];
  }
  return {
    ok: !!r.obj,
    completa: obj.completa === true || obj.completa === 'true',
    caja,
    uso: r.uso,
    ms: r.ms,
  };
}
