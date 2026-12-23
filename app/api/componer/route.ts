import { NextResponse } from 'next/server';
import { LAYOUTS, renderLayout, anguloCompatible, type Layout, type ZonaCaja } from '@/lib/layout';
import { generarImagen, MODELO_IMAGEN } from '@/lib/qwen-imagen';
import { analizarFotoProducto, verificarFidelidad, validarEscena, validarEscenaVacia, reboxProducto, type AnalisisFoto, type VerificacionFidelidad, type ValidacionEscena, type Uso } from '@/lib/vision-producto';
import { recortarYMejorar, cajaEnRecorte, recortarContorno, comprimirJpeg, componerGuia, medirProducto } from '@/lib/foto-producto';
import { conceptos, ultimoDiagnosticoDirector } from '@/lib/director-arte';
import { acomodosDe, mapaDeImagen, evaluarAcomodo, overlayMapa } from '@/lib/acomodos';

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

// Las imágenes se generan a 1024x1280 (4:5, el mismo alto/ancho que el lienzo de los layouts):
// así los porcentajes del contrato son los del lienzo y renderLayout no recorta nada. Para un
// layout cuadrado (1:1), aCuadroGenerado convierte a la zona central del cuadro generado.
const GEN_W = 1024;
const GEN_H = 1280;
const GEN_SIZE = GEN_W + 'x' + GEN_H;

