import { NextResponse } from 'next/server';
import { LAYOUTS, renderLayout, anguloCompatible, medirLegibilidadEscena, type Layout, type ZonaCaja, type MedicionEscena } from '@/lib/layout';
import { generarImagen, MODELO_IMAGEN } from '@/lib/qwen-imagen';
import { analizarFotoProducto, verificarFidelidad, validarEscena, reboxProducto, type AnalisisFoto, type VerificacionFidelidad, type ValidacionEscena, type Uso } from '@/lib/vision-producto';
import { recortarYMejorar, cajaEnRecorte, recortarContorno } from '@/lib/foto-producto';
import { conceptos, ultimoDiagnosticoDirector } from '@/lib/director-arte';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY || '';

// Tarifas de lista (Singapur, internacional; docs de Alibaba Cloud Model Studio):
// qwen-image-3.0-pro: USD 0.04 por imagen 1K generada y 0.003 por imagen de entrada.
// qwen3-vl-plus: USD 0.2 por millón de tokens de entrada y 1.6 por millón de salida.
const TARIFAS = {
  imagen_salida_1k: 0.04,
  imagen_entrada_1k: 0.003,
  vl_entrada_millon: 0.2,
  vl_salida_millon: 1.6,
};

type Conteo = {
  imagenes_generadas: number;
  imagenes_entrada: number;
  vl_llamadas: number;
  vl_tokens_entrada: number;
  vl_tokens_salida: number;
  direccion_llamada: number;
};

function conteoNuevo(): Conteo {
  return { imagenes_generadas: 0, imagenes_entrada: 0, vl_llamadas: 0, vl_tokens_entrada: 0, vl_tokens_salida: 0, direccion_llamada: 0 };
}

function costoDe(c: Conteo) {
  const usd =
    c.imagenes_generadas * TARIFAS.imagen_salida_1k +
    c.imagenes_entrada * TARIFAS.imagen_entrada_1k +
    (c.vl_tokens_entrada * TARIFAS.vl_entrada_millon + c.vl_tokens_salida * TARIFAS.vl_salida_millon) / 1000000;
  return {
    moneda: 'USD',
    usd: Math.round(usd * 10000) / 10000,
    conteo: c,
    tarifas: TARIFAS,
    nota: 'No incluye la redacción de textos de /api/pieza (DeepSeek no devuelve uso a esta ruta) ni los tokens del director de escena (su función no devuelve uso).',
  };
}

function contarUsoVL(conteo: Conteo, uso: Uso) {
  conteo.vl_llamadas += 1;
  conteo.vl_tokens_entrada += uso.prompt_tokens;
  conteo.vl_tokens_salida += uso.completion_tokens;
}

const ANGULO_TEXTO: Record<string, string> = {
  nivel: 'cámara a la altura del producto, de frente',
  picado_suave: 'cámara ligeramente por encima del producto, de 30 a 45 grados hacia abajo',
  picado_alto: 'cámara muy por encima del producto, de 60 a 90 grados hacia abajo',
  contrapicado: 'cámara por debajo del producto, mirando hacia arriba',
};

// Qwen Image devuelve 1024x1024 y renderLayout recorta en el centro para llenar el lienzo.
// Aquí se pasa una zona del layout a porcentajes del cuadro generado, para que el contrato
// hable del mismo cuadro que el modelo dibuja.
function aCuadroGenerado(L: Layout, z: ZonaCaja, iw = 1024, ih = 1024) {
  const W = L.lienzo.ancho;
  const H = L.lienzo.alto;
  const s = Math.max(W / iw, H / ih);
  const ox = (iw - W / s) / 2;
  const oy = (ih - H / s) / 2;
  return {
    x: Math.round(((ox + ((z.x / 100) * W) / s) / iw) * 100),
    y: Math.round(((oy + ((z.y / 100) * H) / s) / ih) * 100),
    w: Math.round((((z.w / 100) * W) / s / iw) * 100),
    h: Math.round((((z.h / 100) * H) / s / ih) * 100),
  };
}

type Base = { L: Layout; escena: string; fondo: string; paleta: string[]; anguloTexto: string };

function parsePaleta(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string' && v.trim()) return v.split(/[\s,]+/).filter(Boolean);
  return [];
}

function parseCaja(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map(Number);
  if (!n.every((x) => Number.isFinite(x))) return null;
  return [n[0], n[1], n[2], n[3]];
}

