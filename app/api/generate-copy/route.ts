import { NextResponse } from 'next/server';

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY!;
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const MODEL = 'deepseek-chat';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const context: string = body.context || '';
    const giro: string = body.giro || '';
    const tone: string = body.tone_of_voice || '';

    if (!context.trim()) {
      return NextResponse.json({ error: 'Falta el contexto de la publicación' }, { status: 400 });
    }

    const system =
      'Eres un community manager experto para microempresas en México. Escribes copys cortos y efectivos para redes sociales.';

    const user = `Crea 3 variantes de copy para esta publicación. Devuelve SOLO un JSON válido con este formato exacto:
{"variants": ["copy 1", "copy 2", "copy 3"]}

Datos:
- Giro del negocio: ${giro || 'No especificado'}
- Tono de marca: ${tone || 'cercano y confiable'}
- Promoción a comunicar: ${context}

Reglas:
- Cada variante debe tener de 1 a 3 frases, con un gancho al inicio.
- Español de México, listo para publicar, con 1-2 emojis máximo.
- Incluye un llamado a la acción claro (ej: "visítanos", "pide el tuyo", "aprovecha hoy").
- No inventes precios, fechas ni datos que no estén en el contexto.`;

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
        temperature: 0.8,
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
      return NextResponse.json({ variants: lines.slice(0, 3) });
    }

    const variants = Array.isArray(parsed?.variants)
      ? parsed.variants.filter((v: unknown) => typeof v === 'string').slice(0, 3)
      : [];

    if (variants.length === 0) {
      return NextResponse.json({ variants: [text] });
    }

    return NextResponse.json({ variants });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}