function aCuadroGenerado(L: Layout, z: ZonaCaja, iw = GEN_W, ih = GEN_H) {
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

// El contrato de fondo del layout, en los mismos porcentajes (1024x1280) que usan
// promptEscenaDe y promptRecrearDe. El director lo recibe para escribir "fondo" con la superficie y la banda
// tranquila donde el layout las necesita.
function contratoFondo(): string {
  return 'El campo "fondo" describe únicamente el ambiente vacío del local: paredes lisas y limpias, ventanas, puertas, sillas, plantas o adornos simples en bordes y esquinas, y la mesa o mostrador completamente despejados y continuos. En ese fondo no se ven productos, alimentos, bebidas, platos, empaques, letreros, carteles, logotipos ni texto. No menciones esos elementos en el texto del fondo, ni siquiera para negarlos; describe solo lo que sí se ve en el local vacío.';
}

// Limpia el ambiente que escribio el director para la escena vacia: quita menciones a platos,
// producto, comida o bebida que el modelo de imagen podria convertir en objetos reales.
function limpiarFondoParaEscena(fondo: string): string {
  let t = String(fondo || '');
  t = t.replace(/\b(?:bajo|sobre|con|sin|para|del|el|la|los|las|un|una)\s+(?:el\s+|la\s+|los\s+|las\s+|un\s+|una\s+)?(?:plato|platos|producto|productos|comida|comidas|alimento|alimentos|bebida|bebidas|vaso|vasos|taza|tazas|bandeja|bandejas)\b/gi, ' ');
  t = t.replace(/\b(?:plato|platos|producto|productos|comida|comidas|alimento|alimentos|bebida|bebidas|vaso|vasos|taza|tazas|bandeja|bandejas|servido|servida|servidos)\b/gi, ' ');
  t = t.replace(/\s{2,}/g, ' ').replace(/\s+([,.;])/g, '$1').trim();
  return (t || 'paredes limpias, ventanas, sillas y plantas en las esquinas, mesa despejada').slice(0, 360);
}

// Escena de fondo para la foto compatible: el ambiente que decide el director de arte, con el
// lugar del producto despejado y las zonas de texto limpias. El producto no se pide: lo pone
// el motor con la foto real.
function promptEscenaDe(b: Base, motivo?: string): string {
  const frases: string[] = [];
  const fondo = limpiarFondoParaEscena(b.fondo);
  frases.push('Fotografía publicitaria profesional, cámara y luz creíbles.');
  frases.push('Ambiente: ' + fondo + '.');
  frases.push('La imagen muestra el interior del local ambientado así: solo el lugar, la luz natural y los objetos del ambiente.');
  frases.push('La mesa o mostrador se ve completamente vacía, limpia y continua, con la superficie lisa despejada de borde a borde y sin nada encima.');
  frases.push('Las paredes se ven lisas y limpias, sin letreros ni texto.');
  frases.push('Los objetos del ambiente (sillas, plantas, adornos) quedan en los bordes y las esquinas, sin tapar la superficie despejada.');
  frases.push('La toma está a la distancia de una foto de celular tomada desde el asiento de un comensal frente a la mesa: la superficie despejada tiene el tamaño real que se ve ahí y todo el ambiente guarda esa proporción.');
  frases.push('La toma es con ' + b.anguloTexto + ', a la altura de esa superficie.');
  frases.push('La paleta dominante es la del lugar; ' + (b.paleta.length ? b.paleta.join(', ') : 'los colores del negocio') + ' solo como acento.');
  if (motivo) frases.push('Intento corregido: la mesa se ve completamente vacía, sin ningún objeto encima, y las paredes lisas y limpias, sin letreros ni texto.');
  return frases.join(' ');
}

// Recreacion con dos imagenes: Imagen 1 = foto de referencia del producto, Imagen 2 = escena
// del anuncio ya generada (con la zona del producto despejada). El encuadre y la escala salen
// de la escena; el producto se toma de la referencia y se coloca en la zona del layout.
function promptRecrearDe(b: Base, descripcion: string, faltas?: string[], motivoEscena?: string): string {
  const frases: string[] = [];
  frases.push('Fotografía publicitaria profesional, cámara y luz creíbles.');
  frases.push('Imagen 1 es la foto de referencia del producto. Imagen 2 es la escena del anuncio, sin producto.');
  frases.push(
    'Recrea el producto de Imagen 1 dentro de la escena de Imagen 2, integrado a la mesa con su sombra de contacto y con el ángulo de cámara de la escena: ' +
      (descripcion || 'el producto de la referencia') +
      '. Conserva el mismo número de piezas, los mismos colores y, si hay empaque, el mismo texto de la etiqueta.'
  );
  frases.push('El resto de la escena de Imagen 2 queda igual; el producto queda completo y con tamaño real coherente con la escena.');
  frases.push('La toma es con ' + b.anguloTexto + ', a tamaño real.');
  frases.push('La paleta dominante es la del lugar; ' + (b.paleta.length ? b.paleta.join(', ') : 'los colores del negocio') + ' solo como acento.');
  if (faltas && faltas.length) frases.push('Corrige respecto a la referencia: ' + faltas.join('; ') + '.');
  if (motivoEscena) frases.push('Ajusta la escena respecto del intento anterior: ' + motivoEscena + '.');
  return frases.join(' ');
}

async function generarImg(prompt: string, foto: string | string[] | null, conteo: Conteo): Promise<string> {
  conteo.imagenes_generadas += 1;
  if (foto) conteo.imagenes_entrada += Array.isArray(foto) ? foto.length : 1;
  const g = await generarImagen({ key: DASHSCOPE_API_KEY, prompt, size: GEN_SIZE, ...(foto ? { image: foto } : {}) });
  return 'data:image/png;base64,' + g.b64;
}

type EntradaMedida = {
  textos: Record<string, string>;
  logo?: string;
  paleta?: string[] | string;
  fuentes?: { exhibicion?: string; apoyo?: string };
  tono?: string;
  familia_marca?: string;
  variante?: string;
};

type RevisionTexto = { id: string; contraste: number; umbral: number; color: string; velo: boolean };
type RevisionEscena = {
  ok: boolean;
  sem: boolean;
  val: ValidacionEscena | null;
  motivo: string;
  motivoPrompt: string;
  overlay?: string | null;
  revision: {
    velos: string[];
    textos: RevisionTexto[];
    logo: { version?: string; contraste?: number; umbral?: number; velo?: boolean } | null;
    fallos: string[];
    ok: boolean;
  };
};

function entradaMedida(body: any, pieza: any): EntradaMedida {
  return {
    textos: (pieza && pieza.textos) || {},
    logo: typeof body.logo === 'string' && body.logo ? body.logo : undefined,
    paleta: body.paleta,
    fuentes: body.fuentes,
    tono: body.tono,
    familia_marca: body.familia_marca,
    variante: typeof body.variante === 'string' && body.variante ? body.variante : undefined,
  };
}

type ContrasteEscena = {
  zonasTexto: ZonaCaja[];
  velos: string[];
  textos: RevisionTexto[];
  logo: RevisionEscena['revision']['logo'];
  fallos: string[];
  ok: boolean;
};

async function medirEscena(L: Layout, foto: string, medida: EntradaMedida, tiempos: Record<string, number>): Promise<ContrasteEscena> {
  const tm = Date.now();
  let velos: string[] = [];
  let textosRev: RevisionTexto[] = [];
  let logoRev: RevisionEscena['revision']['logo'] = null;
  let fallosRender: string[] = [];
  let renderOk = false;
  const zonasTexto: ZonaCaja[] = [];
  try {
    const out = await renderLayout({
      layout: L,
      foto,
      foto_caja: null,
      fondo: null,
      textos: medida.textos,
      logo: medida.logo,
      paleta: medida.paleta,
      fuentes: medida.fuentes,
      tono: medida.tono,
      familia_marca: medida.familia_marca,
      variante: medida.variante,
    });
    const rep = out.reporte;
    textosRev = rep.textos.map((m) => ({ id: m.id, contraste: m.contraste, umbral: m.umbral, color: m.color, velo: m.velo }));
    for (const m of rep.textos) {
      if (m.caja && m.caja.w > 0 && m.caja.h > 0) {
        zonasTexto.push({
          x: (m.caja.x / L.lienzo.ancho) * 100,
          y: (m.caja.y / L.lienzo.alto) * 100,
          w: (m.caja.w / L.lienzo.ancho) * 100,
          h: (m.caja.h / L.lienzo.alto) * 100,
        });
      }
      if (!m.velo) continue;
      const z = L.zonas.textos[m.id];
      const forzado = !!(z && z.velo && !z.velo.solo_si_contraste_bajo);
      if (!forzado) velos.push(m.id);
    }
    logoRev = rep.logo
      ? { version: rep.logo.version, contraste: rep.logo.contraste, umbral: rep.logo.umbral, velo: !!rep.logo.velo }
      : null;
    if (rep.logo && rep.logo.presente && rep.logo.w > 0 && rep.logo.h > 0) {
      zonasTexto.push({
        x: (rep.logo.x / L.lienzo.ancho) * 100,
        y: (rep.logo.y / L.lienzo.alto) * 100,
        w: (rep.logo.w / L.lienzo.ancho) * 100,
        h: (rep.logo.h / L.lienzo.alto) * 100,
      });
    }
    if (rep.logo && rep.logo.velo) velos.push('logo');
    // La compuerta de imagen solo juzga el contraste (lo que depende de la escena). Otros
    // fallos del reporte (largo de un texto, etc.) se arreglan en su propio paso.
    const malos = rep.textos.filter((m) => m.contraste < m.umbral).map((m) => m.id + ': ' + m.contraste + ' < ' + m.umbral);
    const logoMalo = rep.logo && rep.logo.presente && (rep.logo.contraste ?? 99) < (rep.logo.umbral ?? 3) ? ['logo: ' + rep.logo.contraste + ' < ' + (rep.logo.umbral ?? 3)] : [];
    fallosRender = (Array.isArray(rep.fallos) ? rep.fallos.map(String) : []).filter((f) => !/^contraste /.test(f)).concat(malos, logoMalo);
    renderOk = malos.length === 0 && logoMalo.length === 0;
  } catch {
    fallosRender = ['error_al_medir'];
    renderOk = false;
  }
  tiempos.medicion_ms = (tiempos.medicion_ms || 0) + (Date.now() - tm);

  return { zonasTexto, velos, textos: textosRev, logo: logoRev, fallos: fallosRender, ok: renderOk };
}

async function validarEscenaContrato(
  foto: string,
  L: Layout,
  vacia: boolean,
  producto: string | undefined,
  ambiente: string,
  medida: EntradaMedida,
  tiempos: Record<string, number>,
  conteo: Conteo
): Promise<RevisionEscena> {
  // El contraste lo decide el propio renderLayout: se compone de prueba con esta imagen y se
  // lee su reporte. De ahi salen tambien las cajas reales de los textos y el logo.
  const r = await medirEscena(L, foto, medida, tiempos);
  const t = Date.now();
  const v = await validarEscena({
    key: DASHSCOPE_API_KEY,
    foto,
    zonaProducto: aCuadroGenerado(L, L.zonas.producto),
    zonasLibres: (L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(L, z)),
    zonasTexto: r.zonasTexto.map((z) => aCuadroGenerado(L, z)),
    vacia,
    producto,
    ambiente,
  });
  tiempos.validacion_ms = (tiempos.validacion_ms || 0) + (Date.now() - t);
  if (v.ok) contarUsoVL(conteo, v.uso);

  // La vision decide la estructura: una sola toma; en la escena vacia la zona del producto
  // despejada; en la recreacion el producto entero y sin invadir las zonas de texto y logo.
  const sem = v.ok && v.lienzo && v.zona_producto;
  const ok = sem && r.ok;
  if (v.ok && !ok) {
    const partes: string[] = [];
    if (!v.lienzo) partes.push('no llena el cuadro');
    if (!v.zona_producto) {
      if (vacia) partes.push('zona del producto no despejada');
      else {
        if (v.producto_completo === false) partes.push('producto incompleto');
        if (v.libre_zonas === false) partes.push('producto sobre zona de texto o logo');
        if (v.producto_completo !== false && v.libre_zonas !== false) partes.push('producto fuera de su lugar');
      }
    }
    if (!r.ok) partes.push('contraste: ' + (r.fallos.join(', ') || 'sin medicion'));
    v.motivo = ((v.motivo ? v.motivo + ' ' : '') + '(' + partes.join('; ') + ')').slice(0, 300);
  }
  const motivo = ok ? '' : (v.ok ? v.motivo || 'sin motivo' : 'sin respuesta de la revisión');
  // Al reintento de escena solo va lo que depende de la imagen. El contraste no se pide al
  // generador: lo resuelve el render con color o velo.
  let motivoPrompt = '';
  if (!ok) {
    const mp: string[] = [];
    if (!v.ok) mp.push('no se pudo revisar la escena');
    else {
      if (!v.lienzo) mp.push('la imagen es una sola toma continua que llena todo el cuadro, sin franjas ni bloques');
      if (!v.zona_producto) {
        const obs = String(v.motivo || '').replace(/\s+/g, ' ').trim();
        if (vacia) mp.push('la zona del producto debe verse como superficie de mesa vacía y despejada' + (obs ? '; en el intento anterior: ' + obs : ''));
        else {
          let falta = 'el producto se ve completo y libre de las zonas de texto y logo';
          if (v.producto_completo === false && v.libre_zonas === false) falta = 'el producto se ve completo dentro del cuadro y queda libre de las zonas de texto y logo';
          else if (v.producto_completo === false) falta = 'el producto se ve completo dentro del cuadro';
          else if (v.libre_zonas === false) falta = 'el producto queda libre de las zonas de texto y logo';
          mp.push(falta + (obs ? '; en el intento anterior: ' + obs : ''));
        }
      }
    }
    motivoPrompt = mp.join('; ').slice(0, 300);
  }
  const revision = { velos: r.velos, textos: r.textos, logo: r.logo, fallos: r.fallos, ok: r.ok };
  return { ok, sem, val: v.ok ? v : null, motivo, motivoPrompt, revision };
}

function ajusteGuia(zona: ZonaCaja, cajaPrev: number[] | null): { escala: number; offX: number; offY: number } {
  let escala = 0.55;
  let offX = 0;
  let offY = 0;
  if (cajaPrev && cajaPrev.length === 4 && cajaPrev.every((v) => Number.isFinite(Number(v)))) {
    const px = Number(cajaPrev[0]);
    const py = Number(cajaPrev[1]);
    const pw = Math.max(1, Number(cajaPrev[2]));
    const ph = Math.max(1, Number(cajaPrev[3]));
    const k = Math.min(1, (zona.w * 0.92) / pw, (zona.h * 0.92) / ph);
    if (k < 1) escala = Math.max(0.28, 0.55 * k);
    const zcx = zona.x + zona.w / 2;
    const zcy = zona.y + zona.h / 2;
    const cx = px + pw / 2;
    const cy = py + ph / 2;
    offX = Math.max(-zona.w * 0.2, Math.min(zona.w * 0.2, zcx - cx));
    offY = Math.max(-zona.h * 0.2, Math.min(zona.h * 0.2, zcy - cy));
  }
  return { escala, offX, offY };
}

// Compuerta de la recreacion: no le pregunta a la vision. Compara la recreacion contra la
// escena vacia de la que salio, localiza ahi el producto por diferencia y revisa con esa
// silueta que quede entero dentro del cuadro y que no invada las cajas reales de los textos y
// el logo. El contraste sale del mismo render de prueba que usa la escena vacia.
async function validarRecreacion(
  candidata: string,
  escena: string,
  L: Layout,
  medida: EntradaMedida,
  tiempos: Record<string, number>
): Promise<RevisionEscena> {
  const r = await medirEscena(L, candidata, medida, tiempos);
  const t = Date.now();
  const m = await medirProducto(candidata, escena, r.zonasTexto.map((z) => aCuadroGenerado(L, z)), L.zonas.producto);
  tiempos.medicion_ms = (tiempos.medicion_ms || 0) + (Date.now() - t);
  const completo = m.ok && m.completo;
  const libre = m.ok && m.libre;
  const zc = L.zonas.producto;
  const tol = 2;
  const enZona = m.ok && !!m.caja && m.caja[0] >= zc.x - tol && m.caja[1] >= zc.y - tol && m.caja[0] + m.caja[2] <= zc.x + zc.w + tol && m.caja[1] + m.caja[3] <= zc.y + zc.h + tol;
  const sem = m.ok && completo && libre && enZona;
  const ok = sem && r.ok;
  const partes: string[] = [];
  if (!m.ok) partes.push(m.motivo || 'no se pudo medir el producto en la recreación');
  else {
    if (!completo) partes.push('producto cortado por el borde del cuadro');
    if (!libre) partes.push('producto sobre la zona de texto o logo');
    if (!enZona) partes.push('producto fuera de la posición del layout');
  }
  if (!r.ok) partes.push('contraste: ' + (r.fallos.join(', ') || 'sin medicion'));
  const motivo = ok ? '' : (partes.join('; ') || 'sin motivo');
  let motivoPrompt = '';
  if (!ok) {
    const mp: string[] = [];
    if (!m.ok) mp.push('el producto se ve completo y libre de las zonas de texto y logo');
    else {
      if (!completo) mp.push('el producto se ve completo dentro del cuadro, sin tocar los bordes');
      if (!libre) mp.push('el producto queda libre de las zonas de texto y logo');
      if (!enZona) mp.push('el producto queda dentro de la zona del layout del ' + zc.x + ' al ' + (zc.x + zc.w) + ' por ciento del ancho y del ' + zc.y + ' al ' + (zc.y + zc.h) + ' por ciento del alto');
    }
    motivoPrompt = mp.join('; ').slice(0, 300);
  }
  const val: ValidacionEscena = {
    ok: m.ok,
    lienzo: true,
    zona_producto: sem,
    producto_completo: completo,
    libre_zonas: libre,
    caja: m.caja,
    motivo: ok ? '' : partes.join('; '),
    uso: { prompt_tokens: 0, completion_tokens: 0 },
    ms: m.ms,
  };
  const revision = { velos: r.velos, textos: r.textos, logo: r.logo, fallos: r.fallos, ok: r.ok };
  return { ok, sem, val, motivo, motivoPrompt, revision, overlay: m.overlay || null };
}

// La recreacion se acepta tal cual cuando pasa la compuerta (producto entero y libre de
// las zonas de texto y logo). No se recorta ni se recompone la toma.
function reencuadrarYValidar(
  candidata: string,
  val: RevisionEscena | null
): { ok: boolean; foto: string | null; revision: RevisionEscena['revision'] | null; val: RevisionEscena | null } {
  if (!val) return { ok: false, foto: null, revision: null, val: null };
  if (val.ok) return { ok: true, foto: candidata, revision: val.revision, val };
  return { ok: false, foto: null, revision: null, val };
}

// Genera la escena del anuncio sin producto a 1024x1280 y la valida contra el contrato del
// layout; si la primera no pasa, regenera una vez. Para seguir solo se exige que la imagen sea
// una sola toma continua (lienzo) en alguno de los intentos: si la zona del producto quedo con
// algo encima, la recreacion con dos imagenes todavia puede resolverlo y la compuerta final
// decide. El contraste lo garantiza el render (color neutro o velo).
async function generarEscenaValidada(base: Base, L: Layout, medida: EntradaMedida, tiempos: Record<string, number>, conteo: Conteo, t0: number) {
  const te = Date.now();
  const validaciones: (ValidacionEscena | null)[] = [];
  const revisiones: RevisionEscena['revision'][] = [];
  const intentos: { fondo: string; sv: RevisionEscena }[] = [];
  let fondo = await generarImg(promptEscenaDe(base), null, conteo);
  let sv = await validarEscenaContrato(fondo, L, true, undefined, base.fondo, medida, tiempos, conteo);
  validaciones.push(sv.val);
  revisiones.push(sv.revision);
  intentos.push({ fondo, sv });
  if (!sv.ok) {
    fondo = await generarImg(promptEscenaDe(base, sv.motivoPrompt), null, conteo);
    sv = await validarEscenaContrato(fondo, L, true, undefined, base.fondo, medida, tiempos, conteo);
    validaciones.push(sv.val);
    revisiones.push(sv.revision);
    intentos.push({ fondo, sv });
  }
  tiempos.escena_ms = Date.now() - te;
  const bueno = intentos.find((x) => x.sv.ok);
  if (bueno) return { fondo: bueno.fondo, validaciones, revision: bueno.sv.revision, aviso: '' };
  const continuo = [...intentos].reverse().find((x) => x.sv.sem) || [...intentos].reverse().find((x) => x.sv.val && x.sv.val.lienzo);
  if (!continuo) {
    return {
      error: 'La escena generada no cumplió el encuadre del layout dos veces (' + (sv.motivo || 'sin motivo') + ').',
      validaciones,
      revisiones,
    };
  }
  return {
    fondo: continuo.fondo,
    validaciones,
    revision: continuo.sv.revision,
    aviso: 'La escena vacía no quedó despejada en su zona (' + (sv.motivo || 'sin motivo') + '); se intentó la recreación encima.',
  };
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
    contrato: contratoFondo(),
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
  // La referencia que se le manda al modelo de imagen y a la verificacion es el producto
  // recortado a su caja real: el encuadre original no debe arrastrar la composicion.
  let fotoReferencia = referencia;
  if (contornoFull.ok && contornoFull.caja) {
    const recortada = await recortarYMejorar(foto, contornoFull.caja);
    if (recortada && recortada.startsWith('data:image/')) fotoReferencia = recortada;
  }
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
    foto_original: referencia,
    foto_referencia: fotoReferencia,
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
  fotoOriginal: string;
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
  const fotoOriginal = typeof body.foto_original === 'string' && body.foto_original.startsWith('data:image/') ? body.foto_original : fotoMejorada;
  const contornoOk = body.contorno_ok !== false;
  return { pieza, L, base, fotoReferencia, fotoOriginal, analisis, fotoMejorada, fotoContorno, fotoCaja, contornoOk, tiempos: {}, conteo: conteoNuevo(), t0: Date.now() };
}

// Fase 2: escena unica sin producto (validada), primera recreacion con la foto de referencia
// y, si la fidelidad pasa, composicion con el acomodo elegido por mapa de detalle.
async function generarEscenaUnica(base: Base, tiempos: Record<string, number>, conteo: Conteo): Promise<{ ok: boolean; fondo: string; val: ValidacionEscena; motivo: string; intentos: number }> {
  const te = Date.now();
  const intentos: { fondo: string; val: ValidacionEscena; motivo: string; ok: boolean }[] = [];
  for (let i = 0; i < 2; i++) {
    const motivoPrev = i > 0 ? intentos[i - 1].motivo : '';
    const fondo = await generarImg(promptEscenaDe(base, i > 0 ? motivoPrev : undefined), null, conteo);
    const tv = Date.now();
    const val = await validarEscenaVacia({ key: DASHSCOPE_API_KEY, foto: fondo });
    tiempos.validacion_ms = (tiempos.validacion_ms || 0) + (Date.now() - tv);
    if (val.ok) contarUsoVL(conteo, val.uso);
    const ok = !!val.ok && val.lienzo && val.zona_producto;
    const motivo = ok ? '' : (val.motivo || (!val.ok ? 'sin respuesta de la revisión' : !val.lienzo ? 'no llena el cuadro' : 'contiene comida o texto ajeno'));
    intentos.push({ fondo, val, motivo, ok });
    if (ok) break;
  }
  tiempos.escena_ms = (tiempos.escena_ms || 0) + (Date.now() - te);
  const bueno = intentos.find((x) => x.ok);
  const ultimo = intentos[intentos.length - 1];
  return {
    ok: !!bueno,
    fondo: bueno ? bueno.fondo : ultimo.fondo,
    val: bueno ? bueno.val : ultimo.val,
    motivo: bueno ? '' : ultimo.motivo,
    intentos: intentos.length,
  };
}

// Analiza la imagen con el mapa de detalle/contraste y prueba los acomodos del layout.
// No usa contorno del producto ni resta contra la escena vacia: la caja aproximada sale del
// mapa de detalle y solo sirve para penalizar choques.
async function componerConAcomodo(
  body: any,
  L: Layout,
  pieza: any,
  foto: string,
  medida: EntradaMedida,
  tiempos: Record<string, number>
) {
  const tm = Date.now();
  const mapa = await mapaDeImagen(foto, L.lienzo.ancho, L.lienzo.alto);
  tiempos.mapa_ms = (tiempos.mapa_ms || 0) + (Date.now() - tm);
  const ops = acomodosDe(L);
  const medidaBase = { ...medida, variante: undefined };
  const evals: any[] = [];
  let mejor: any = null;
  let seg: any = null;
  const tSel = Date.now();
  for (const op of ops) {
    const r = await medirEscena(op.layout, foto, medidaBase, tiempos);
    const fatales = (r.fallos || []).filter((f) => /^(encimado|fuera de margen|no cabe|falta texto|no se pudo)/.test(f));
    const valido = r.ok && fatales.length === 0;
    const ev = evaluarAcomodo(mapa, r.zonasTexto, op.seguridad);
    const cand = { op, r, ev, valido };
    evals.push({
      id: op.id,
      nombre: op.nombre,
      seguridad: op.seguridad,
      valido,
      puntaje: ev.puntaje,
      colision: ev.colision,
      detalle: ev.detalle,
      silencio: ev.silencio,
      contraste_ok: r.ok,
      fallos: fatales,
    });
    if (op.seguridad) {
      if (!seg || (valido && !seg.valido) || (valido === seg.valido && ev.puntaje > seg.ev.puntaje)) seg = cand;
    } else if (valido && (!mejor || ev.puntaje > mejor.ev.puntaje)) {
      mejor = cand;
    }
  }
  tiempos.seleccion_ms = (tiempos.seleccion_ms || 0) + (Date.now() - tSel);
  let elegido: any = null;
  // Preferir siempre la mejor variante valida que no sea la de seguridad; la seguridad
  // solo es respaldo cuando ninguna variante normal pasa.
  if (mejor) elegido = mejor;
  if (!elegido && seg && seg.r.ok) elegido = seg;
  if (!elegido && seg) elegido = seg;
  if (!elegido) elegido = { op: ops[0], r: null, ev: { puntaje: 0, colision: 0, detalle: 1, silencio: 0 }, valido: false };
  const out = await renderLayout({
    layout: elegido.op.layout,
    foto,
    foto_caja: null,
    fondo: null,
    logo: medida.logo,
    textos: pieza.textos || {},
    paleta: medida.paleta,
    fuentes: medida.fuentes,
    tono: medida.tono,
    familia_marca: medida.familia_marca,
  });
  const tOv = Date.now();
  const overlay = await overlayMapa(foto, mapa, elegido.r ? elegido.r.zonasTexto : [], L.lienzo.ancho, L.lienzo.alto);
  tiempos.overlay_ms = (tiempos.overlay_ms || 0) + (Date.now() - tOv);
  const revision = elegido.r
    ? { velos: elegido.r.velos, textos: elegido.r.textos, logo: elegido.r.logo, fallos: elegido.r.fallos, ok: elegido.r.ok }
    : null;
  return {
    png: out.png,
    reporte: out.reporte,
    revision,
    overlay,
    mapa: { cols: mapa.cols, rows: mapa.rows, caja_aprox: mapa.cajaAprox, caja_origen: mapa.cajaOrigen },
    variantes: evals,
    acomodo: {
      id: elegido.op.id,
      nombre: elegido.op.nombre,
      seguridad: elegido.op.seguridad,
      puntaje: elegido.ev.puntaje,
      colision: elegido.ev.colision,
      detalle: elegido.ev.detalle,
      silencio: elegido.ev.silencio,
    },
    sinVariante: !mejor && !seg,
  };
}

async function faseGenerar(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, base, analisis, fotoReferencia, fotoOriginal, tiempos, conteo, t0 } = ctx;
  const desc = String(analisis.descripcion || '');

  const esc = await generarEscenaUnica(base, tiempos, conteo);
  if (!esc.ok) {
    return componer(body, L, pieza, fotoOriginal, {
      ruta: 'foto_original',
      intentos: 0,
      verificacion: null,
      respaldo: true,
      aviso: 'La escena vacía no pasó la validación (' + esc.motivo + '); se compone tu foto original mejorada a sangre con los textos del layout.',
      escena_validacion: esc.val,
      escena_intentos: esc.intentos,
    }, tiempos, conteo, t0);
  }

  const t = Date.now();
  const candidata = await generarImg(promptRecrearDe(base, desc), [fotoReferencia, esc.fondo], conteo);
  tiempos.recreacion_ms = Date.now() - t;
  const tv = Date.now();
  const v = await verificarFidelidad({
    key: DASHSCOPE_API_KEY,
    original: fotoReferencia,
    generada: candidata,
    completa: analisis.completo !== false,
    escena: esc.fondo,
    producto: desc,
  });
  tiempos.verificacion_ms = Date.now() - tv;
  if (v.ok) contarUsoVL(conteo, v.uso);

  if (v.ok && v.fiel) {
    return componer(body, L, pieza, candidata, { ruta: 'recreada', intentos: 1, verificacion: v, escena_intentos: esc.intentos }, tiempos, conteo, t0);
  }
  tiempos.total_ms = Date.now() - t0;
  return NextResponse.json({
    fase: 'reintento',
    intentos: 1,
    escena_intentos: esc.intentos,
    verificacion: v,
    candidata: await comprimirJpeg(candidata, GEN_H, 88),
    escena_vacia: await comprimirJpeg(esc.fondo, GEN_H, 88),
    tiempos,
    costo: costoDe(conteo),
  });
}

