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
  menores: string[];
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

export async function verificarFidelidad(o: { key: string; original: string; generada: string; completa?: boolean; escena?: string; producto?: string }): Promise<VerificacionFidelidad> {
  const orig = await reducirFoto(o.original);
  const gen = await reducirFoto(o.generada);
  const esc = o.escena ? await reducirFoto(o.escena) : '';
  const ref = typeof o.producto === 'string' ? o.producto.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  const lineas = [
    'Comparas la foto original de un producto con una escena generada por IA donde el producto fue recreado. La primera imagen es la foto original que envió el dueño desde su celular; la segunda es la escena generada.',
  ];
  if (esc) {
    lineas.push('La tercera imagen es la escena vacía de la que salió la segunda: es el ambiente sin el producto.');
    lineas.push('El producto recreado es lo que está en la segunda imagen y no estaba en la tercera. Los objetos que ya están en la tercera y siguen en la segunda son parte del ambiente: no son ingredientes, piezas ni componentes del producto.');
  }
  if (ref) lineas.push('Descripción de la foto original: ' + ref);
  lineas.push('Decide si el producto de la segunda imagen es el mismo producto de la primera imagen.');
  lineas.push('Cuentan como falta solo los cambios de identidad o de componentes principales: un ingrediente o componente principal que está en la original y no aparece en la recreación; un ingrediente o componente principal nuevo que no está en la original; un producto distinto, o un cambio en el número de piezas o porciones principales; un empaque o etiqueta con marca o texto distinto.');
  lineas.push('NO cuentan como falta y van en diferencias_menores: cambios de ángulo, luz, encuadre, estilo de render, textura, grosor o forma fina de un ingrediente, número exacto de láminas o rodajas de un mismo ingrediente, cantidad de detalles pequeños de acabado (semillas, hierbas, polvos o ralladuras finas esparcidas), nivel de detalle o realismo.');
  lineas.push('Ignora el fondo, la luz, el ángulo de cámara y la composición.');
  if (o.completa === false) {
    lineas.push('La foto original está cortada o tapada: si la recreación muestra partes principales del producto que en la original no se ven, es una falta.');
  }
  lineas.push('Devuelve SOLO JSON: {"mismo_producto":true|false,"faltan":["..."],"sobran":["..."],"etiqueta_ok":true|false|null,"diferencias_menores":["..."],"notas":"..."}');
  lineas.push('faltan: componentes principales de la original que faltan en la recreación. sobran: componentes principales nuevos de la recreación. etiqueta_ok: true si el empaque conserva la misma marca y el texto principal, false si cambió, null si no hay empaque. mismo_producto: true si es el mismo producto aunque haya diferencias menores. notas: resumen breve.');
  const texto = lineas.join('\n');
  const contenido: unknown[] = [
    { type: 'image_url', image_url: { url: orig } },
    { type: 'image_url', image_url: { url: gen } },
  ];
  if (esc) contenido.push({ type: 'image_url', image_url: { url: esc } });
  contenido.push({ type: 'text', text: texto });
  const r = await preguntar(o.key, contenido, 600);
  const obj = r.obj || {};
  const lista = (x: unknown) => Array.isArray(x) ? x.map((v) => typeof v === 'string' ? v : v && typeof v === 'object' ? String((v as any).nombre || (v as any).componente || (v as any).detalle || '') : '').filter((v) => !!v.trim()).map((v) => v.replace(/\s+/g, ' ').trim()).slice(0, 6) : [];
  const faltan = lista(obj.faltan);
  const sobran = lista(obj.sobran);
  const menores = lista(obj.diferencias_menores);
  const etiquetaMal = obj.etiqueta_ok === false || obj.etiqueta_ok === 'false';
  const mismoRaw = obj.mismo_producto;
  const mismo = mismoRaw === true || mismoRaw === 'true' ? true : mismoRaw === false || mismoRaw === 'false' ? false : obj.fiel === true || obj.fiel === 'true';
  const faltas = [...faltan.map((x) => 'falta: ' + x), ...sobran.map((x) => 'sobra: ' + x)];
  if (etiquetaMal) faltas.push('la etiqueta o el empaque cambió');
  if (!!r.obj && !mismo && !faltas.length) faltas.push('el producto recreado no es el mismo producto');
  const fiel = mismo && faltas.length === 0;
  const notasRaw = typeof obj.notas === 'string' ? obj.notas.replace(/\s+/g, ' ').trim() : '';
  const notas = (notasRaw + (menores.length ? (notasRaw ? ' ' : '') + 'Diferencias menores: ' + menores.join('; ') : '')).slice(0, 300);
  return {
    ok: !!r.obj,
    fiel: !!r.obj && fiel,
    faltas: faltas.slice(0, 6),
    menores,
    notas,
    uso: r.uso,
    ms: r.ms,
  };
}


