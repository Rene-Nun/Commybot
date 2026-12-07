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
    // Cada pieza = escena + paleta de fondo. La paleta rota para que ninguna tanda salga del mismo tono.
    const ART = [
      { e: 'Producto solo en su entorno cotidiano (mesa, repisa, mostrador)', p: 'cálida: crema, madera y un acento naranja', c: 'sin personas, sin manos' },
      { e: 'Estudio editorial con fondo de color profundo y sólido', p: 'azul marino o verde botella, con reflejo en la superficie', c: 'sin personas, sin manos' },
      { e: 'Estudio minimalista, luz lateral dura y sombra muy marcada', p: 'blanco puro con sombra negra, alto contraste', c: 'sin personas, sin manos' },
      { e: 'Persona usando o sosteniendo el producto', p: 'exterior urbano gris concreto con un acento saturado', c: 'una sola persona, plano medio, sin primer plano de dedos' },
      { e: 'Cenital (flat lay) sobre superficie texturizada', p: 'terracota, papel kraft y verde olivo', c: 'vista desde arriba, sin personas' },
      { e: 'Macro del empaque y su textura, primerísimo plano', p: 'fondo desenfocado en vino profundo y mostaza', c: 'sin personas, sin manos' },
      { e: 'Local de barrio de fondo, desenfocado', p: 'los colores saturados del negocio, ambiente vivo', c: 'producto en primer plano, gente desenfocada al fondo, sin manos' },
      { e: 'Composición gráfica con bloques de color plano y papel rasgado', p: 'dos colores fuertes de la marca sobre un neutro claro', c: 'producto recortado, sin personas' },
    ];

    const seed = Number(body.variant);
    const art = ART[Number.isFinite(seed) ? Math.abs(Math.floor(seed)) % ART.length : Math.floor(Math.random() * ART.length)];
    const artDirection = art.e + ' (' + art.c + '). Paleta del fondo: ' + art.p + '.';
    const hasImages = images.length > 0;
    const businessName = body.name || '';
    const sizeHint = body.size_hint || 'tamaño estándar del producto, a escala real';

    const designRules = `Diseña una imagen cuadrada (1:1) para redes sociales (Instagram/Facebook) de ${businessName || 'un negocio local'} (giro: ${giro || 'local'}).
Debe verse como un anuncio profesional, moderno, innovador y de alta calidad.
- Brief de la campaña: ${context}. La escena, la ropa, el clima y la luz deben ser coherentes con ese brief. Si el brief habla de una temporada, fiesta o promoción, respétala (nada de playa en diciembre).

Reglas:
- NO AÑADAS texto, títulos, subtítulos ni letras nuevas a la imagen (el texto se coloca después por separado).
- NO inventes precios, direcciones, teléfonos, horarios, nombres ni ningún dato.
- Colores de marca (acento, no fondo obligatorio): ${colors || 'colores vivos'}.
- El fondo debe tener SU PROPIO color. Si la marca es clara, el fondo puede ser oscuro y viceversa. PROHIBIDO que la mayoría de las piezas salgan en beige, crema o arena: alterna claros, oscuros de color (azul, vino, verde) y saturados.
- Dirección de arte para esta pieza: ${artDirection}
- ESCALA: ${sizeHint}. Si aparece una persona, el empaque debe verse del tamaño real respecto a su cuerpo. No agrandes el producto para llenar el encuadre.
- PERSONAS Y MANOS: no pongas manos ni personas sosteniendo el producto, salvo que la dirección de arte de esta pieza lo pida con la palabra "persona". Nada de dedos entrando por el borde del cuadro.
- No repitas recursos de otras piezas del lote: ni el producto flotando, ni la mano entrando por el borde, ni el mismo ángulo.
- PROHIBIDO el fondo negro total o las escenas casi negras de cuerpo entero: el negro solo puede ser una sombra o un acento pequeño.
- Varía la composición en cada pieza: cambia ángulo, distancia y luz. No repitas el mismo encuadre de siempre.
- Deja despejada al menos una esquina, con 90 px de margen y sin producto ni objetos: ahí se coloca el texto y el logo después. El producto no debe tocar los bordes.
- Si el producto es calzado, ropa o va apoyado en el piso, deja libre una franja limpia (arriba o abajo) para el texto.
- Sé creativo: fondos realistas relacionados con el producto o el negocio, escenas de personas usando o disfrutando el producto, texturas y composiciones atractivas. Evita plantillas planas y genéricas.`;

    const prompt = hasImages
      ? `Usa las imágenes de referencia del producto como elemento principal. Integra el producto de forma natural y realista, PRESERVANDO su empaque y etiquetas tal como son. No añadas texto nuevo.
${designRules}`
      : designRules;

    const negBase =
      'borroso, baja calidad, texto ilegible o cortado, marca de agua, deformado, desordenado, fondo completamente negro, escena nocturna oscura';
    const neg = /persona/.test(art.c)
      ? negBase
      : negBase + ', manos, dedos, persona sosteniendo el producto, primer plano de manos';

    const requestBody: Record<string, unknown> = {
      model: MODEL,
      prompt,
      size: '1024x1024',
      n: 1,
      response_format: 'b64_json',
      prompt_extend: false,
      thinking: true,
      negative_prompt: neg,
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