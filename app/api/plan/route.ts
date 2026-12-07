import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

export const maxDuration = 45;

const CHAT_URL =
  'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODELS = ['qwen3-vl-plus', 'qwen-vl-max'];

const INSTRUCCION = `Eres director de arte de anuncios para redes sociales. Observa esta fotografía de fondo (aún sin texto) y dime dónde se puede poner un titular grande sin tapar el producto.

Devuelve SOLO este JSON, sin explicaciones ni markdown:
{"producto":"qué es y en qué parte del cuadro está, máximo 12 palabras","franja_libre":"arriba|abajo|izquierda|derecha|ninguna","ocupacion":0,"colores":["#RRGGBB","#RRGGBB"],"riesgo":"una frase corta"}

Reglas:
- franja_libre: el lado con más espacio vacío y menos detalle importante. Si el producto o la persona ocupan casi todo el cuadro, responde "ninguna".
- ocupacion: qué porcentaje del cuadro ocupa el producto, de 0 a 100.
- colores: los dos colores dominantes del fondo en hexadecimal.
- No inventes; si dudas entre dos lados, elige el que tenga menos caras y menos texto.`;

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ plan: null });

    const body = await req.json();
    const image: string = body.image || '';
    if (!image) return NextResponse.json({ plan: null });

    const key = process.env.DASHSCOPE_API_KEY;
    if (!key) return NextResponse.json({ plan: null });

    for (const model of MODELS) {
      try {
        const res = await fetch(CHAT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'user',
                content: [
                  { type: 'image_url', image_url: { url: image } },
                  { type: 'text', text: INSTRUCCION },
                ],
              },
            ],
            temperature: 0.1,
            max_tokens: 300,
          }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const raw = data?.choices?.[0]?.message?.content;
        const txt = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p: any) => p?.text || '').join(' ') : '';
        const m = txt.match(/{[\s\S]*}/);
        if (!m) continue;
        const plan = JSON.parse(m[0]);
        if (plan && typeof plan.franja_libre === 'string') {
          return NextResponse.json({ plan });
        }
      } catch {
        // probamos el siguiente modelo
      }
    }

    return NextResponse.json({ plan: null });
  } catch {
    return NextResponse.json({ plan: null });
  }
}
