import { NextResponse } from 'next/server';
import { LAYOUTS, type Layout, type ZonaTexto } from '@/lib/layout';

export const runtime = 'nodejs';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';

type Entrada = {
  contexto: string;
  giro?: string;
  tono?: string;
  brief?: Record<string, unknown> | null;
  anteriores?: string[];
  layout?: string;
  producto?: string;
};

// Cada requisito se comprueba contra los datos que trae la promoción, no contra archivos subidos.
function tieneRequisito(req: string, e: Entrada): boolean {
  const t = e.contexto || '';
  if (req === 'producto') return (t + JSON.stringify(e.brief || {})).trim().length > 0;
  if (req === 'precio') return /\$\s*\d|\d+\s*(pesos|mxn)|\d+\s*%/i.test(t);
  if (req === 'fecha') return /\b\d{1,2}\s*(de\s*\w+|ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)|\d{1,2}\/\d{1,2}/i.test(t);
  return true;
}

async function deepseek(system: string, user: string, max_tokens: number, temperature: number): Promise<string> {
  const res = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + DEEPSEEK_API_KEY },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature,
      max_tokens,
    }),
  });
  if (!res.ok) throw new Error('DeepSeek respondió ' + res.status);
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  return typeof raw === 'string' ? raw : JSON.stringify(raw || '');
}

// Si el redactor se pasa del tope de caracteres, recorta por oración completa (si conserva al
// menos la mitad) o por palabra completa sin dejar conectores colgando. Asi el layout nunca
// recibe un texto que no quepa.
function recortarATope(val: string, max: number): string {
  if (!max || val.length <= max) return val;
  const corte = val.slice(0, max);
  const fin = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('.'), corte.lastIndexOf('!'), corte.lastIndexOf('?'), corte.lastIndexOf('…'));
  if (fin >= Math.floor(max * 0.5)) return val.slice(0, fin + 1).trim();
  let t = corte;
  if (val[max] && !/\s/.test(val[max])) {
    const i = t.lastIndexOf(' ');
    if (i > 0) t = t.slice(0, i);
  }
  t = t.replace(/[\s,;:.\-–—]+$/, '');
  const conectores = /(^|\s)(y|o|de|del|con|para|en|a|el|la|los|las|un|una|que|por|al|su|sus)$/i;
  while (conectores.test(t) && t.length > 12) t = t.replace(conectores, '').replace(/[\s,;:.\-–—]+$/, '');
  return t.trim().slice(0, max).trim();
}