export type ValidacionEscena = {
  ok: boolean;
  lienzo: boolean;
  zona_producto: boolean;
  producto_completo?: boolean;
  libre_zonas?: boolean;
  sin_comida?: boolean;
  sin_texto_ajeno?: boolean;
  caja: [number, number, number, number] | null;
  motivo: string;
  uso: Uso;
  ms: number;
};

// Compuerta de validacion de una escena generada contra el contrato del layout.
// La zona del producto se dibuja como rectangulo rojo sobre la copia que ve la vision: asi la
// revision juzga lo que se ve dentro del marco dibujado y no porcentajes calculados de memoria.
// vacia=true: la escena es solo ambiente y la zona del producto debe estar despejada.
// vacia=false: la escena es la recreacion y el producto debe estar dentro de su zona.
export async function validarEscena(o: {
  key: string;
  foto: string;
  zonaProducto: { x: number; y: number; w: number; h: number };
  zonasLibres?: { x: number; y: number; w: number; h: number }[];
  zonasTexto?: { x: number; y: number; w: number; h: number }[];
  vacia: boolean;
  producto?: string;
  ambiente?: string;
}): Promise<ValidacionEscena> {
  const foto = await reducirFoto(o.foto);
  const zp = o.zonaProducto;
  const cajas: [number, number, number, number][] = [];
  if (o.vacia) {
    cajas.push([zp.x, zp.y, zp.w, zp.h]);
  } else {
    for (const z of o.zonasTexto || []) cajas.push([z.x, z.y, z.w, z.h]);
    if (!cajas.length) cajas.push([zp.x, zp.y, zp.w, zp.h]);
  }
  const marcada = await marcarCajas(foto, cajas);
  const lineas: string[] = [];
  const desc = o.producto ? ' (' + o.producto + ')' : '';
  if (o.vacia) {
    lineas.push('Revisas la foto de un anuncio. Tiene un rectángulo rojo dibujado que marca la zona del producto.');
    lineas.push('zona_producto: true si DENTRO del rectángulo rojo solo se ve la superficie de la mesa (madera, mantel o textura continua), sin objetos, sin platos y sin comida. Los objetos que estén FUERA del rectángulo no cuentan.');
    lineas.push('lienzo: true si la foto llena todo el cuadro como una sola toma continua; false si hay franjas, bloques lisos de relleno, mitades vacías o recortes pegados.');
    lineas.push('Devuelve SOLO JSON: {"lienzo":true|false,"zona_producto":true|false,"caja":[x,y,w,h]|null,"motivo":"..."}');
    lineas.push('caja: rectángulo [x,y,ancho,alto] en porcentaje del ancho y alto de la foto que encierra todo el producto; null si no hay producto.');
  } else {
    lineas.push('Revisas la foto de un anuncio. Tiene rectángulos rojos dibujados sobre las zonas reservadas para el texto y el logo del anuncio.');
    lineas.push('producto_completo: true si el producto' + desc + ' se ve entero dentro del cuadro, aunque toque los bordes o quede junto a ellos; false si alguna parte del producto, su plato o su guarnición queda cortada por un borde, tapada o no aparece.');
    lineas.push('libre_de_zonas: true si el producto' + desc + ' con su plato y guarnición queda completamente FUERA de todos los rectángulos rojos; false si alguna parte del producto, su plato o su guarnición cae dentro o cruza un rectángulo rojo.');
    lineas.push('lienzo: true si la foto llena todo el cuadro como una sola toma continua; false si hay franjas, bloques lisos de relleno, mitades vacías o recortes pegados.');
    lineas.push('Devuelve SOLO JSON: {"lienzo":true|false,"producto_completo":true|false,"libre_de_zonas":true|false,"motivo":"..."}');
  }
  lineas.push('motivo: una frase corta con lo que falló; vacío si todo está bien.');
  const r = await preguntar(o.key, [{ type: 'image_url', image_url: { url: marcada } }, { type: 'text', text: lineas.join('\n') }], 220);
  const obj = r.obj || {};
  const si = (x: unknown) => x === true || x === 'true';
  const motivo = typeof obj.motivo === 'string' ? obj.motivo.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  if (o.vacia) {
    let caja: [number, number, number, number] | null = null;
    if (Array.isArray(obj.caja) && obj.caja.length === 4) {
      const n = (obj.caja as unknown[]).map(Number);
      if (n.every((v) => Number.isFinite(v))) {
        const x = Math.max(0, Math.min(100, n[0]));
        const y = Math.max(0, Math.min(100, n[1]));
        const w = Math.max(1, Math.min(100 - x, n[2]));
        const h = Math.max(1, Math.min(100 - y, n[3]));
        if (w > 1 && h > 1) caja = [x, y, w, h];
      }
    }
    return { ok: !!r.obj, lienzo: si(obj.lienzo), zona_producto: si(obj.zona_producto), caja, motivo, uso: r.uso, ms: r.ms };
  }
  const pc = si(obj.producto_completo);
  const lz = si(obj.libre_de_zonas);
  return {
    ok: !!r.obj,
    lienzo: si(obj.lienzo),
    zona_producto: pc && lz,
    producto_completo: pc,
    libre_zonas: lz,
    caja: null,
    motivo,
    uso: r.uso,
    ms: r.ms,
  };
}

