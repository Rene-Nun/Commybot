import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY!;
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-chat';

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    const body = await req.json();
    const context: string = body.context || '';
    const giro: string = body.giro || '';
    const tone: string = body.tone_of_voice || '';

    if (!context.trim()) {
      return NextResponse.json({ error: 'Falta el contexto de la publicación' }, { status: 400 });
    }

    const system =
      'Eres un community manager experto para microempresas en México. Escribes copys cortos y efectivos para redes sociales.';

            const user = `Crea un titular corto y 3 variantes de copy para esta publicación. Devuelve SOLO un JSON válido con este formato exacto:
{"headline": "titular corto", "variants": ["copy 1", "copy 2", "copy 3"]}

Datos:
- Giro del negocio: ${giro || 'No especificado'}
- Tono de marca: ${tone || 'cercano y confiable'}
- Promoción a comunicar: ${context}

Reglas de calidad:
- "headline": de 3 a 6 palabras, máximo 38 caracteres, para poner DENTRO del banner. Debe ser un gancho concreto (beneficio o deseo), no una descripción ni el nombre del producto.
- El headline se muestra en 2 líneas grandes: escríbelo de forma que las dos mitades se entiendan por separado y que el final sea la palabra con más fuerza.
- Prohibido: "descubre", "no te pierdas", "lo mejor está por venir", signos de exclamación dobles y emojis dentro del headline.
- Estructura del copy: gancho en la primera línea (dato curioso, pregunta o beneficio), luego 1-2 frases de apoyo, y un llamado a la acción claro al final.
- Español de México, cercano y natural (tutea).
- Máximo 300 caracteres por variante.
- De 1 a 2 emojis máximo, solo si aportan.
- Incluye de 3 a 5 hashtags relevantes al final.
- 3 ángulos distintos: (1) urgencia/beneficio, (2) emoción/cercanía, (3) directo y concreto.
- No inventes precios, fechas ni datos que no estén en el contexto.
- Evita frases genéricas repetidas.`;

    const res = await fetch(DEEPSEEK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 1.15,
        max_tokens: 600,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `DeepSeek respondió ${res.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    const text = typeof raw === 'string' ? raw : JSON.stringify(raw);

    const cleaned = text.replace(/```json|```/g, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
            const lines = text.split('\n').map((s: string) => s.trim()).filter(Boolean);
      return NextResponse.json({ headline: null, variants: lines.slice(0, 3) });
    }

    const variants = Array.isArray(parsed?.variants)
      ? parsed.variants.filter((v: unknown) => typeof v === 'string').slice(0, 3)
      : [];

    if (variants.length === 0) {
      return NextResponse.json({ variants: [text] });
    }

        return NextResponse.json({ headline: parsed?.headline || null, variants });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}