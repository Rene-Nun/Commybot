import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { novedad, UMBRALES } from '@/lib/evaluacion';

export const runtime = 'nodejs';
export const maxDuration = 60;

const CHAT_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODELS = ['qwen3-vl-plus', 'qwen-vl-max'];

// El director de arte mira las fotos del producto y decide la escena de ESTE negocio.
// No elige de una lista: escribe la escena. Si se parece a una pieza anterior, se repite.

const INSTRUCCION = [
  'Eres director de arte de fotografía publicitaria para negocios pequeños de México.',
  'Mira las fotos del producto y el contexto del dueño.',
  '',
  'Propón 3 conceptos distintos entre sí. Cada uno describe UNA foto que se pueda tomar de verdad en ese negocio.',

  'Devuelve SOLO este JSON:',
  '{"conceptos":[{"idea":"qué comunica y por qué funciona, una frase","emocion":"qué siente quien la ve, dos o tres palabras","escena":"la foto completa: lugar, luz, momento, lente, distancia y qué hace el producto o quién lo usa","composicion":"dónde queda el producto en el cuadro y en qué parte queda el aire libre para el texto","jerarquia":"qué línea del titular debe cargar el golpe y por qué"}]}',
  '',
  'La escena la decides tú para ESTE negocio: concreta, real, fotografiable sin producción.',
  'No escribas texto dentro de la imagen.',
].join('\n');

const CAMPOS = ['idea', 'emocion', 'escena', 'composicion', 'jerarquia'] as const;
type Campo = (typeof CAMPOS)[number];
type Concepto = Record<Campo, string> & { novedad?: number };

function limpiar(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizar(crudos: unknown): Concepto[] {
  if (!Array.isArray(crudos)) return [];
  const salida: Concepto[] = [];
  for (const item of crudos.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const c = { idea: '', emocion: '', escena: '', composicion: '', jerarquia: '' } as Concepto;
    c.idea = limpiar(o.idea, 180);
    c.emocion = limpiar(o.emocion, 40);
    c.escena = limpiar(o.escena, 420);
    c.composicion = limpiar(o.composicion, 220);
    c.jerarquia = limpiar(o.jerarquia, 160);
    if (c.escena) salida.push(c);
  }
  return salida;
}

async function pedir(key: string, contenido: unknown[], evitar: string[]): Promise<Concepto[]> {
  const texto = evitar.length
    ? INSTRUCCION + '\n\nYa hiciste estas piezas para este negocio; no las repitas: ' + evitar.slice(-4).join(' | ').slice(0, 600)
    : INSTRUCCION;

  for (const model of MODELS) {
    try {
      const res = await fetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: [...contenido, { type: 'text', text: texto }] }],
          temperature: 0.9,
          max_tokens: 900,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content;
      const t = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p: { text?: string }) => p?.text || '').join(' ') : '';
      const m = t.match(/{[\s\S]*}/);
      if (!m) continue;
      const parsed = JSON.parse(m[0]) as { conceptos?: unknown };
      const lista = normalizar(parsed?.conceptos);
      if (lista.length) return lista;
    } catch {
      // siguiente modelo
    }
  }
  return [];
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DASHSCOPE_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 });

    const body = await req.json();
    const images: string[] = Array.isArray(body.images) ? body.images.filter((x: unknown) => typeof x === 'string').slice(0, 2) : [];
    const contexto = limpiar(body.context, 400);
    const giro = limpiar(body.giro, 80);
    const tono = limpiar(body.tone, 80);
    const palette: string[] = Array.isArray(body.palette) ? (body.palette as unknown[]).filter((c): c is string => typeof c === 'string').slice(0, 6) : [];
    const brief = body.brief && typeof body.brief === 'object' ? body.brief : null;
    const anteriores: string[] = Array.isArray(body.anteriores) ? (body.anteriores as unknown[]).filter((x): x is string => typeof x === 'string').slice(-6) : [];

    const datos = [
      contexto ? 'Lo que cuenta el dueño: ' + contexto : '',
      giro ? 'Giro: ' + giro : '',
      tono ? 'Tono de la marca: ' + tono : '',
      palette.length ? 'Paleta de la marca: ' + palette.join(', ') : '',
      brief ? 'Lo que se sabe del producto: ' + JSON.stringify(brief).slice(0, 600) : '',
    ].filter(Boolean).join('\n');

    const contenido: unknown[] = [
      ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
      ...(datos ? [{ type: 'text', text: datos }] : []),
    ];

    let conceptos = await pedir(key, contenido, anteriores);
    if (!conceptos.length) {
      return NextResponse.json({ conceptos: [], error: 'El director no devolvió conceptos' }, { status: 502 });
    }

    const conNovedad = conceptos.map((c) => ({
      ...c,
      novedad: novedad(c.escena + ' ' + c.idea, anteriores),
    }));

    let buenos = conNovedad.filter((c) => (c.novedad ?? 0) >= UMBRALES.novedad);

    // Si todos se parecen a lo anterior, se pide una vez más con el aviso.
    if (!buenos.length && anteriores.length) {
      const otra = await pedir(key, contenido, [...anteriores, ...conNovedad.map((c) => c.escena)]);
      if (otra.length) {
        conceptos = otra;
        const segunda = otra.map((c) => ({ ...c, novedad: novedad(c.escena + ' ' + c.idea, anteriores) }));
        buenos = segunda.filter((c) => (c.novedad ?? 0) >= UMBRALES.novedad);
        if (!buenos.length) buenos = segunda;
      }
    }

    const lista = (buenos.length ? buenos : conNovedad).sort((a, b) => (b.novedad ?? 0) - (a.novedad ?? 0));

    return NextResponse.json({ conceptos: lista.slice(0, 3) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}