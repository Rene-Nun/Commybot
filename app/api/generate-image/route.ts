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

    // El prompt va como descripción seguida, sin viñetas ni encabezados:
    // el modelo dibuja literalmente cualquier línea que parezca un rótulo o una lista.
    const designRules = `Fotografía publicitaria cuadrada 1:1 para el negocio ${businessName || 'del barrio'}, que se dedica a ${giro || 'comercio'}. Es una foto de catálogo hecha con cámara profesional y luz creíble, no un diseño gráfico ni un cartel.
La escena de esta pieza es ${art.e}, ${art.c}, con el fondo en tonos ${art.p}.
El ambiente corresponde a lo que se anuncia: si la promoción habla de una temporada, una fiesta o una oferta concreta, la escena, la ropa, el clima y la luz lo respetan.
Cada producto se ve exactamente como es en la realidad, con su empaque y su etiqueta originales, sin cambios, sin versiones nuevas, sin piezas extra y sin repetir el mismo empaque dos veces en el cuadro. ${sizeHint}.
La composición deja aire limpio en una franja del cuadro, arriba o abajo, con unos 90 píxeles de margen y sin objetos ahí, porque el diseño se completa después. Nada toca los bordes.
La paleta dominante es la del fondo descrito y usa ${colors || 'los colores vivos del negocio'} solo como acento de marca, nunca como baño general.
Se ve moderna, sencilla y con un solo punto focal.` + '\n' +
      `Es una sola fotografía, sin collage ni capas gráficas.`;

    const refRule =
      images.length > 1
        ? `En esta foto salen JUNTOS todos los productos de las imágenes de referencia: cada uno completo, de frente, a escala real y sin taparse entre sí. No omitas ninguno y no agregues productos que no estén en las referencias. Conserva el empaque y la etiqueta de cada uno tal como son.`
        : `Usa el producto de la imagen de referencia, con su empaque y su etiqueta intactos, dentro de la escena que sigue.`;
    const prompt = hasImages ? refRule + '\n' + designRules : designRules;

    const negList = [
      'texto añadido', 'letras sueltas', 'palabras inventadas', 'tipografía decorativa',
      'cartel', 'póster', 'letrero', 'rótulo', 'títulos', 'números', 'precios', 'porcentajes',
      'logotipos inventados', 'marca de agua', 'iconos', 'flechas', 'marcos', 'recuadros',
      'collage', 'infografía', 'varias fotos', 'producto repetido', 'empaque extra',
      'borroso', 'baja calidad', 'deformado', 'desordenado',
      'fondo completamente negro', 'escena nocturna oscura',
    ];
    if (!/persona/.test(art.c)) negList.push('manos', 'dedos', 'personas');
    const neg = negList.join(', ');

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