function cajaCortada(caja: [number, number, number, number] | null): boolean {
  if (!caja) return true;
  const [x, y, w, h] = caja;
  return x <= 1.5 || y <= 1.5 || x + w >= 98.5 || y + h >= 98.5;
}

// Motivo de la clasificacion de la foto (foto compatible o no). Lo usa /eval para registrar la causa.
function motivoClasificacion(a: Partial<AnalisisFoto>): string {
  if (!a || a.ok !== true) return 'analisis_fallido';
  const caja = Array.isArray(a.caja) && a.caja.length === 4 ? (a.caja as [number, number, number, number]) : null;
  if (a.completo !== true) return caja && cajaCortada(caja) ? 'cortada_por_el_marco' : 'incompleto';
  if (a.calidad === 'mala') return 'calidad_mala';
  if (!caja) return 'sin_caja';
  if (cajaCortada(caja)) return 'cortada_por_el_marco';
  return 'ok';
}

function construirBase(layoutId: string, escena: string, paleta: string[], fondo?: string): Base | null {
  const L = LAYOUTS[layoutId];
  if (!L) return null;
  const anguloReq = L.angulo_camara || 'picado_suave';
  // La decoracion declarada por el layout la dibuja el motor (renderLayout), no el modelo de imagen.
  const escenaOk = escena || 'El producto en su ambiente natural de venta; luz natural y creíble';
  const fondoOk = fondo || 'El local del negocio a la hora de venta, luz natural de día, la mesa o el mostrador despejados';
  return {
    L,
    escena: escenaOk,
    fondo: fondoOk,
    paleta,
    anguloTexto: ANGULO_TEXTO[anguloReq] || ANGULO_TEXTO.picado_suave,
  };
}

function promptConContrato(o: { L: Layout; escena: string; paleta: string[]; anguloTexto: string; producto: string }): string {
  const p = aCuadroGenerado(o.L, o.L.zonas.producto);
  const libres = (o.L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(o.L, z));
  const frases: string[] = [];
  frases.push('Fotografía publicitaria profesional, cámara y luz creíbles.');
  frases.push('Escena: ' + o.escena + '.');
  frases.push(o.producto);
  frases.push('El producto se ve completo y grande, ocupando del ' + p.x + ' al ' + (p.x + p.w) + ' por ciento del ancho y del ' + p.y + ' al ' + (p.y + p.h) + ' por ciento del alto.');
  for (const z of libres) {
    frases.push('Del ' + z.x + ' al ' + (z.x + z.w) + ' por ciento del ancho y del ' + z.y + ' al ' + (z.y + z.h) + ' por ciento del alto, el fondo es liso y despejado.');
  }
  frases.push('La toma es con ' + o.anguloTexto + ', y el producto se ve a tamaño real.');
  frases.push('La paleta dominante es la del lugar; ' + (o.paleta.length ? o.paleta.join(', ') : 'los colores del negocio') + ' solo como acento.');
  return frases.join(' ');
}

// El contrato de fondo del layout, en los mismos porcentajes del cuadro cuadrado que usa
// promptEscenaDe. El director lo recibe para escribir "fondo" con la superficie y la banda
// tranquila donde el layout las necesita.
function contratoFondo(L: Layout): string {
  const p = aCuadroGenerado(L, L.zonas.producto);
  const libres = (L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(L, z));
  const f: string[] = [];
  f.push('El fondo se ve detrás de un layout con estas zonas (porcentajes del ancho y alto de una foto cuadrada).');
  f.push('Del ' + p.x + ' al ' + (p.x + p.w) + ' por ciento del ancho y del ' + p.y + ' al ' + (p.y + p.h) + ' por ciento del alto queda la superficie continua y despejada donde se posa el producto.');
  for (const z of libres) {
    f.push('Del ' + z.x + ' al ' + (z.x + z.w) + ' por ciento del ancho y del ' + z.y + ' al ' + (z.y + z.h) + ' por ciento del alto queda una zona tranquila y despejada para el texto o el logo del layout.');
  }
  f.push('Los objetos del ambiente se acomodan alrededor de esas zonas, en los bordes y las esquinas, y guardan proporción con el producto real que ocupará esa superficie (por ejemplo, el tamaño de un plato servido).');
  return f.join(' ');
}

