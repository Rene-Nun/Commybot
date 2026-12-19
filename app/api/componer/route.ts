import { NextResponse } from 'next/server';
import { LAYOUTS, renderLayout, anguloCompatible, type Layout, type ZonaCaja } from '@/lib/layout';
import { generarImagen, MODELO_IMAGEN } from '@/lib/qwen-imagen';
import { analizarFotoProducto, verificarFidelidad, type VerificacionFidelidad } from '@/lib/vision-producto';
import { recortarYMejorar } from '@/lib/foto-producto';
import { conceptos } from '@/lib/director-arte';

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

function promptConContrato(o: {
  L: Layout;
  escena: string;
  paleta: string[];
  anguloTexto: string;
  producto: string;
  decoracion: string;
}): string {
  const p = aCuadroGenerado(o.L, o.L.zonas.producto);
  const libres = (o.L.contrato_foto?.zonas_libres || []).map((z) => aCuadroGenerado(o.L, z));
  const frases: string[] = [];
  frases.push('Fotografía publicitaria profesional, cámara y luz creíbles.');
  frases.push('Escena: ' + o.escena + '.');
  frases.push(o.producto);
  frases.push('El producto queda dentro de la zona del cuadro que va del ' + p.x + ' al ' + (p.x + p.w) + ' por ciento de ancho y del ' + p.y + ' al ' + (p.y + p.h) + ' por ciento de alto.');
  for (const z of libres) {
    frases.push('La franja del ' + z.x + ' al ' + (z.x + z.w) + ' por ciento de ancho y del ' + z.y + ' al ' + (z.y + z.h) + ' por ciento de alto queda como fondo limpio y despejado, sin objetos encima.');
  }
  if (o.decoracion) frases.push(o.decoracion);
  frases.push('La toma es con ' + o.anguloTexto + ', y el producto se ve a tamaño real.');
  frases.push('La paleta dominante es la del lugar; ' + (o.paleta.length ? o.paleta.join(', ') : 'los colores del negocio') + ' solo como acento.');
  return frases.join(' ');
}

