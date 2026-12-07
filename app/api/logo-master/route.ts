import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY!;
const DASHSCOPE_URL =
  'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
const MODEL = 'qwen-image-3.0-pro';

export const maxDuration = 60;

// La IA redibuja el logo original en limpio sobre fondo magenta: luego el cliente
// quita el magenta y queda un PNG transparente sin placa ni bordes mordidos.
export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await req.json();
    const logo: string = body.logo || '';
    if (!logo) return NextResponse.json({ error: 'Falta el logo' }, { status: 400 });

    const prompt = `Usa la imagen 1 (el logotipo original) como molde y redibújalo limpio.
- Es una marca registrada: reproduce EXACTAMENTE las mismas letras, la misma tipografía, los mismos trazos, los mismos colores y la misma proporción. No resumas, no simplifiques, no traduzcas, no cambies el orden ni agregues palabras.
- Elimina todo lo que no sea el logotipo: fondo, papel, mesa, fotografía, sombra, textura, marco, etiqueta, borde o persona.
- El fondo debe ser magenta puro (#FF00FF), liso y uniforme, sin degradados ni viñetas.
- El logotipo flota solo sobre el magenta: sin placa, sin recuadro, sin caja, sin banner, sin etiqueta de color ni ningún rectángulo detrás de las letras, tampoco translúcido.
- Trazos planos, de un solo color cada uno: sin volumen, sin bisel, sin relieve, sin sombra paralela, sin reflejo y sin degradados.
- Va centrado y grande, ocupando el 80% del ancho, con bordes nítidos, como vector, sin sombra y sin halo.
- Si el logotipo es blanco o muy claro, dibújalo blanco puro sobre el magenta. Si es oscuro, conserva su color.
- No agregues ningún elemento nuevo.`;

    const res = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        prompt,
        size: '1024x1024',
        n: 1,
        response_format: 'b64_json',
        prompt_extend: false,
        negative_prompt:
          'placa, recuadro, marco, caja, banner, tarjeta, panel, etiqueta de color, rectángulo detrás del logo, fondo translúcido, fondo de color, fondo blanco, fondo gris, sombra, bisel, relieve, volumen, degradado, brillo, papel, madera, mesa, fotografía, textura, sombra, degradado, borde, texto extra, letras deformadas, logotipo borroso, marca de agua',
        image: logo,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Qwen respondió ${res.status}: ${errText.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return NextResponse.json({ error: 'La IA no devolvió imagen' }, { status: 502 });

    return NextResponse.json({ image: `data:image/png;base64,${b64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