// Escena de fondo para la foto compatible: el ambiente que decide el director de arte, con el
// lugar del producto despejado y las zonas de texto limpias. El producto no se pide: lo pone
// el motor con la foto real.
function promptEscenaDe(b: Base, motivo?: string): string {
  const p = aCuadroGenerado(b.L, b.L.zonas.producto);
  const libres = (b.L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(b.L, z));
  const frases: string[] = [];
  frases.push('Fotografía publicitaria profesional, cámara y luz creíbles.');
  frases.push('Ambiente: ' + b.fondo + '.');
  frases.push('La imagen muestra el lugar, la luz y los objetos de ese ambiente, sin el producto; del ' + p.x + ' al ' + (p.x + p.w) + ' por ciento del ancho y del ' + p.y + ' al ' + (p.y + p.h) + ' por ciento del alto queda la superficie despejada y limpia donde después se posa el producto, con espacio libre.');
  for (const z of libres) {
    frases.push('Del ' + z.x + ' al ' + (z.x + z.w) + ' por ciento del ancho y del ' + z.y + ' al ' + (z.y + z.h) + ' por ciento del alto, el fondo es liso y despejado.');
  }
  frases.push('El ambiente de ese lugar se ve alrededor de esas zonas.');
  frases.push('La toma está a la distancia de una foto de celular a un producto servido: la zona despejada tiene el tamaño real de ese producto y todo el ambiente guarda esa proporción.');
  frases.push('La toma es con ' + b.anguloTexto + ', a la altura de esa superficie.');
  frases.push('La paleta dominante es la del lugar; ' + (b.paleta.length ? b.paleta.join(', ') : 'los colores del negocio') + ' solo como acento.');
  if (motivo) frases.push('Corrige respecto del intento anterior: ' + motivo + '.');
  return frases.join(' ');
}

function promptRecrearDe(b: Base, descripcion: string, faltas?: string[], motivoEscena?: string): string {
  return promptConContrato({
    ...b,
    producto:
      'Recrea el producto de la foto de referencia con calidad profesional y un ángulo de cámara perfecto: ' +
      (descripcion || 'el producto de la referencia') +
      '. Conserva el mismo número de piezas, los mismos colores y, si hay empaque, el mismo texto de la etiqueta.' +
      (faltas && faltas.length ? ' Corrige respecto a la referencia: ' + faltas.join('; ') + '.' : '') +
      (motivoEscena ? ' Ajusta la escena respecto del intento anterior: ' + motivoEscena + '.' : ''),
  });
}

async function generarImg(prompt: string, foto: string | null, conteo: Conteo): Promise<string> {
  conteo.imagenes_generadas += 1;
  if (foto) conteo.imagenes_entrada += 1;
  const g = await generarImagen({ key: DASHSCOPE_API_KEY, prompt, ...(foto ? { image: foto } : {}) });
  return 'data:image/png;base64,' + g.b64;
}

type RevisionEscena = { ok: boolean; sem: boolean; val: ValidacionEscena | null; motivo: string; motivoPrompt: string; medicion: MedicionEscena };

async function validarEscenaContrato(
  foto: string,
  L: Layout,
  vacia: boolean,
  producto: string | undefined,
  ambiente: string,
  conLogo: boolean,
  tiempos: Record<string, number>,
  conteo: Conteo
): Promise<RevisionEscena> {
  const t = Date.now();
  const v = await validarEscena({
    key: DASHSCOPE_API_KEY,
    foto,
    zonaProducto: aCuadroGenerado(L, L.zonas.producto),
    zonasLibres: (L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(L, z)),
    vacia,
    producto,
    ambiente,
  });
  tiempos.validacion_ms = (tiempos.validacion_ms || 0) + (Date.now() - t);
  if (v.ok) contarUsoVL(conteo, v.uso);
  const tm = Date.now();
  const med = await medirLegibilidadEscena(foto, L, { logo: conLogo });
  tiempos.medicion_ms = (tiempos.medicion_ms || 0) + (Date.now() - tm);
  // La vision decide la estructura (una sola toma, producto en su zona). Si las zonas de texto
  // admiten un color legible sin velo lo mide el motor sobre los pixeles de la escena.
  const sem = v.ok && v.lienzo && v.zona_producto;
  const ok = sem && med.ok;
  if (v.ok && !ok) {
    const partes: string[] = [];
    if (!v.lienzo) partes.push('no llena el cuadro');
    if (!v.zona_producto) partes.push(vacia ? 'zona del producto no despejada' : 'producto fuera de su zona');
    for (const f2 of med.fallos) partes.push(f2);
    v.motivo = ((v.motivo ? v.motivo + ' ' : '') + '(' + partes.join('; ') + ')').slice(0, 300);
  }
  const motivo = ok ? '' : (v.ok ? v.motivo || 'sin motivo' : 'sin respuesta de la revisión');
  let motivoPrompt = '';
  if (!ok) {
    const mp: string[] = [];
    if (v.ok && v.motivo) mp.push(v.motivo);
    if (!med.ok) mp.push('las zonas de texto y logo tienen que quedar lisas y despejadas, de un solo tono');
    if (!v.ok) mp.push('no se pudo revisar la escena');
    motivoPrompt = mp.join('; ').slice(0, 300);
  }
  return { ok, sem, val: v.ok ? v : null, motivo, motivoPrompt, medicion: med };
}

