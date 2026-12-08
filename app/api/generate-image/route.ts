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
  // Cronometro por etapa: fila de la base, cola del proveedor, respuesta.
  const T0 = Date.now();
  const ms: Record<string, number> = {};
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

    ms.db = Date.now() - T0;

    const body = await req.json();
    const context: string = body.context || '';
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
    // Medida real del producto: ancla la escala de todo lo demás en la escena.
    const medida = String(body?.brief?.medida || '').trim();
    // Cada pieza = escena + paleta de fondo. La paleta rota para que ninguna tanda salga del mismo tono.
    const ART = [
    // Cada escena esta etiquetada con los tipos de producto donde tiene sentido.
      { e: "Repisa de madera junto a una ventana con azulejo talavera al fondo; luz de tarde lateral y fuerte; 50 mm, cámara a la altura del producto", p: "crema, madera y azul talavera", c: "sin personas, sin manos" , t: ['comida', 'moda', 'cuidado', 'hogar'] },
      { e: "Mostrador de granito con vitrina de dulces desenfocada al fondo; luz fría de tienda corregida; picado ligero de 25°, 35 mm", p: "gris piedra con acento rojo", c: "una persona mayor atendiendo del otro lado del mostrador, desenfocada, sin manos en primer plano" , t: ['comida', 'servicio'] },
      { e: "Mesa de comedor con mantel bordado y plato de barro; luz difusa de ventana; vista a nivel, 85 mm", p: "blanco roto y barro cocido", c: "una persona sentada a la mesa, plano medio y de perfil, sin manos en primer plano" , t: ['comida', 'hogar', 'cuidado'] },
      { e: "Piso de concreto pulido con sombra dura del mediodía y muro encalado; contrapicado suave, 50 mm", p: "gris claro y blanco cal", c: "sin personas, sin manos" , t: ['moda', 'hogar'] },
      { e: "Banqueta junto a pared de ladrillo rojo y maceta de terracota; sol bajo de la mañana; 85 mm", p: "ladrillo, terracota y verde", c: "una persona caminando de fondo por la banqueta, de cuerpo entero y desenfocada" , t: ['moda', 'servicio'] },
      { e: "Muro pintado de mostaza con tubo de neón apagado; flash directo con sombra dura; 50 mm", p: "mostaza y negro", c: "una persona de pie recargada en el muro, plano medio, sin manos en primer plano" , t: ['moda', 'servicio'] },
      { e: "Piso de duela con alfombra de yute y planta de interior; luz rebotada suave; picado de 40°, 50 mm", p: "miel, yute y verde seco", c: "sin personas, sin manos" , t: ['hogar', 'cuidado', 'comida'] },
      { e: "Mesa plegable de tianguis con manta de colores y toldo arriba; luz de día nublado; 35 mm", p: "rojo, amarillo y azul popular", c: "una persona de espaldas atendiendo el puesto del tianguis" , t: ['comida', 'moda', 'servicio'] },
      { e: "Azotea con tinacos desenfocados y cielo de atardecer; contraluz cálido con destello; 50 mm", p: "naranja de atardecer y azul profundo", c: "sin personas, sin manos" , t: ['hogar', 'moda', 'servicio'] },
      { e: "Mesa de picnic de madera bajo la sombra de un árbol, con manchas de luz entre las hojas; 85 mm", p: "verde de follaje y dorado", c: "una persona sentada a la mesa de picnic, plano medio y de tres cuartos" , t: ['comida', 'hogar'] },
      { e: "Escaleras de concreto con barandal metálico; luz dura con sombras geométricas; contrapicado, 35 mm", p: "concreto y negro", c: "sin personas, sin manos" , t: ['moda', 'servicio'] },
      { e: "Vitrina de miscelánea con estantes metálicos; luz cenital fluorescente; 50 mm", p: "blanco frío y acentos surtidos", c: "una persona del otro lado del mostrador de la miscelánea, desenfocada" , t: ['comida', 'servicio', 'cuidado'] },
      { e: "Muro de block pintado de rosa mexicano con buganvilia; sol directo y sombra de hojas; 85 mm", p: "rosa mexicano y magenta", c: "sin personas, sin manos" , t: ['moda', 'cuidado'] },
      { e: "Mesa de mármol con reflejo tenue y luz rebotada de una ventana grande; 50 mm a nivel", p: "mármol cálido y gris", c: "sin personas, sin manos" , t: ['cuidado', 'comida', 'hogar'] },
      { e: "Huacal de madera como base y muro de tabique enjalbegado; luz cálida de tarde; 50 mm", p: "madera clara y blanco sucio", c: "sin personas, sin manos" , t: ['comida', 'hogar'] },
      { e: "Fondo de manta cruda colgada con pliegues marcados; luz de ventana lateral; 85 mm", p: "crudo, arena y sombra suave", c: "una persona de cuerpo entero frente al fondo de manta, plano medio" , t: ['comida', 'moda', 'cuidado', 'hogar'] },
      { e: "Piso de caucho negro de gimnasio con reflejo de lámpara fría; picado de 30°, 35 mm", p: "negro y gris con acento lima", c: "una persona entrenando al fondo del gimnasio, desenfocada" , t: ['moda', 'servicio'] },
      { e: "Cancha de tenis con red desenfocada; sol alto y sombra nítida; 50 mm desde el nivel del piso", p: "verde cancha y blanco", c: "una sola persona muy al fondo, desenfocada, sin manos visibles" , t: ['moda'] },
      { e: "Taller con herramientas colgadas desenfocadas al fondo; luz mixta cálida; 50 mm", p: "óxido, gris y amarillo gastado", c: "una persona trabajando de espaldas en el taller, desenfocada" , t: ['hogar', 'servicio'] },
      { e: "Fondo de papel continuo con un solo bloque de color y piso del mismo tono; luz suave grande; 85 mm", p: "un color plano fuerte y su sombra", c: "una persona de cuerpo entero sosteniendo el producto con las dos manos, plano medio" , t: ['comida', 'moda', 'cuidado', 'hogar', 'servicio'] },
      { e: "Calle de barrio con puesto de fruta desenfocado; luz de tarde, poca profundidad de campo; 85 mm", p: "verde, naranja y gris calle", c: "una sola persona de espaldas al fondo, desenfocada, sin manos visibles" , t: ['comida', 'servicio'] },
      { e: "Piso de loseta con cubeta metálica y trapos de cocina al lado; luz de ventana; picado alto, 35 mm", p: "blanco, azul y zinc", c: "sin personas, sin manos" , t: ['hogar', 'comida'] },
      { e: "Escritorio de madera con laptop cerrada y lámpara encendida; luz cálida nocturna; 50 mm", p: "nogal, negro y luz ámbar", c: "una persona sentada al escritorio, de espaldas y desenfocada" , t: ['hogar', 'servicio', 'cuidado'] },
      { e: "Banco de plaza con pasto y árboles desenfocados; luz de tarde dorada; 50 mm", p: "verde y dorado", c: "una persona sentada en la banca de la plaza, de cuerpo entero" , t: ['comida', 'moda', 'servicio', 'hogar'] },
      { e: "Alfombra clara y pared de yeso lisa; luz suave frontal; 85 mm", p: "arena y blanco", c: "sin personas, sin manos" , t: ['comida', 'moda', 'cuidado', 'hogar'] },
      { e: "Estante de farmacia con cajas desenfocadas; luz blanca clínica; 50 mm", p: "blanco clínico y verde menta", c: "una persona de perfil tomando algo del estante, desenfocada" , t: ['cuidado', 'comida'] },
    ];
    // El brief dice QUE ES el producto. La escena se sortea entre TODAS las compatibles
    // (nunca menos de ocho) y solo se prefiere la que comparte palabras con el lugar real.
    const brief = body.brief && typeof body.brief === 'object' ? body.brief : null;
    const cat = String(brief?.cat || 'general');
    const compat = ART.filter((a) => a.t.includes(cat));
    const pool = compat.length >= 8 ? compat : ART;
    const wordsOf = (t: string) =>
      String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .split(/[^a-z0-9]+/).filter((w) => w.length > 4);
    const briefWords = new Set(wordsOf(`${brief?.lugar || ''} ${brief?.luz || ''} ${brief?.que_es || ''}`));
    const scored = pool.map((a) => ({
      a,
      s: wordsOf(`${a.e} ${a.p}`).filter((w) => briefWords.has(w)).length,
    }));
    const best = Math.max(0, ...scored.map((x) => x.s));
    const top = scored.filter((x) => x.s >= best && x.s > 0).map((x) => x.a);
    const cand = best > 0 && top.length >= 3 ? top : pool;
    const art = cand[Math.floor(Math.random() * cand.length)];
    const hasImages = images.length > 0;
    const sizeHint = body.size_hint || 'tamaño estándar del producto, a escala real';

    // Lo que el brief del producto aporta a la escena: lugar, luz y publico.
    const briefLines = brief
      ? [
          brief.lugar ? `Ese lugar existe de verdad y se reconoce: ${brief.lugar}.` : '',
          brief.luz ? `La luz es ${brief.luz}.` : '',
          brief.publico && /persona/.test(art.c) ? `La persona que aparece es de este público: ${brief.publico}.` : '',
          brief.detalle ? `Del producto hay que respetar: ${brief.detalle}.` : '',
        ].filter(Boolean).join('\n')
      : '';

    // El prompt va como descripción seguida, sin viñetas ni encabezados:
    // el modelo dibuja literalmente cualquier línea que parezca un rótulo o una lista.
    // El nombre del negocio no entra al prompt: si aparece, el modelo lo escribe o lo
    // convierte en letrero, caja o logotipo. La marca se agrega después, en el compositor.
    const designRules = `Fotografía publicitaria cuadrada 1:1 del producto, para la tienda que lo vende. Es una foto de catálogo hecha con cámara profesional y luz creíble, no un diseño gráfico ni un cartel.
La escena de esta pieza es ${art.e}, ${art.c}, con el fondo en tonos ${art.p}.
${briefLines}
El ambiente corresponde a lo que se anuncia: si la promoción habla de una temporada, una fiesta o una oferta concreta, la escena, la ropa, el clima y la luz lo respetan.
El producto se ve exactamente como es en la realidad, con su empaque y su etiqueta originales, sin cambios, sin versiones nuevas, sin productos extra y sin repetirlo en el cuadro. ${sizeHint}.
No hay una sola forma de composición: elige la que le quede mejor a lo que se anuncia. O una persona lo sostiene con las manos y lo muestra hacia la cámara en plano medio, con el producto cerca del pecho. O una persona lo trae puesto o en uso, y el producto se ve completo y legible dentro de esa acción. O el producto descansa sobre una superficie real de la escena, con sombra de contacto y reflejo coherente.
En cualquiera de las tres, el producto conserva su empaque y su etiqueta tal como son, su tamaño corresponde a su medida real y a la distancia a la que está, y nada flota, se deforma ni tiene halo de recorte.
Escala medida en centímetros, no en impresión: ${medida || 'el producto mide lo que mide en la realidad'}. En el cuadro ocupa entre el 22% y el 55% del alto según la distancia a la cámara. Todo lo demás guarda esa proporción —una persona adulta mide entre 1.60 y 1.80 m, un entrepaño de anaquel 40 cm, una mesa 75 cm del piso—, así que el producto nunca se ve más grande ni más chico que su tamaño real.
La foto deja una zona de aire natural donde después entra el texto: cielo, pared lisa o fondo desenfocado. Es aire dentro de la foto, no una banda vacía ni un recorte geométrico. Nada toca los bordes.
La paleta dominante es la del fondo descrito y usa ${colors || 'los colores vivos del negocio'} solo como acento de marca, nunca como baño general.
Se ve moderna, sencilla y con un solo punto focal.` + '\n' +
      `Es una sola fotografía, sin collage ni capas gráficas.`;

    const prompt = hasImages
      ? `Usa las imágenes de referencia del producto como elemento principal. Integra el producto de forma natural y realista, PRESERVANDO su empaque y etiquetas tal como son. No añadas texto nuevo.
${designRules}`
      : designRules;

    const negList = [
      'texto añadido', 'letras sueltas', 'palabras inventadas', 'tipografía decorativa',
      'cartel', 'póster', 'letrero', 'rótulo', 'títulos', 'números', 'precios', 'porcentajes',
      'logotipos inventados', 'marca de agua', 'iconos', 'flechas', 'marcos', 'recuadros',
      'collage', 'infografía', 'varias fotos', 'producto repetido', 'empaque extra',
      'borroso', 'baja calidad', 'deformado', 'desordenado',
      'fondo completamente negro', 'escena nocturna oscura', 'producto pegado', 'producto flotando', 'halo de recorte', 'borde recortado visible',
    ];
    if (!/persona/.test(art.c)) negList.push('manos', 'dedos', 'personas');
    if (brief?.evitar) {
      String(brief.evitar).split(',').map((w) => w.trim()).filter((w) => w.length > 2).slice(0, 4)
        .forEach((w) => negList.push(w));
    }
    const neg = negList.join(', ');

    const requestBody: Record<string, unknown> = {
      model: MODEL,
      prompt,
      size: '1024x1024',
      n: 1,
      response_format: 'b64_json',
      prompt_extend: true,
      thinking: true,
      negative_prompt: neg,
    };

    if (hasImages) {
      requestBody.image = images.length === 1 ? images[0] : images.slice(0, 3);
    }

    const tProvider = Date.now();
    const res = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });
    ms.provider = Date.now() - tProvider;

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

    ms.total = Date.now() - T0;
    return NextResponse.json({
      image: `data:image/png;base64,${b64}`,
      ms,
      meta: {
        model: MODEL,
        escena: art.e.slice(0, 70),
        categoria: cat,
        candidatas: cand.length,
        refs: hasImages ? Math.min(images.length, 3) : 0,
        prompt_chars: prompt.length,
        thinking: true,
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}