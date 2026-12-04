import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY!;
const DASHSCOPE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
const MODEL = 'qwen-image-3.0-pro';


export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

            // Leer el plan del usuario
    const { data: kit } = await supabase
      .from('brand_kits')
      .select('plan')
      .eq('user_id', userId)
      .maybeSingle();

    const isPro = kit?.plan === 'pro';

    if (!isPro) {
      // Contar generaciones totales (pruebas gratis de por vida)
      const { count, error: countError } = await supabase
        .from('generations')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId);

      if (!countError && (count ?? 0) >= 3) {
        return NextResponse.json(
          { error: 'Has agotado tus 3 pruebas gratis. Suscríbete para seguir creando diseños.' },
          { status: 402 }
        );
      }
    }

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
    const ART = [
      'Foto real de producto en un entorno cotidiano, luz natural cálida, poca profundidad de campo.',
      'Producto recortado sobre fondo de color plano de la marca, con sombra suave y aire alrededor.',
      'Estudio minimalista: fondo degradado, producto centrado, luz lateral marcada.',
      'Escena lifestyle: persona usando o disfrutando el producto, movimiento natural.',
      'Composición plana desde arriba (flat lay) con el producto y elementos de apoyo.',
      'Fondo texturizado (papel, tela, concreto) con el producto en primer plano y alto contraste.',
    ];
    const artDirection = ART[Math.floor(Math.random() * ART.length)];
    const hasImages = images.length > 0;
                const businessName = body.name || '';

    const designRules = `Diseña una imagen cuadrada (1:1) para redes sociales (Instagram/Facebook) de ${businessName || 'un negocio local'} (giro: ${giro || 'local'}).
Debe verse como un anuncio profesional, moderno, innovador y de alta calidad.

Reglas:
- NO AÑADAS texto, títulos, subtítulos ni letras nuevas a la imagen (el texto se coloca después por separado).
- NO inventes precios, direcciones, teléfonos, horarios, nombres ni ningún dato.
- Usa una paleta afín a la marca: ${colors || 'colores vivos'}.
- Dirección de arte para esta pieza: ${artDirection}
- No uses siempre un fondo liso ni dejes la parte inferior vacía: varía la composición, usa fondos completos y con profundidad.
- Sé creativo: fondos realistas relacionados con el producto o el negocio, escenas de personas usando o disfrutando el producto, texturas y composiciones atractivas. Evita plantillas planas y genéricas.`;

    const prompt = hasImages
      ? `Usa las imágenes de referencia del producto como elemento principal. Integra el producto de forma natural y realista, PRESERVANDO su empaque y etiquetas tal como son. No añadas texto nuevo.
${designRules}`
      : designRules;

        const requestBody: Record<string, unknown> = {
      model: MODEL,
      prompt,
            size: '1024x1024',
      n: 1,
                  response_format: 'b64_json',
      prompt_extend: true,
      thinking: true,
      negative_prompt: 'borroso, baja calidad, texto ilegible o cortado, marca de agua, deformado, desordenado',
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