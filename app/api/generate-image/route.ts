import { NextResponse } from 'next/server';

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY!;
const DASHSCOPE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
const MODEL = 'qwen-image-3.0';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const context: string = body.context || '';
    const giro: string = body.giro || '';
    const palette: string[] = Array.isArray(body.palette) ? body.palette : [];
    const images: string[] = Array.isArray(body.images)
      ? body.images
      : body.images
      ? [body.images]
      : [];

    if (!context.trim()) {
      return NextResponse.json({ error: 'Falta el contexto' }, { status: 400 });
    }

    const colors = palette.slice(0, 4).join(', ');
    const hasImages = images.length > 0;

    const prompt = hasImages
      ? `Usa las imágenes de referencia del producto como elemento principal y crea un banner profesional para redes sociales (Instagram/Facebook) de un negocio de tipo ${giro || 'local'}.
Integra el producto de forma natural y realista (no lo cambies ni lo inventes) sobre un fondo atractivo y limpio.
Paleta de colores de la marca: ${colors || 'colores vivos y atractivos'}.
Tema de la promoción: ${context}.
IMPORTANTE: no incluyas texto, letras, números ni logos en la imagen.`
      : `Crea una imagen atractiva para una publicación de redes sociales (Instagram/Facebook) de un negocio de tipo ${giro || 'local'}.
Promoción a comunicar: ${context}.
Paleta de colores de la marca: ${colors || 'colores vivos y atractivos'}.
La imagen debe ser profesional, llamativa y de alta calidad, con buena iluminación y composición.
IMPORTANTE: no incluyas texto, letras, números ni logos en la imagen.`;

    const requestBody: Record<string, unknown> = {
      model: MODEL,
      prompt,
      size: '1280x720',
      n: 1,
      response_format: 'b64_json',
      prompt_extend: true,
    };

    if (hasImages) {
      requestBody.image = images.length === 1 ? images[0] : images;
    }

    const res = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Qwen-Image respondió ${res.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;

    if (!b64) {
      return NextResponse.json({ error: 'Qwen-Image no devolvió imagen' }, { status: 502 });
    }

    return NextResponse.json({ image: `data:image/png;base64,${b64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}