// Genera la escena de fondo y la valida contra el contrato del layout; si falla, regenera una
// vez. Si dos veces falla la estructura (cuadro partido o zona del producto ocupada) no se
// compone; si solo queda el fondo de los textos irregular, se compone y el motor da legibilidad.
async function generarEscenaValidada(base: Base, L: Layout, conLogo: boolean, tiempos: Record<string, number>, conteo: Conteo, t0: number) {
  const te = Date.now();
  const validaciones: (ValidacionEscena | null)[] = [];
  const mediciones: MedicionEscena[] = [];
  let fondo = await generarImg(promptEscenaDe(base), null, conteo);
  let sv = await validarEscenaContrato(fondo, L, true, undefined, base.fondo, conLogo, tiempos, conteo);
  validaciones.push(sv.val);
  mediciones.push(sv.medicion);
  if (!sv.ok) {
    fondo = await generarImg(promptEscenaDe(base, sv.motivoPrompt || sv.motivo), null, conteo);
    sv = await validarEscenaContrato(fondo, L, true, undefined, base.fondo, conLogo, tiempos, conteo);
    validaciones.push(sv.val);
    mediciones.push(sv.medicion);
  }
  tiempos.escena_ms = Date.now() - te;
  if (!sv.ok && !sv.sem) {
    tiempos.total_ms = Date.now() - t0;
    return {
      error: NextResponse.json(
        {
          error: 'La escena generada no cumplió el contrato del layout dos veces (' + sv.motivo + '). No se compuso la pieza.',
          fase: 'escena_invalida',
          validaciones,
          mediciones,
          tiempos,
          costo: costoDe(conteo),
        },
        { status: 422 }
      ),
    };
  }
  return { fondo, validaciones, medicion: sv.medicion };
}