function jsonDe(txt: string): Record<string, unknown> | null {
  const m = txt.replace(/```json|```/g, '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const e: Entrada = {
      contexto: String(body.contexto || '').trim(),
      giro: typeof body.giro === 'string' ? body.giro : '',
      tono: typeof body.tono === 'string' ? body.tono : '',
      brief: body.brief && typeof body.brief === 'object' ? body.brief : null,
      anteriores: Array.isArray(body.anteriores) ? body.anteriores.filter((x: unknown): x is string => typeof x === 'string') : [],
      layout: typeof body.layout === 'string' ? body.layout : '',
      producto: typeof body.producto === 'string' ? body.producto.replace(/\s+/g, ' ').trim().slice(0, 600) : '',
    };
    if (!e.contexto) return NextResponse.json({ error: 'Falta el contexto de la promoción' }, { status: 400 });
    if (!DEEPSEEK_API_KEY) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    // 1) Filtro por código: requisitos del layout menos los que el negocio ya usó recientemente.
    const todos = Object.values(LAYOUTS);
    const cumplen = todos.filter((l) => (l.requiere || []).every((r) => tieneRequisito(r, e)));
    let validos: Layout[] = e.layout && LAYOUTS[e.layout] ? [LAYOUTS[e.layout]] : cumplen.filter((l) => !(e.anteriores || []).includes(l.id));
    if (!validos.length) validos = cumplen.length ? cumplen : todos;

    // 2) Elección: si hay varias válidas decide la IA y explica por qué.
    let layout: Layout = validos[0];
    let motivo = 'Único layout válido con estos datos';
    if (validos.length > 1) {
      const lista = validos.map((l) => ({ id: l.id, nombre: l.nombre, cuando: l.cuando || '' }));
      const txt = await deepseek(
        'Eliges el formato de una pieza gráfica para un negocio pequeño de México. Respondes solo JSON.',
        'Formatos válidos: ' + JSON.stringify(lista) +
          '\n\nDatos:\n- Giro: ' + (e.giro || 'no especificado') +
          '\n- Tono: ' + (e.tono || 'cercano') +
          '\n- Promoción: ' + e.contexto +
          '\n\nElige el formato que mejor sirva a esta promoción. Devuelve SOLO {"id":"...","motivo":"una frase corta"}.',
        150,
        0.4
      );
      const pick = jsonDe(txt);
      const elegido = pick && validos.find((l) => l.id === pick.id);
      if (elegido) {
        layout = elegido;
        motivo = String(pick.motivo || '').slice(0, 160);
      }
    }

    // 3) Redacción: un texto por zona, con lo que pide cada zona de este layout.
    const zonas = Object.entries(layout.zonas.textos) as [string, ZonaTexto][];
    const guion = zonas
      .map(([id, z]) =>
        '- ' + id + ' (rol ' + z.rol + '): ' + (z.pide || 'texto para esta zona') +
        (e.producto && id === 'descripcion' ? ' Usa el nombre y los elementos visibles del producto tal como se describen en la foto.' : '') +
        '. Máximo ' + (z.max_caracteres || 40) + ' caracteres' +
        (z.max_lineas ? ' y ' + z.max_lineas + ' línea(s)' : '') +
        (z.opcional ? '. Opcional: déjalo vacío si no aplica' : '') + '.'
      )
      .join('\n');
    const llaves = zonas.map(([id]) => '"' + id + '"').join(', ');

    let textos: Record<string, string> = {};
    let fallos: string[] = [];

    for (let intento = 0; intento < 2; intento++) {
      const aviso = intento === 1 && fallos.length ? '\n\nCorrige esto: ' + fallos.join('; ') : '';
      const txt = await deepseek(
        'Eres redactor publicitario para negocios pequeños de México. Escribes los textos cortos que van dentro de una pieza gráfica. Español de México, natural. Respondes solo JSON.',
        'Formato de la pieza: ' + layout.nombre + '. ' + (layout.cuando || '') +
          '\n\nDatos:\n- Giro: ' + (e.giro || 'no especificado') +
          '\n- Tono: ' + (e.tono || 'cercano y confiable') +
          '\n- Promoción: ' + e.contexto +
          (e.producto ? '\n- Producto de la foto: ' + e.producto + '\nEl producto de la foto es el que aparece en la pieza: nombra lo que de verdad se ve ahí, sin cambiar el platillo ni agregar ingredientes o elementos que no aparecen en la foto.' : '') +
          '\n\nZonas a llenar:\n' + guion +
          '\n\nNo inventes precios, fechas ni datos que no estén en la promoción.' +
          '\nDevuelve SOLO JSON con estas llaves: {' + llaves + '}' + aviso,
        500,
        0.9
      );
      const parsed = jsonDe(txt);
      if (!parsed) {
        fallos = ['la respuesta no fue JSON'];
        continue;
      }
      textos = {};
      fallos = [];
      for (const [id, z] of zonas) {
        const val = typeof parsed[id] === 'string' ? String(parsed[id]).replace(/\s+/g, ' ').trim() : '';
        if (!val) {
          if (!z.opcional) fallos.push('falta ' + id);
          continue;
        }
        if (z.max_caracteres && val.length > z.max_caracteres) {
          fallos.push(id + ' pasa de ' + z.max_caracteres + ' caracteres (' + val.length + ')');
        }
        textos[id] = val;
      }
      if (!fallos.length) break;
    }

    // Ajuste final por codigo: si algun texto sigue pasando del tope, se recorta aqui.
    for (const [id, z] of zonas) {
      const val = textos[id];
      if (val && z.max_caracteres && val.length > z.max_caracteres) {
        textos[id] = recortarATope(val, z.max_caracteres);
        fallos = fallos.filter((f) => !f.startsWith(id + ' pasa de '));
      }
    }

    return NextResponse.json({
      layout: layout.id,
      nombre: layout.nombre,
      motivo,
      validos: validos.map((l) => l.id),
      textos,
      fallos,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}
