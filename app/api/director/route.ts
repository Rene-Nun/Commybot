import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { normalizarEspecificacion } from '@/lib/diseno';

export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

// El director de arte. No dibuja: decide. Recibe la promoción y el brief del
// producto, y devuelve UNA especificación de diseño con el vocabulario de lib/diseno.
// La salida se normaliza siempre, así que nunca entra una especificación inválida.

const SISTEMA =
  'Eres director de arte de publicidad para redes sociales en México. No dibujas: decides cómo se ve el titular sobre una fotografía. Piensas como diseñador: jerarquía, contraste, aire, tensión, y un solo punto focal.';

function instruccion(d: Record<string, string>): string {
  return [
    'Pieza a diseñar:',
    '- Promoción: ' + d.promocion,
    '- Giro: ' + d.giro,
    d.que_es ? '- Producto: ' + d.que_es : '',
    d.lugar ? '- Lugar de la foto: ' + d.lugar : '',
    d.luz ? '- Luz de la foto: ' + d.luz : '',
    d.publico ? '- Público: ' + d.publico : '',
    d.tono ? '- Tono de marca: ' + d.tono : '',
    '- Titular propuesto: ' + d.titular,
    '',
    'Devuelve SOLO un JSON con estas claves y estos valores permitidos:',
    'titular: 1 a 3 bloques {texto, peso(100-900), escala(0.5-2.4), color("acento"|"neutro"), transform("none"|"upper"|"lower"), espaciado(-6 a 20)}',
    'alineacion: izq | der | centro',
    'interlineado: 1 a 1.6',
    'espaciado_letras: -8 a 24',
    'rotacion: -12 a 12',
    'orientacion: horizontal | vertical | apilado',
    'ancho_max: 320 a 960',
    'tratamiento: solido | outline | sombra | caja | barra | degradado | highlight | recorte',
    'capa: sobre_foto | detras_sujeto | en_banda',
    'jerarquia: uniforme | contraste_peso | contraste_tamano | contraste_color',
    'escala: dominante | equilibrado | discreto',
    'posicion: superior_izq | superior_der | inferior_izq | inferior_der | centro | zona_de_aire',
    'color: acento_marca | neutro | de_la_foto | duotono',
    'logo: lockup | esquina | integrado | marca_de_agua',
    'idea: una frase corta que explique la decisión',
    '',
    'Puedes partir el titular en bloques para crear jerarquía: una palabra grande y otra pequeña, un peso fino contra uno negro, un acento de color. Elige lo que le quede mejor a ESTA promoción; varía el tratamiento entre piezas distintas. El texto debe quedar legible sobre la foto.',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DEEPSEEK_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    const body = await req.json();
    const promocion = String(body.promocion || body.contexto || '').trim();
    if (!promocion) return NextResponse.json({ error: 'Falta la promoción' }, { status: 400 });

    const brief = body.brief && typeof body.brief === 'object' ? body.brief : {};
    const titular = String(body.titular || promocion).slice(0, 80);

    const datos = {
      promocion,
      giro: String(body.giro || 'no especificado'),
      que_es: String(brief.que_es || ''),
      lugar: String(brief.lugar || ''),
      luz: String(brief.luz || ''),
      publico: String(brief.publico || ''),
      tono: String(body.tono || ''),
      titular,
    };

    const res = await fetch(URL_DEEPSEEK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: MODELO,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: instruccion(datos) },
        ],
        temperature: 1.0,
        max_tokens: 700,
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      return NextResponse.json({ error: 'DeepSeek ' + res.status + ': ' + t.slice(0, 250) }, { status: 502 });
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    const texto = typeof raw === 'string' ? raw : '';
    const limpio = texto.replace(/```json|```/g, '').trim();

    let crudo: unknown = null;
    try {
      crudo = JSON.parse(limpio);
    } catch {
      const m = limpio.match(/{[\s\S]*}/);
      if (m) {
        try { crudo = JSON.parse(m[0]); } catch { crudo = null; }
      }
    }

    if (!crudo) return NextResponse.json({ error: 'El director no devolvió JSON válido' }, { status: 502 });

    const especificacion = normalizarEspecificacion(crudo, titular);
    const idea = String((crudo as Record<string, unknown>).idea || '').slice(0, 200);

    return NextResponse.json({ especificacion, idea });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}