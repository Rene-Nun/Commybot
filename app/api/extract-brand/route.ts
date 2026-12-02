import { NextResponse } from 'next/server';

const GEMINI_MODEL = 'gemini-3.8-flash';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY!;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const logo: string = body.logo;

    if (!logo || !logo.startsWith('data:image/')) {
      return NextResponse.json({ error: 'Falta el logo o el formato no es válido' }, { status: 400 });
    }

        const match = logo.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]*)$/);
    if (!match) {
      return NextResponse.json({ error: 'No se pudo leer la imagen' }, { status: 400 });
    }
    const mimeType = match[1];
    const base64Data = match[2];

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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

        const requestBody = {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    };

    let geminiRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });

    for (let intento = 0; intento < 2 && geminiRes.status === 503; intento++) {
      await new Promise((r) => setTimeout(r, 2000 * (intento + 1)));
      geminiRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
    }

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return NextResponse.json(
        { error: `Gemini respondió ${geminiRes.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const geminiData = await geminiRes.json();
    const text = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      return NextResponse.json({ error: 'Gemini no devolvió texto' }, { status: 502 });
    }

    const cleaned = text.replace(/```json|```/g, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        { error: 'No se pudo interpretar la respuesta de Gemini', raw: cleaned },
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