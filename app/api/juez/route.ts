import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

// El juez no tiene lista de palabras prohibidas: juzga el oficio.
// Puntúa si un titular se lee como anuncio de redes para México y lo firmaría
// un diseñador. Devuelve el índice del mejor y el porqué, para que el sistema
// elija y para que se pueda auditar la decisión.

const SISTEMA =
  'Eres director creativo de publicidad en redes para México. Juzgas titulares: ¿los publicaría una marca real? ¿tienen gancho? ¿suenan a anuncio o a inventario de bodega? Puntúas con criterio de oficio, sin listas de palabras prohibidas.';

function instruccion(promocion: string, giro: string, candidatos: string[]): string {
  return [
    'Promoción del cliente: "' + promocion + '"',
    'Giro: ' + giro,
    '',
    'Candidatos de titular:',
    candidatos.map((c, i) => (i + 1) + '. ' + c).join('\n'),
    '',
    'Para cada uno, puntúa del 1 al 5 estas tres cosas:',
    '- gancho: ¿detiene el scroll y despierta deseo o curiosidad?',
    '- oficio: ¿lo publicaría una marca real? ¿suena natural o suena a bodega/catálogo/volante?',
    '- ajuste: ¿comunica la oferta sin repetir las palabras del cliente?',
    '',
    'Devuelve SOLO este JSON:',
    '{"mejor": <índice del mejor, 0 a ' + (candidatos.length - 1) + '>, "puntajes": [{"i":0,"gancho":5,"oficio":5,"ajuste":5}, ...], "porque": "una frase corta"}',
  ].join('\n');
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DEEPSEEK_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    const body = await req.json();
    const candidatos: string[] = Array.isArray(body.candidatos) ? body.candidatos.filter((c: unknown) => typeof c === 'string') : [];
    if (candidatos.length < 2) return NextResponse.json({ error: 'Se necesitan al menos 2 candidatos' }, { status: 400 });

    const res = await fetch(URL_DEEPSEEK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: MODELO,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: instruccion(String(body.promocion || ''), String(body.giro || ''), candidatos) },
        ],
        temperature: 0.3,
        max_tokens: 500,
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) return NextResponse.json({ error: 'Juez ' + res.status }, { status: 502 });

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    const texto = typeof raw === 'string' ? raw : '';
    const limpio = texto.replace(/```json|```/g, '').trim();
    let crudo: any = null;
    try {
      crudo = JSON.parse(limpio);
    } catch {
      const m = limpio.match(/{[\s\S]*}/);
      if (m) { try { crudo = JSON.parse(m[0]); } catch { crudo = null; } }
    }

    const mejorRaw = crudo && Number(crudo.mejor);
    const mejor = Number.isInteger(mejorRaw) && mejorRaw >= 0 && mejorRaw < candidatos.length ? mejorRaw : 0;

    return NextResponse.json({
      mejor,
      titular: candidatos[mejor],
      candidatos,
      porque: String((crudo && crudo.porque) || '').slice(0, 240),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}