async function faseRecrear(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, base, analisis, fotoReferencia, fotoOriginal, tiempos, conteo, t0 } = ctx;
  const desc = String(analisis.descripcion || '');
  const faltas = Array.isArray(body.faltas) ? body.faltas.map(String).filter(Boolean).slice(0, 6) : [];
  const motivoEscena = typeof body.motivo_escena === 'string' ? body.motivo_escena.trim().slice(0, 300) : '';
  const previos = body.intentos_previos === undefined ? 1 : Math.max(0, Number(body.intentos_previos) || 0);
  const intentosHechos = previos + 1;

  let escena = typeof body.escena_vacia === 'string' && body.escena_vacia.startsWith('data:image/') ? body.escena_vacia : '';
  if (!escena) {
    const esc = await generarEscenaUnica(base, tiempos, conteo);
    if (!esc.ok) {
      return componer(body, L, pieza, fotoOriginal, {
        ruta: 'foto_original',
        intentos: intentosHechos,
        verificacion: null,
        respaldo: true,
        aviso: 'La escena vacía no pasó la validación (' + esc.motivo + '); se compone tu foto original mejorada a sangre con los textos del layout.',
        escena_validacion: esc.val,
        escena_intentos: esc.intentos,
      }, tiempos, conteo, t0);
    }
    escena = esc.fondo;
  }

  const t = Date.now();
  const candidata = await generarImg(promptRecrearDe(base, desc, faltas, motivoEscena), [fotoReferencia, escena], conteo);
  tiempos.recreacion_ms = (tiempos.recreacion_ms || 0) + (Date.now() - t);
  const tv = Date.now();
  const v = await verificarFidelidad({
    key: DASHSCOPE_API_KEY,
    original: fotoReferencia,
    generada: candidata,
    completa: analisis.completo !== false,
    escena,
    producto: desc,
  });
  tiempos.verificacion_ms = (tiempos.verificacion_ms || 0) + (Date.now() - tv);
  if (v.ok) contarUsoVL(conteo, v.uso);

  if (v.ok && v.fiel) {
    return componer(body, L, pieza, candidata, { ruta: 'recreada', intentos: intentosHechos, verificacion: v }, tiempos, conteo, t0);
  }
  tiempos.total_ms = Date.now() - t0;
  return NextResponse.json({
    fase: 'fidelidad_fallida',
    intentos: intentosHechos,
    verificacion: v,
    tiempos,
    costo: costoDe(conteo),
  });
}