function origenDe(req: Request): string {
  try {
    return new URL(req.url).origin;
  } catch {
    return 'https://' + (process.env.VERCEL_URL || 'commybot.vercel.app');
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const fase = String(body.fase || '');
    if (fase === 'preparar') return await fasePreparar(req, body);
    if (fase === 'generar') return await faseGenerar(body);
    if (fase === 'recrear') return await faseRecrear(body);
    if (fase === 'respaldo') return await faseRespaldo(body);
    return NextResponse.json(
      { error: 'Falta fase: preparar, generar, recrear o respaldo. La página /componer las encadena sola.' },
      { status: 400 }
    );
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}

// Fase 1: /api/pieza (layout + textos) en paralelo con el analisis de la foto y la direccion
// de escena; luego recorte + luz + nitidez. Todo lo que no depende de generar imagen.
async function fasePreparar(req: Request, body: any) {
  const t0 = Date.now();
  const tiempos: Record<string, number> = {};
  const conteo = conteoNuevo();
  const contexto = String(body.contexto || '').trim();
  const foto = typeof body.foto === 'string' ? body.foto : '';
  if (!contexto) return NextResponse.json({ error: 'Falta el contexto de la promoción' }, { status: 400 });
  if (!foto.startsWith('data:image/')) return NextResponse.json({ error: 'Falta la foto del producto' }, { status: 400 });
  if (!DASHSCOPE_API_KEY) return NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 });

  const paleta = parsePaleta(body.paleta);
  const origin = origenDe(req);
  conteo.direccion_llamada += 1;

  const tPrep = Date.now();
  const [pz, analisisCrudo] = await Promise.all([
    fetch(origin + '/api/pieza', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contexto,
        giro: body.giro,
        tono: body.tono,
        brief: body.brief,
        anteriores: body.anteriores,
        layout: body.layout,
      }),
    })
      .then(async (r) => {
        let j: any = null;
        try { j = await r.json(); } catch {}
        return { ok: r.ok, j };
      })
      .catch(() => ({ ok: false, j: null })),
    analizarFotoProducto({ key: DASHSCOPE_API_KEY, foto, anguloRequerido: '' }),
  ]);
  let analisis: AnalisisFoto = analisisCrudo;

  if (!pz.ok || !pz.j || !pz.j.layout || !LAYOUTS[pz.j.layout]) {
    return NextResponse.json({ error: (pz.j && pz.j.error) || 'No se pudo elegir layout ni textos' }, { status: 502 });
  }
  const pieza = pz.j;
  const L: Layout = LAYOUTS[pieza.layout];
  // El director recibe el contrato del layout ya elegido para que su "fondo" respete las zonas
  // que después revisa la compuerta de escena.
  const csConceptos = await conceptos({
    key: DASHSCOPE_API_KEY,
    images: [foto],
    contexto,
    giro: String(body.giro || ''),
    tono: String(body.tono || ''),
    palette: paleta,
    brief: body.brief || null,
    productos: [],
    contrato: contratoFondo(L),
  }).catch(() => []);
  tiempos.preparacion_ms = Date.now() - tPrep;
  const anguloReq = L.angulo_camara || 'picado_suave';
  if (analisis.ok) contarUsoVL(conteo, analisis.uso);
  let motivoClas = motivoClasificacion(analisis as Partial<AnalisisFoto>);
  let recaja: { ok: boolean; completa: boolean; caja: number[] | null } | null = null;

  const tRec = Date.now();
  // La recreacion y la verificacion de fidelidad miran la foto completa mejorada: una caja
  // equivocada del analisis no debe dejar fuera parte del producto.
  const referencia = await recortarYMejorar(foto, null);
  // El contorno se mide sobre la foto completa: sus pixeles dan la caja real del producto, sin
  // depender de la caja que devolvio la vision.
  let contornoFull = await recortarContorno(referencia);
  if (contornoFull.ok && contornoFull.caja && contornoFull.caja[2] >= 92 && contornoFull.caja[3] >= 92) {
    // El contorno no separo nada: dejo como "producto" casi todo el cuadro. No sirve para recortar.
    contornoFull = { foto: referencia, ok: false, cobertura: contornoFull.cobertura, motivo: 'contorno_no_separa' };
  }
  const cajaContorno = contornoFull.ok && contornoFull.caja ? contornoFull.caja : null;
  if (cajaContorno && analisis.completo === true && !cajaCortada(cajaContorno)) {
    // El producto cabe entero en el cuadro segun sus pixeles: la caja de la vision estaba corta.
    analisis = { ...analisis, caja: cajaContorno };
    if (motivoClas === 'cortada_por_el_marco') motivoClas = 'ok';
  }

  if (motivoClas === 'cortada_por_el_marco' && analisis.completo === true && analisis.caja) {
    // Contradiccion: el analisis dice completo y la caja toca el borde del cuadro.
    // Se pide una vez la caja corregida que encierre todo el producto.
    const tRb = Date.now();
    const rb = await reboxProducto({ key: DASHSCOPE_API_KEY, foto, caja: analisis.caja as [number, number, number, number] });
    tiempos.recaja_ms = Date.now() - tRb;
    if (rb.ok) contarUsoVL(conteo, rb.uso);
    recaja = { ok: rb.ok, completa: rb.completa, caja: rb.caja ? [Math.round(rb.caja[0]), Math.round(rb.caja[1]), Math.round(rb.caja[2]), Math.round(rb.caja[3])] : null };
    if (rb.ok) {
      if (rb.caja) analisis = { ...analisis, caja: rb.caja };
      motivoClas = motivoClasificacion(analisis as Partial<AnalisisFoto>);
    }
  }
  if (motivoClas === 'ok' && !anguloCompatible(anguloReq, analisis.angulo)) motivoClas = 'angulo';

  const mejorada = await recortarYMejorar(foto, analisis.caja);
  let contorno = contornoFull;
  let cajaMejorada: [number, number, number, number] | null = null;
  if (contornoFull.ok) {
    // El recorte por contorno sale de la foto completa y su caja se mide en esos mismos pixeles.
    cajaMejorada = cajaContorno;
  } else if (analisis.caja && !cajaCortada(analisis.caja)) {
    // Solo se intenta el contorno sobre el recorte cuando la caja de la vision no toca el marco.
    contorno = await recortarContorno(mejorada);
    cajaMejorada = cajaEnRecorte(analisis.caja);
  }
  // Sin contorno confiable el producto no se integra por recorte: nunca se pega un rectangulo.
  if (motivoClas === 'ok' && (contorno.ok !== true || !cajaMejorada)) motivoClas = 'sin_recorte';
  const compatible = motivoClas === 'ok';
  tiempos.recorte_ms = Date.now() - tRec;

  const ambienteRespaldo = ['El local del negocio a la hora de venta, luz natural de día, la mesa o el mostrador despejados', body.giro ? 'giro ' + String(body.giro) : '', body.tono ? 'tono ' + String(body.tono) : ''].filter(Boolean).join('; ');
  const escenaFondo = csConceptos.length && csConceptos[0].fondo ? csConceptos[0].fondo : ambienteRespaldo;
  let escena = csConceptos.length ? csConceptos[0].escena : '';
  const escenaOrigen = escena ? 'director' : 'respaldo';
  const escenaDiagnostico = escena ? '' : String(ultimoDiagnosticoDirector || '').slice(0, 200);
  if (!escena) {
    const partes: string[] = ['El anuncio promete: "' + contexto.slice(0, 140) + '"'];
    if (body.giro) partes.push('un negocio de ' + String(body.giro));
    if (body.tono) partes.push('tono ' + String(body.tono));
    escena = partes.join('; ') + '. El local a la hora de venta, luz natural de día, la mesa o el mostrador del negocio';
  }
  tiempos.total_ms = Date.now() - t0;

  return NextResponse.json({
    fase: 'preparado',
    pieza,
    analisis,
    compatible,
    motivo_clasificacion: motivoClas,
    foto_mejorada: mejorada,
    foto_referencia: referencia,
    foto_contorno: contorno.ok ? contorno.foto : '',
    contorno: { ok: contorno.ok, cobertura: contorno.cobertura, caja: contorno.ok && contorno.caja ? contorno.caja : null, motivo: contorno.motivo || '' },
    caja_mejorada: cajaMejorada,
    escena,
    escena_fondo: escenaFondo,
    ...(recaja ? { recaja } : {}),
    escena_origen: escenaOrigen,
    escena_diagnostico: escenaDiagnostico,
    tiempos,
    costo: costoDe(conteo),
  });
}