// Valida una escena vacia para la nueva composicion: una sola toma que llena el cuadro,
// sin comida ni objetos con texto ajeno. Ya no exige una zona fija para el producto.
export async function validarEscenaVacia(o: {
  key: string;
  foto: string;
  ambiente?: string;
}): Promise<ValidacionEscena> {
  const foto = await reducirFoto(o.foto);
  const lineas: string[] = [];
  lineas.push('Revisas una fotografía de fondo para un anuncio, sin producto ni textos del anuncio.');
  lineas.push('lienzo: true si la foto llena todo el cuadro como una sola toma continua; false si hay franjas, bloques lisos de relleno, mitades vacías o recortes pegados.');
  lineas.push('sin_comida: true si no se ve comida, platos con comida, producto ni ingredientes.');
  lineas.push('sin_texto_ajeno: true si no hay letreros, menús, logotipos, marcas ni textos legibles ajenos al anuncio.');
  lineas.push('Devuelve SOLO JSON: {"lienzo":true|false,"sin_comida":true|false,"sin_texto_ajeno":true|false,"motivo":"..."}');
  lineas.push('motivo: una frase corta con lo que falló; vacío si todo está bien.');
  const r = await preguntar(o.key, [{ type: 'image_url', image_url: { url: foto } }, { type: 'text', text: lineas.join('\n') }], 220);
  const obj = r.obj || {};
  const si = (x: unknown) => x === true || x === 'true';
  const motivo = typeof obj.motivo === 'string' ? obj.motivo.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
  const sinComida = si(obj.sin_comida);
  const sinTexto = si(obj.sin_texto_ajeno);
  const lienzo = si(obj.lienzo);
  return {
    ok: !!r.obj,
    lienzo,
    zona_producto: sinComida && sinTexto,
    sin_comida: sinComida,
    sin_texto_ajeno: sinTexto,
    caja: null,
    motivo,
    uso: r.uso,
    ms: r.ms,
  };
}

// Pone las cajas marcadas en rojo sobre la foto para que la vision las vea.
async function marcarCajas(dataUrl: string, cajas: [number, number, number, number][]): Promise<string> {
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
    for (const caja of cajas) {
      ctx.strokeRect((caja[0] / 100) * w, (caja[1] / 100) * h, (caja[2] / 100) * w, (caja[3] / 100) * h);
    }
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 90).toString('base64');
  } catch {
    return dataUrl;
  }
}

async function marcarCaja(dataUrl: string, caja: [number, number, number, number]): Promise<string> {
  return marcarCajas(dataUrl, [caja]);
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