export async function POST(req: Request) {
  const t0 = Date.now();
  const tiempos: Record<string, number> = {};
  const conteo: Conteo = {
    imagenes_generadas: 0,
    imagenes_entrada: 0,
    vl_llamadas: 0,
    vl_tokens_entrada: 0,
    vl_tokens_salida: 0,
    direccion_llamada: 0,
  };
  try {
    const body = await req.json();
    const contexto = String(body.contexto || '').trim();
    const foto = typeof body.foto === 'string' ? body.foto : '';
    if (!contexto) return NextResponse.json({ error: 'Falta el contexto de la promoción' }, { status: 400 });
    if (!foto.startsWith('data:image/')) return NextResponse.json({ error: 'Falta la foto del producto' }, { status: 400 });
    if (!DASHSCOPE_API_KEY) return NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 });

    const paleta: string[] = Array.isArray(body.paleta)
      ? body.paleta.map(String)
      : typeof body.paleta === 'string' && body.paleta.trim()
      ? body.paleta.split(/[\s,]+/).filter(Boolean)
      : [];

    // 1) Layout y textos: /api/pieza
    let origin = '';
    try {
      origin = new URL(req.url).origin;
    } catch {
      origin = 'https://' + (process.env.VERCEL_URL || 'commybot.vercel.app');
    }
    const tPieza = Date.now();
    const pres = await fetch(origin + '/api/pieza', {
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
    });
    let pieza: any = null;
    try { pieza = await pres.json(); } catch {}
    tiempos.pieza_ms = Date.now() - tPieza;
    if (!pres.ok || !pieza || !pieza.layout || !LAYOUTS[pieza.layout]) {
      return NextResponse.json({ error: (pieza && pieza.error) || 'No se pudo elegir layout ni textos' }, { status: 502 });
    }
    const L: Layout = LAYOUTS[pieza.layout];
    const anguloReq = L.angulo_camara || 'picado_suave';

    // 2) Analisis de la foto del producto contra lo que el layout necesita
    const tAnalisis = Date.now();
    const analisis = await analizarFotoProducto({ key: DASHSCOPE_API_KEY, foto, anguloRequerido: anguloReq });
    tiempos.analisis_ms = Date.now() - tAnalisis;
    if (analisis.ok) {
      conteo.vl_llamadas += 1;
      conteo.vl_tokens_entrada += analisis.uso.prompt_tokens;
      conteo.vl_tokens_salida += analisis.uso.completion_tokens;
    }
    const compatible =
      analisis.ok && analisis.completo && analisis.calidad !== 'mala' && anguloCompatible(anguloReq, analisis.angulo);

    // Recorte al producto + luz + nitidez (la misma base para las dos rutas)
    const tRecorte = Date.now();
    const mejorada = await recortarYMejorar(foto, analisis.caja);
    tiempos.recorte_ms = Date.now() - tRecorte;

    // Direccion de escena con vision (tolerante a fallo); el contrato del layout manda despues
    let escena = '';
    const tDir = Date.now();
    try {
      conteo.direccion_llamada += 1;
      const cs = await conceptos({
        key: DASHSCOPE_API_KEY,
        images: [foto],
        contexto,
        giro: String(body.giro || ''),
        tono: String(body.tono || ''),
        palette: paleta,
        brief: body.brief || null,
        productos: [],
      });
      if (cs.length) escena = cs[0].escena;
    } catch {
      // sin director: escena de respaldo
    }
    tiempos.direccion_ms = Date.now() - tDir;
    if (!escena) {
      escena = 'El producto en su ambiente natural de venta' + (body.giro ? ', propio de un negocio de ' + String(body.giro) : '') + '; luz natural y creíble';
    }

    const anguloTexto = ANGULO_TEXTO[anguloReq] || ANGULO_TEXTO.picado_suave;
    const decoracion = L.decoracion
      ? 'Alrededor del producto hay ' + L.decoracion.tipo + ' de intensidad ' + (L.decoracion.intensidad || 'sutil') + ', sin tapar el producto.'
      : '';
    const base = { L, escena, paleta, anguloTexto, decoracion };

    const promptIntegrar = promptConContrato({
      ...base,
      producto: 'Usa la foto de referencia del producto tal cual es, con su forma, color y empaque originales, e intégrala a la escena con luz y sombra reales.',
    });
    const promptRecrear = (faltas?: string[]) =>
      promptConContrato({
        ...base,
        producto:
          'Recrea el producto de la foto de referencia con calidad profesional y un ángulo de cámara perfecto: ' +
          (analisis.descripcion || 'el producto de la referencia') +
          '. Conserva el mismo número de piezas, los mismos colores y, si hay empaque, el mismo texto de la etiqueta.' +
          (faltas && faltas.length ? ' Corrige respecto a la referencia: ' + faltas.join('; ') + '.' : ''),
      });

    const imgGenerada = async (prompt: string): Promise<string> => {
      conteo.imagenes_generadas += 1;
      conteo.imagenes_entrada += 1;
      const g = await generarImagen({ key: DASHSCOPE_API_KEY, prompt, image: mejorada });
      return 'data:image/png;base64,' + g.b64;
    };

    let escenaFinal = '';
    let ruta = '';
    let intentosRecreacion = 0;
    let verificacion: VerificacionFidelidad | null = null;

    if (compatible) {
      // 4a) Foto compatible: recorte, mejora y integración a la escena
      const tEsc = Date.now();
      escenaFinal = await imgGenerada(promptIntegrar);
      tiempos.escena_ms = Date.now() - tEsc;
      ruta = 'original_mejorada';
    } else {
      // 4b) Foto incompatible: recrear el producto con la foto como referencia
      let msRec = 0;
      let msVer = 0;
      for (let intento = 1; intento <= 2; intento++) {
        intentosRecreacion = intento;
        const tRec = Date.now();
        const candidata = await imgGenerada(
          promptRecrear(intento === 2 && verificacion && verificacion.faltas.length ? verificacion.faltas : undefined)
        );
        msRec += Date.now() - tRec;

        const tVer = Date.now();
        const v = await verificarFidelidad({ key: DASHSCOPE_API_KEY, original: mejorada, generada: candidata });
        msVer += Date.now() - tVer;
        if (v.ok) {
          conteo.vl_llamadas += 1;
          conteo.vl_tokens_entrada += v.uso.prompt_tokens;
          conteo.vl_tokens_salida += v.uso.completion_tokens;
        }
        verificacion = v;
        if (v.ok && v.fiel) {
          escenaFinal = candidata;
          ruta = 'recreada';
          break;
        }
      }
      tiempos.recreacion_ms = msRec;
      tiempos.verificacion_ms = msVer;

      if (!escenaFinal) {
        // Fallo doble de fidelidad: la recreada nunca se compone.
        if (analisis.completo) {
          const tEsc = Date.now();
          escenaFinal = await imgGenerada(promptIntegrar);
          tiempos.escena_ms = Date.now() - tEsc;
          ruta = 'original_mejorada_tras_fallo';
        } else {
          tiempos.total_ms = Date.now() - t0;
          return NextResponse.json(
            {
              error: 'La recreación del producto no pasó la verificación de fidelidad y la foto original está cortada. Sube otra foto del producto donde se vea completo.',
              requiere_otra_foto: true,
              pieza: { layout: pieza.layout, nombre: pieza.nombre, motivo: pieza.motivo, validos: pieza.validos, textos: pieza.textos, fallos: pieza.fallos },
              analisis,
              verificacion,
              tiempos,
              costo: costoDe(conteo),
            },
            { status: 422 }
          );
        }
      }
    }

    // 6) renderLayout: textos, logo, paleta y fuentes de marca
    const tComp = Date.now();
    const out = await renderLayout({
      layout: L,
      foto: escenaFinal,
      logo: typeof body.logo === 'string' && body.logo ? body.logo : undefined,
      textos: pieza.textos || {},
      variante: typeof body.variante === 'string' && body.variante ? body.variante : undefined,
      paleta: body.paleta,
      fuentes: body.fuentes,
      tono: body.tono,
      familia_marca: body.familia_marca,
    });
    tiempos.composicion_ms = Date.now() - tComp;
    tiempos.total_ms = Date.now() - t0;

    return NextResponse.json({
      pieza: { layout: pieza.layout, nombre: pieza.nombre, motivo: pieza.motivo, validos: pieza.validos, textos: pieza.textos, fallos: pieza.fallos },
      analisis,
      ruta,
      intentos_recreacion: intentosRecreacion,
      verificacion,
      modelo_imagen: MODELO_IMAGEN,
      ...(body.sin_imagen ? {} : { image: 'data:image/png;base64,' + out.png.toString('base64') }),
      ...(body.ver_escena ? { escena: escenaFinal } : {}),
      reporte: out.reporte,
      tiempos,
      costo: costoDe(conteo),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}