type Contexto = {
  pieza: any;
  L: Layout;
  base: Base;
  analisis: Partial<AnalisisFoto> & { descripcion?: string; completo?: boolean };
  fotoMejorada: string;
  fotoReferencia: string;
  fotoContorno: string;
  contornoOk: boolean;
  fotoCaja: [number, number, number, number] | null;
  tiempos: Record<string, number>;
  conteo: Conteo;
  t0: number;
};

function leerContexto(body: any): Contexto | { error: NextResponse } {
  const pieza = body.pieza && typeof body.pieza === 'object' ? body.pieza : {};
  const L = LAYOUTS[String(pieza.layout || '')];
  if (!L) return { error: NextResponse.json({ error: 'Falta la pieza con su layout' }, { status: 400 }) };
  const fotoMejorada = typeof body.foto_mejorada === 'string' ? body.foto_mejorada : '';
  if (!fotoMejorada.startsWith('data:image/')) return { error: NextResponse.json({ error: 'Falta la foto preparada' }, { status: 400 }) };
  if (!DASHSCOPE_API_KEY) return { error: NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 }) };
  const base = construirBase(L.id, String(body.escena || ''), parsePaleta(body.paleta), String(body.escena_fondo || ''));
  if (!base) return { error: NextResponse.json({ error: 'Layout desconocido' }, { status: 400 }) };
  const analisis = body.analisis && typeof body.analisis === 'object' ? body.analisis : {};
  const fotoCaja = parseCaja(body.caja_mejorada);
  const fotoContorno = typeof body.foto_contorno === 'string' && body.foto_contorno.startsWith('data:image/') ? body.foto_contorno : fotoMejorada;
  const fotoReferencia = typeof body.foto_referencia === 'string' && body.foto_referencia.startsWith('data:image/') ? body.foto_referencia : fotoMejorada;
  const contornoOk = body.contorno_ok !== false;
  return { pieza, L, base, fotoReferencia, analisis, fotoMejorada, fotoContorno, fotoCaja, contornoOk, tiempos: {}, conteo: conteoNuevo(), t0: Date.now() };
}

