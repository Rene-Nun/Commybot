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
      'Foto real de producto en entorno cotidiano, luz natural cálida, poca profundidad de campo.',
      'Producto sobre fondo de color plano NEUTRO (crema, arena o gris piedra), sombra suave y mucho aire.',
      'Estudio minimalista: fondo degradado claro (crema o gris), luz lateral dura, sombra marcada, sensación editorial.',
      'Escena lifestyle con persona usando el producto, movimiento natural, encuadre descentrado.',
      'Cenital (flat lay) sobre superficie texturizada clara (madera, lino, mármol, papel kraft), elementos desordenados a propósito.',
      'Plano detalle: textura y empaque en primerísimo plano, fondo desenfocado, alto contraste.',
      'Escena real de tienda o local de barrio mexicano, luz de tarde, gente alrededor desenfocada, ambiente auténtico.',
      'Composición gráfica: producto sobre bloques de color plano y papel rasgado, estilo editorial moderno.',
    ];
    const seed = Number(body.variant);
    const artDirection = Number.isFinite(seed)
      ? ART[Math.abs(Math.floor(seed)) % ART.length]
      : ART[Math.floor(Math.random() * ART.length)];
    const hasImages = images.length > 0;
    const businessName = body.name || '';
    const sizeHint = body.size_hint || 'tamaño estándar del producto, a escala real';

    const designRules = `Diseña una imagen cuadrada (1:1) para redes sociales (Instagram/Facebook) de ${businessName || 'un negocio local'} (giro: ${giro || 'local'}).
Debe verse como un anuncio profesional, moderno, innovador y de alta calidad.

Reglas:
- NO AÑADAS texto, títulos, subtítulos ni letras nuevas a la imagen (el texto se coloca después por separado).
- NO inventes precios, direcciones, teléfonos, horarios, nombres ni ningún dato.
- Usa una paleta afín a la marca: ${colors || 'colores vivos'}, pero NO la repitas en cada pieza: alterna con neutros (crema, arena, gris piedra) y deja que el producto aporte el color.
- Dirección de arte para esta pieza: ${artDirection}
- ESCALA: ${sizeHint}. Si aparece una persona, el empaque debe guardar proporción real con su mano y su cuerpo. No agrandes el producto para llenar el encuadre.
- PROHIBIDO el fondo negro total o las escenas casi negras de cuerpo entero: el negro solo puede ser una sombra o un acento pequeño.
- Varía la composición en cada pieza: cambia ángulo, distancia y luz. No repitas el mismo encuadre de siempre.
- Deja despejada al menos una esquina, con 90 px de margen y sin producto ni objetos: ahí se coloca el texto y el logo después. El producto no debe tocar los bordes.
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
      negative_prompt: 'borroso, baja calidad, texto ilegible o cortado, marca de agua, deformado, desordenado, fondo completamente negro, escena nocturna oscura',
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