// Ultimo recurso: foto original mejorada a sangre con los textos del layout. Nunca collage de recorte pegado.
async function faseRespaldo(body: any) {
  const ctx = leerContexto(body);
  if ('error' in ctx) return ctx.error;
  const { pieza, L, fotoOriginal, tiempos, conteo, t0 } = ctx;
  const verificacion = body.verificacion && typeof body.verificacion === 'object' ? (body.verificacion as VerificacionFidelidad) : null;
  const intentos = Math.max(1, Number(body.intentos_previos) || 1);
  return componer(body, L, pieza, fotoOriginal, {
    ruta: 'foto_original',
    intentos,
    verificacion,
    respaldo: true,
    aviso: 'La recreación no pasó la verificación de fidelidad en dos intentos; se compone tu foto original mejorada a sangre con los textos del layout.',
  }, tiempos, conteo, t0);
}

async function componer(
  body: any,
  L: Layout,
  pieza: any,
  escenaFinal: string,
  extra: {
    ruta: string;
    intentos: number;
    verificacion: VerificacionFidelidad | null;
    aviso?: string;
    aviso_escena?: string;
    respaldo?: boolean;
    escena_validacion?: any;
    escena_intentos?: number;
  },
  tiempos: Record<string, number>,
  conteo: Conteo,
  t0: number
) {
  const t = Date.now();
  const medida = entradaMedida(body, pieza);
  const out = await componerConAcomodo(body, L, pieza, escenaFinal, medida, tiempos);
  tiempos.composicion_ms = (tiempos.composicion_ms || 0) + (Date.now() - t);
  tiempos.total_ms = Date.now() - t0;
  return NextResponse.json({
    fase: 'final',
    pieza: { layout: pieza.layout, nombre: pieza.nombre, motivo: pieza.motivo, validos: pieza.validos, textos: pieza.textos, fallos: pieza.fallos },
    analisis: body.analisis || null,
    ruta: extra.ruta,
    intentos_recreacion: extra.intentos,
    verificacion: extra.verificacion,
    respaldo: extra.respaldo === true,
    ...(extra.aviso ? { aviso: extra.aviso } : {}),
    ...(extra.aviso_escena ? { aviso_escena: extra.aviso_escena } : {}),
    ...(extra.escena_validacion ? { escena_validacion: extra.escena_validacion } : {}),
    ...(extra.escena_intentos ? { escena_intentos: extra.escena_intentos } : {}),
    modelo_imagen: MODELO_IMAGEN,
    ...(body.sin_imagen ? {} : { image: 'data:image/png;base64,' + out.png.toString('base64') }),
    ...(body.ver_escena ? { escena: escenaFinal } : {}),
    ...(out.revision ? { revision_escena: out.revision } : {}),
    acomodo: out.acomodo,
    variantes: out.variantes,
    mapa: out.mapa,
    ...(out.sinVariante ? { sin_variante: true } : {}),
    mapa_overlay: out.overlay,
    reporte: out.reporte,
    tiempos,
    costo: costoDe(conteo),
  });
}