// Fase 2: la recreacion con IA es la via principal. Se genera la escena con el producto
// recreado a partir de la foto de referencia, se verifica la fidelidad y se revisa el contrato.
async function faseGenerar(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, base, analisis, fotoReferencia, tiempos, conteo, t0 } = ctx;
  const conLogo = typeof body.logo === 'string' && body.logo.length > 0;
  const desc = String(analisis.descripcion || '');

  const t = Date.now();
  const candidata = await generarImg(promptRecrearDe(base, desc), fotoReferencia, conteo);
  tiempos.recreacion_ms = Date.now() - t;
  const tv = Date.now();
  const v = await verificarFidelidad({ key: DASHSCOPE_API_KEY, original: fotoReferencia, generada: candidata, completa: analisis.completo !== false });
  tiempos.verificacion_ms = Date.now() - tv;
  if (v.ok) contarUsoVL(conteo, v.uso);

  let valEscena: RevisionEscena | null = null;
  if (v.ok && v.fiel) {
    valEscena = await validarEscenaContrato(candidata, L, false, desc, base.fondo, conLogo, tiempos, conteo);
    if (valEscena.ok) {
      return componer(body, L, pieza, candidata, { ruta: 'recreada', intentos: 1, verificacion: v, fotoCaja: null, medicion: valEscena.medicion }, tiempos, conteo, t0);
    }
  }
  tiempos.total_ms = Date.now() - t0;
  return NextResponse.json({
    fase: 'reintento',
    intentos: 1,
    verificacion: v,
    validacion_escena: valEscena ? { ok: valEscena.ok, motivo: valEscena.motivo, motivo_prompt: valEscena.motivoPrompt, revisado: valEscena.val } : null,
    medicion_escena: valEscena ? valEscena.medicion : null,
    tiempos,
    costo: costoDe(conteo),
  });
}

// Fase 3: segundo y ultimo intento de recreacion; recibe el motivo de la revision anterior.
// Si la recreacion es fiel y la escena es una sola toma con el producto en su zona, se compone.
async function faseRecrear(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, base, analisis, fotoReferencia, tiempos, conteo, t0 } = ctx;
  const conLogo = typeof body.logo === 'string' && body.logo.length > 0;
  const desc = String(analisis.descripcion || '');
  const faltas = Array.isArray(body.faltas) ? body.faltas.map(String).filter(Boolean).slice(0, 6) : [];
  const motivoEscena = typeof body.motivo_escena === 'string' ? body.motivo_escena.trim().slice(0, 300) : '';
  const previos = body.intentos_previos === undefined ? 1 : Math.max(0, Number(body.intentos_previos) || 0);
  const intentosHechos = previos + 1;

  const t = Date.now();
  const candidata = await generarImg(promptRecrearDe(base, desc, faltas, motivoEscena), fotoReferencia, conteo);
  tiempos.recreacion_ms = Date.now() - t;
  const tv = Date.now();
  const v = await verificarFidelidad({ key: DASHSCOPE_API_KEY, original: fotoReferencia, generada: candidata, completa: analisis.completo !== false });
  tiempos.verificacion_ms = Date.now() - tv;
  if (v.ok) contarUsoVL(conteo, v.uso);

  let valEscena: RevisionEscena | null = null;
  if (v.ok && v.fiel) {
    valEscena = await validarEscenaContrato(candidata, L, false, desc, base.fondo, conLogo, tiempos, conteo);
    if (valEscena.sem) {
      return componer(body, L, pieza, candidata, { ruta: 'recreada', intentos: intentosHechos, verificacion: v, fotoCaja: null, medicion: valEscena.medicion }, tiempos, conteo, t0);
    }
  }
  tiempos.total_ms = Date.now() - t0;
  const completo = body.analisis && body.analisis.completo === true;
  const falloEscena = !!(v.ok && v.fiel && valEscena && !valEscena.sem);
  const motivoFallo = falloEscena ? 'La recreación fue fiel pero no cumplió el contrato de escena' : 'La recreación del producto no pasó la verificación de fidelidad';
  if (!completo) {
    return NextResponse.json(
      {
        error: motivoFallo + ', y la foto original está cortada. Sube otra foto del producto donde se vea completo.',
        fase: 'requiere_otra_foto',
        requiere_otra_foto: true,
        intentos: intentosHechos,
        verificacion: v,
        validacion_escena: valEscena ? { ok: valEscena.ok, motivo: valEscena.motivo, motivo_prompt: valEscena.motivoPrompt, revisado: valEscena.val } : null,
        medicion_escena: valEscena ? valEscena.medicion : null,
        tiempos,
        costo: costoDe(conteo),
      },
      { status: 422 }
    );
  }
  return NextResponse.json({
    fase: 'fidelidad_fallida',
    requiere_otra_foto: false,
    intentos: intentosHechos,
    verificacion: v,
    validacion_escena: valEscena ? { ok: valEscena.ok, motivo: valEscena.motivo, motivo_prompt: valEscena.motivoPrompt, revisado: valEscena.val } : null,
    medicion_escena: valEscena ? valEscena.medicion : null,
    tiempos,
    costo: costoDe(conteo),
  });
}

