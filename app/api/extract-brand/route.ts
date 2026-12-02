import { NextResponse } from 'next/server';

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY!;
const DASHSCOPE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODEL = 'qwen3-vl-plus';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const logo: string = body.logo;

    if (!logo || !logo.startsWith('data:image/')) {
      return NextResponse.json({ error: 'Falta el logo o el formato no es válido' }, { status: 400 });
    }

    const prompt = `Eres un asistente de branding. Analiza el logo de la imagen y devuelve SOLO un JSON válido, sin texto adicional, con esta estructura exacta:
{
  "palette": ["#RRGGBB", "#RRGGBB", ...],
  "giro": "texto en español",
  "tone_of_voice": "texto en español",
  "font_family": "texto"
}

Instrucciones:
- "palette": entre 3 y 6 colores hex de los más representativos del logo, del más al menos dominante, en mayúsculas.
- "giro": el tipo de negocio en español. Usa una de estas si aplica: Supermercado, Restaurante, Cafetería, Panadería, Tienda de ropa, Ferretería, Farmacia, Papelería, Florería, Barbería, Salón de belleza, Gimnasio. Si no estás seguro, usa "Otro".
- "tone_of_voice": el tono de la marca en español, de 2 a 4 palabras (ejemplos: "cercano y familiar", "moderno y juvenil", "serio y profesional").
- "font_family": el nombre exacto de una fuente de Google Fonts que mejor combine con la tipografía del logo (ejemplos: "Poppins", "Montserrat", "Playfair Display", "Roboto").`;

    const requestBody = {
      model: MODEL,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: logo } },
          ],
        },
      ],
      temperature: 0.2,
    };

    let res = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });

    for (let intento = 0; intento < 2 && (res.status === 503 || res.status === 429); intento++) {
      await new Promise((r) => setTimeout(r, 2000 * (intento + 1)));
      res = await fetch(DASHSCOPE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
        },
        body: JSON.stringify(requestBody),
      });
    }

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Qwen respondió ${res.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    const text = typeof rawContent === 'string' ? rawContent : JSON.stringify(rawContent);

    if (!text) {
      return NextResponse.json({ error: 'Qwen no devolvió texto' }, { status: 502 });
    }

    const cleaned = text.replace(/```json|```/g, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        { error: 'No se pudo interpretar la respuesta de Qwen', raw: cleaned },
        { status: 502 }
      );
    }

    return NextResponse.json({
      palette: Array.isArray(parsed.palette) ? parsed.palette.slice(0, 6) : [],
      giro: parsed.giro || 'Otro',
      tone_of_voice: parsed.tone_of_voice || null,
      font_family: parsed.font_family || null,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}