// Fase 4 (ultimo recurso, solo tras doble fallo de la recreacion y con foto completa): genera una
// escena nueva validada y compone con el recorte real de la foto. Sin contorno confiable no se
// pega nada: se pide otra foto.
async function faseRespaldo(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, base, fotoContorno, fotoCaja, contornoOk, tiempos, conteo, t0 } = ctx;
  const conLogo = typeof body.logo === 'string' && body.logo.length > 0;
  const verificacion = body.verificacion && typeof body.verificacion === 'object' ? (body.verificacion as VerificacionFidelidad) : null;
  const intentos = Math.max(1, Number(body.intentos_previos) || 1);
  if (!contornoOk || !fotoCaja) {
    tiempos.total_ms = Date.now() - t0;
    return NextResponse.json(
      {
        error: 'No se pudo separar el producto del fondo de la foto. Sube otra foto donde el producto se vea completo y con buena luz.',
        fase: 'requiere_otra_foto',
        requiere_otra_foto: true,
        intentos,
        verificacion,
        tiempos,
        costo: costoDe(conteo),
      },
      { status: 422 }
    );
  }
  const g = await generarEscenaValidada(base, L, conLogo, tiempos, conteo, t0);
  if ('error' in g) return g.error;
  return componer(body, L, pieza, fotoContorno, {
    ruta: 'original_mejorada_tras_fallo',
    intentos,
    verificacion,
    fotoCaja,
    fondo: g.fondo,
    medicion: g.medicion,
    aviso: verificacion && verificacion.fiel === true
      ? 'La recreación fue fiel pero no cumplió el contrato de escena; se compuso tu foto original mejorada sobre una escena nueva.'
      : 'La recreación no pasó la verificación de fidelidad; se compuso tu foto original mejorada sobre una escena nueva.',
  }, tiempos, conteo, t0);
}

async function componer(
  body: any,
  L: Layout,
  pieza: any,
  escenaFinal: string,
  extra: { ruta: string; intentos: number; verificacion: VerificacionFidelidad | null; aviso?: string; fotoCaja?: [number, number, number, number] | null; fondo?: string | null; medicion?: MedicionEscena | null },
  tiempos: Record<string, number>,
  conteo: Conteo,
  t0: number
) {
  const t = Date.now();
  const out = await renderLayout({
    layout: L,
    foto: escenaFinal,
    foto_caja: extra.fotoCaja || null,
    fondo: extra.fondo || null,
    logo: typeof body.logo === 'string' && body.logo ? body.logo : undefined,
    textos: pieza.textos || {},
    variante: typeof body.variante === 'string' && body.variante ? body.variante : undefined,
    paleta: body.paleta,
    fuentes: body.fuentes,
    tono: body.tono,
    familia_marca: body.familia_marca,
  });
  tiempos.composicion_ms = Date.now() - t;
  tiempos.total_ms = Date.now() - t0;

  return NextResponse.json({
    fase: 'final',
    pieza: { layout: pieza.layout, nombre: pieza.nombre, motivo: pieza.motivo, validos: pieza.validos, textos: pieza.textos, fallos: pieza.fallos },
    analisis: body.analisis || null,
    ruta: extra.ruta,
    intentos_recreacion: extra.intentos,
    verificacion: extra.verificacion,
    ...(extra.aviso ? { aviso: extra.aviso } : {}),
    modelo_imagen: MODELO_IMAGEN,
    ...(body.sin_imagen ? {} : { image: 'data:image/png;base64,' + out.png.toString('base64') }),
    ...(body.ver_escena ? { escena: extra.fondo || escenaFinal } : {}),
    ...(extra.medicion ? { medicion_escena: extra.medicion } : {}),
    reporte: out.reporte,
    tiempos,
    costo: costoDe(conteo),
  });
}
